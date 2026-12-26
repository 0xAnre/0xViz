/** Deterministic Shared Candle series checks with an in-memory fake connector; run with `node engine/candlesEngine.test.ts`. */
import type { Candle, CandleSeriesListener, CandleSeriesRequest, CandlesListener, CandlesSubscription, Connector, DataCapability, ModuleIdentity, Timeframe, TradesListener, TradesSubscription } from '../contracts/index.ts'
import { createCandlesEngine } from './index.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
function messageOf(error: unknown): string { return error instanceof Error ? error.message : String(error) }
interface Deferred<T> { promise: Promise<T>; resolve(value: T): void; reject(error: unknown): void }
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
async function flush(): Promise<void> { for (let index = 0; index < 4; index += 1) await Promise.resolve() }
interface FakeCandleSubscription { instrument: string; timeframe: Timeframe; listener: CandlesListener; unsubscribes: number }
class FakeConnector implements Connector {
  readonly identity: ModuleIdentity; readonly availableData: readonly DataCapability[]
  readonly candleSubscriptions: FakeCandleSubscription[] = []; readonly pendingHistory: Deferred<readonly Candle[]>[] = []
  readonly olderRequests: Array<{ instrument: string; timeframe: Timeframe; older?: { before: number; limit: number } }> = []
  readonly pendingOlder: Deferred<readonly Candle[]>[] = []
  subscribeAttempts = 0; historyFetches = 0; olderFetches = 0; failNextSubscribe: Error | undefined; failNextHistory: Error | undefined; failNextOlder: Error | undefined
  beforeSubscribeFails: ((listener: CandlesListener) => void) | undefined
  constructor(id: string, instruments: readonly string[] = ['BTCUSDT'], availableData?: readonly DataCapability[]) {
    this.identity = { id, displayName: id, version: '1.0.0', author: 'test' }
    this.availableData = availableData ?? [{ dataType: 'candles', instruments }, { dataType: 'trades', instruments }]
  }
  subscribeTrades(_instrument: string, _listener: TradesListener): TradesSubscription { return { unsubscribe() {} } }
  subscribeCandles(instrument: string, timeframe: Timeframe, listener: CandlesListener): CandlesSubscription {
    this.subscribeAttempts += 1
    if (this.failNextSubscribe) {
      const error = this.failNextSubscribe, notify = this.beforeSubscribeFails
      this.failNextSubscribe = this.beforeSubscribeFails = undefined; notify?.(listener)
      throw error
    }
    const record: FakeCandleSubscription = { instrument, timeframe, listener, unsubscribes: 0 }
    this.candleSubscriptions.push(record)
    return { unsubscribe: () => { record.unsubscribes += 1 } }
  }
  fetchCandleHistory(instrument: string, timeframe: Timeframe, older?: { before: number; limit: number }): Promise<readonly Candle[]> {
    this.historyFetches += 1
    if (older !== undefined) {
      this.olderFetches += 1; this.olderRequests.push({ instrument, timeframe, older })
      if (this.failNextOlder) { const error = this.failNextOlder; this.failNextOlder = undefined; throw error }
      const olderPage = deferred<readonly Candle[]>(); this.pendingOlder.push(olderPage)
      return olderPage.promise
    }
    if (this.failNextHistory) { const error = this.failNextHistory; this.failNextHistory = undefined; throw error }
    const request = deferred<readonly Candle[]>(); this.pendingHistory.push(request)
    return request.promise
  }
  resolveHistory(index: number, candles: readonly Candle[]): void { this.pendingHistory[index].resolve(candles) }
  rejectHistory(index: number, error: unknown): void { this.pendingHistory[index].reject(error) }
  resolveOlder(index: number, candles: readonly Candle[]): void { this.pendingOlder[index].resolve(candles) }
  emitCandle(index: number, candle: Candle): void { this.candleSubscriptions[index].listener.onCandle(candle) }
  emitError(index: number, error: unknown): void { this.candleSubscriptions[index].listener.onError?.(error) }
}
interface TestConsumer { updates: (readonly Candle[])[]; errors: unknown[]; listener: CandleSeriesListener }
function makeConsumer(): TestConsumer {
  const updates: (readonly Candle[])[] = [], errors: unknown[] = []
  const listener: CandleSeriesListener = { onCandles: (candles) => { updates.push(candles) }, onError: (error) => { errors.push(error) } }
  return { updates, errors, listener }
}
const T0 = 1_700_000_000_000, MINUTE = 60_000
function makeCandle(openTime: number, close: number, overrides: Partial<Candle> = {}): Candle {
  return { openTime, closeTime: openTime + MINUTE, venue: 'fake', symbol: 'BTCUSDT', timeframe: '1m', open: close, high: close, low: close, close, volume: 1, ...overrides }
}
const closes = (series: readonly Candle[]): string => series.map((candle) => candle.close).join(',')
const openTimes = (series: readonly Candle[]): string => series.map((candle) => candle.openTime).join(',')
const BTC_1M: CandleSeriesRequest = { connectorId: 'fake-a', dataType: 'candles', instrument: 'BTCUSDT', timeframe: '1m' }

// Sharing, buffering before history, live overlap precedence, chronological order and live continuation.
{
  const connector = new FakeConnector('fake-a')
  const engine = createCandlesEngine([connector])
  const first = makeConsumer(), second = makeConsumer()
  const firstSub = engine.subscribeCandles(BTC_1M, first.listener)
  equal(`${connector.subscribeAttempts}/${connector.historyFetches}/${connector.candleSubscriptions.length}`, '1/1/1', 'first consumer starts one live subscription and one history fetch')
  const liveOverlap = makeCandle(T0 + MINUTE, 211)
  connector.emitCandle(0, makeCandle(T0 + MINUTE, 201)); connector.emitCandle(0, makeCandle(T0 + 3 * MINUTE, 203))
  connector.emitCandle(0, liveOverlap); connector.emitCandle(0, makeCandle(T0 + 2 * MINUTE, 202))
  equal(first.updates.length, 0, 'live updates are buffered without delivery before history loads')
  const secondSub = engine.subscribeCandles(BTC_1M, second.listener)
  equal(`${connector.subscribeAttempts}/${connector.historyFetches}`, '1/1', 'second consumer shares the live subscription and history fetch')
  connector.resolveHistory(0, [makeCandle(T0, 100), makeCandle(T0 + MINUTE, 101), makeCandle(T0 + 2 * MINUTE, 102)])
  await flush()
  equal(`${first.updates.length}/${second.updates.length}`, '1/1', 'both consumers receive the merged series once history loads')
  equal(first.updates[0] === second.updates[0] && Object.isFrozen(first.updates[0]), true, 'both consumers share one frozen series array')
  equal(closes(first.updates[0]), '100,211,202,203', 'live updates win overlaps, coalesce per open time and merge with history')
  equal(openTimes(first.updates[0]), [T0, T0 + MINUTE, T0 + 2 * MINUTE, T0 + 3 * MINUTE].join(','), 'merged candles are sorted ascending by open time')
  equal(first.updates[0][1] === liveOverlap, true, 'latest live candle is retained for an overlapping open time')
  connector.emitCandle(0, makeCandle(T0, 1000)); connector.emitCandle(0, makeCandle(T0 + 4 * MINUTE, 204))
  equal(first.updates.length, 3, 'live updates keep delivering after history merges')
  equal(first.updates[1] === second.updates[1] && first.updates[2] === second.updates[2], true, 'each live update shares one replacement series')
  equal(`${closes(first.updates[1])};${closes(first.updates[2])}`, '1000,211,202,203;1000,211,202,203,204', 'live update replaces overlaps in place and appends new candles chronologically')
  firstSub.unsubscribe(); secondSub.unsubscribe()
}
// Distinct source, instrument or timeframe get distinct streams and series.
{
  const sourceA = new FakeConnector('source-a', ['BTCUSDT', 'ETHUSDT']), sourceB = new FakeConnector('source-b')
  const engine = createCandlesEngine([sourceA, sourceB])
  const btc = makeConsumer(), eth = makeConsumer(), fiveMin = makeConsumer(), other = makeConsumer()
  const base: CandleSeriesRequest = { ...BTC_1M, connectorId: 'source-a' }
  engine.subscribeCandles(base, btc.listener); engine.subscribeCandles({ ...base, instrument: 'ETHUSDT' }, eth.listener)
  engine.subscribeCandles({ ...base, timeframe: '5m' }, fiveMin.listener); engine.subscribeCandles({ ...BTC_1M, connectorId: 'source-b' }, other.listener)
  equal(`${sourceA.subscribeAttempts}/${sourceA.historyFetches}/${sourceB.subscribeAttempts}`, '3/3/1', 'distinct source, instrument and timeframe keys open distinct streams and fetches')
  sourceA.resolveHistory(0, [makeCandle(T0, 42000)]); sourceA.resolveHistory(1, [makeCandle(T0, 2000, { symbol: 'ETHUSDT' })])
  sourceA.resolveHistory(2, [makeCandle(T0, 42005, { timeframe: '5m' })]); sourceB.resolveHistory(0, [makeCandle(T0, 99999)])
  await flush()
  equal(`${closes(btc.updates[0])}/${closes(eth.updates[0])}/${closes(fiveMin.updates[0])}/${closes(other.updates[0])}`, '42000/2000/42005/99999', 'each distinct stream keeps its own merged series')
}
// A late consumer reuses the stream and receives the shared series immediately.
{
  const connector = new FakeConnector('fake-a')
  const engine = createCandlesEngine([connector])
  const early = makeConsumer(), late = makeConsumer()
  engine.subscribeCandles(BTC_1M, early.listener)
  connector.resolveHistory(0, [makeCandle(T0, 100), makeCandle(T0 + MINUTE, 101)])
  await flush()
  engine.subscribeCandles(BTC_1M, late.listener)
  equal(`${connector.candleSubscriptions.length}/${connector.historyFetches}`, '1/1', 'late consumer reuses upstream subscription and loaded history')
  equal(late.updates.length === 1 && late.updates[0] === early.updates[0], true, 'late consumer immediately receives the shared merged series')
  connector.emitCandle(0, makeCandle(T0 + 2 * MINUTE, 102))
  equal(`${early.updates.length}/${late.updates.length}`, '2/2', 'early and late consumers keep receiving live updates')
  equal(late.updates[1] === early.updates[1] && closes(late.updates[1]) === '100,101,102', true, 'late consumer sees the full updated shared series')
}
// Releasing one consumer keeps the stream; the last release stops upstream and disposes the series.
{
  const connector = new FakeConnector('fake-a')
  const engine = createCandlesEngine([connector])
  const first = makeConsumer(), second = makeConsumer()
  const firstSub = engine.subscribeCandles(BTC_1M, first.listener), secondSub = engine.subscribeCandles(BTC_1M, second.listener)
  connector.resolveHistory(0, [makeCandle(T0, 100)])
  await flush()
  connector.emitCandle(0, makeCandle(T0, 101))
  firstSub.unsubscribe(); firstSub.unsubscribe()
  equal(connector.candleSubscriptions[0].unsubscribes, 0, 'releasing one consumer keeps upstream running')
  connector.emitCandle(0, makeCandle(T0, 102))
  equal(`${first.updates.length}/${second.updates.length}`, '2/3', 'released consumer gets no updates while the remaining keeps updating')
  secondSub.unsubscribe(); secondSub.unsubscribe()
  equal(connector.candleSubscriptions[0].unsubscribes, 1, 'releasing the last consumer stops upstream exactly once')
  connector.emitCandle(0, makeCandle(T0, 103))
  equal(second.updates.length, 3, 'stale live updates after release are ignored')
  const fresh = makeConsumer()
  const freshSub = engine.subscribeCandles(BTC_1M, fresh.listener)
  equal(`${connector.candleSubscriptions.length}/${connector.historyFetches}`, '2/2', 'resubscribing opens a fresh subscription and history fetch')
  connector.resolveHistory(1, [makeCandle(T0, 500)])
  await flush()
  equal(closes(fresh.updates[0]), '500', 'fresh stream starts from its own history, not disposed candles')
  freshSub.unsubscribe()
  equal(connector.candleSubscriptions[1].unsubscribes, 1, 'fresh subscription releases upstream once')
}
// Releasing the last consumer while history is pending ignores the stale history and live updates.
{
  const connector = new FakeConnector('fake-a')
  const engine = createCandlesEngine([connector])
  const consumer = makeConsumer()
  const sub = engine.subscribeCandles(BTC_1M, consumer.listener)
  connector.emitCandle(0, makeCandle(T0, 100)); sub.unsubscribe()
  equal(connector.candleSubscriptions[0].unsubscribes, 1, 'release while history is pending stops upstream once')
  connector.resolveHistory(0, [makeCandle(T0, 999)]); await flush(); connector.emitCandle(0, makeCandle(T0, 1000))
  equal(consumer.updates.length, 0, 'stale history and live updates after release are ignored')
}
// Source errors, throwing consumers and unrelated streams stay isolated.
{
  const sourceA = new FakeConnector('source-a'), sourceB = new FakeConnector('source-b')
  const engine = createCandlesEngine([sourceA, sourceB])
  const a1 = makeConsumer(), a2 = makeConsumer(), b = makeConsumer()
  const requestA: CandleSeriesRequest = { ...BTC_1M, connectorId: 'source-a' }
  engine.subscribeCandles(requestA, a1.listener); engine.subscribeCandles(requestA, a2.listener)
  engine.subscribeCandles({ ...BTC_1M, connectorId: 'source-b' }, b.listener)
  sourceA.resolveHistory(0, [makeCandle(T0, 100)]); sourceB.resolveHistory(0, [makeCandle(T0, 500)])
  await flush()
  const sourceError = new Error('socket dropped')
  sourceA.emitError(0, sourceError)
  equal(a1.errors[0] === sourceError && a2.errors[0] === sourceError, true, 'attached consumers receive the source error')
  equal(b.errors.length, 0, 'source error is isolated from another stream')
  const consumerErrors: unknown[] = []
  engine.subscribeCandles(requestA, { onCandles: () => { throw new Error('consumer bug') }, onError: (error) => { consumerErrors.push(error) } })
  equal(messageOf(consumerErrors[0]), 'consumer bug', 'throwing consumer is reported through its own onError')
  sourceA.emitCandle(0, makeCandle(T0, 101))
  equal(a1.updates[1] === a2.updates[1] && closes(a1.updates[1]) === '101', true, 'source error and throwing consumer do not stop healthy shared updates')
  equal(messageOf(consumerErrors[1]) === 'consumer bug' && b.updates.length === 1, true, 'throwing consumer is isolated per delivery and other source is unaffected')
}
// Unknown connectors, missing capabilities and incomplete connectors report safely.
{
  const connector = new FakeConnector('fake-a')
  const tradesOnly = new FakeConnector('trades-only', ['BTCUSDT'], [{ dataType: 'trades', instruments: ['BTCUSDT'] }])
  const incomplete: Connector = { identity: { id: 'incomplete', displayName: 'incomplete', version: '1.0.0', author: 'test' }, availableData: [{ dataType: 'candles', instruments: ['BTCUSDT'] }], subscribeTrades: () => ({ unsubscribe() {} }) }
  const engine = createCandlesEngine([connector, tradesOnly, incomplete])
  const cases: [CandleSeriesRequest, string][] = [
    [{ ...BTC_1M, connectorId: 'missing' }, 'unknown connector is reported without crashing'], [{ ...BTC_1M, instrument: 'ETHUSDT' }, 'unsupported instrument is reported'],
    [{ ...BTC_1M, connectorId: 'incomplete' }, 'declared candle capability without methods is reported'], [{ ...BTC_1M, connectorId: 'trades-only' }, 'connector without candles capability is reported'],
  ]
  for (const [request, message] of cases) {
    const consumer = makeConsumer()
    engine.subscribeCandles(request, consumer.listener).unsubscribe()
    equal(consumer.errors.length, 1, message)
  }
  equal(`${connector.subscribeAttempts + tradesOnly.subscribeAttempts}/${connector.historyFetches + tradesOnly.historyFetches}`, '0/0', 'rejected requests open no upstream subscription or history fetch')
}
// A failed start after a synchronous live candle disposes buffered updates and retries cleanly.
{
  const connector = new FakeConnector('fail-source')
  const failure = new Error('subscribe failed after live candle')
  connector.failNextSubscribe = failure; connector.beforeSubscribeFails = (upstream) => { upstream.onCandle(makeCandle(T0, 100)) }
  const engine = createCandlesEngine([connector])
  const request: CandleSeriesRequest = { ...BTC_1M, connectorId: 'fail-source' }
  const consumer = makeConsumer()
  const sub = engine.subscribeCandles(request, consumer.listener)
  equal(`${consumer.errors[0] === failure}/${consumer.updates.length}/${connector.historyFetches}`, 'true/0/0', 'failed start reports the error without merging buffered candles or fetching history')
  sub.unsubscribe()
  const retry = makeConsumer()
  const retrySub = engine.subscribeCandles(request, retry.listener)
  connector.resolveHistory(0, [makeCandle(T0, 500)])
  await flush()
  equal(`${connector.subscribeAttempts}/${closes(retry.updates[0])}`, '2/500', 'retry after failed start subscribes fresh and starts from its own history')
  retrySub.unsubscribe()
  equal(connector.candleSubscriptions[0].unsubscribes, 1, 'retry subscription releases upstream once')
}
// A failed history load stops upstream, notifies attached consumers and retries cleanly.
{
  const connector = new FakeConnector('history-fail-source')
  const engine = createCandlesEngine([connector])
  const request: CandleSeriesRequest = { ...BTC_1M, connectorId: 'history-fail-source' }
  const first = makeConsumer(), second = makeConsumer()
  const firstSub = engine.subscribeCandles(request, first.listener), secondSub = engine.subscribeCandles(request, second.listener)
  connector.emitCandle(0, makeCandle(T0, 100))
  connector.rejectHistory(0, new Error('history failed'))
  await flush()
  equal(`${first.errors.length}/${second.errors.length}/${messageOf(second.errors[0])}/${connector.candleSubscriptions[0].unsubscribes}`, '1/1/history failed/1', 'history failure is reported to all attached consumers and stops upstream once')
  connector.emitCandle(0, makeCandle(T0, 101))
  equal(first.updates.length + second.updates.length, 0, 'buffered and stale live updates are discarded after history failure')
  firstSub.unsubscribe(); secondSub.unsubscribe()
  const retry = makeConsumer()
  const retrySub = engine.subscribeCandles(request, retry.listener)
  connector.resolveHistory(1, [makeCandle(T0, 500)])
  await flush()
  equal(`${connector.subscribeAttempts}/${connector.historyFetches}/${closes(retry.updates[0])}/${first.updates.length}`, '2/2/500/0', 'retry after history failure fetches fresh history while failed consumers stay detached')
  retrySub.unsubscribe()
  equal(connector.candleSubscriptions[1].unsubscribes, 1, 'retry subscription releases upstream once')
}
// Older pages merge ahead of the shared window, dedupe by open time and keep live updates.
{
  const connector = new FakeConnector('fake-a')
  const engine = createCandlesEngine([connector])
  const first = makeConsumer(), second = makeConsumer()
  const firstSub = engine.subscribeCandles(BTC_1M, first.listener), secondSub = engine.subscribeCandles(BTC_1M, second.listener)
  connector.resolveHistory(0, [makeCandle(T0 + 2 * MINUTE, 102), makeCandle(T0 + 3 * MINUTE, 103)])
  await flush()
  connector.emitCandle(0, makeCandle(T0 + 3 * MINUTE, 303))
  const pending = engine.loadOlderCandles(BTC_1M, { before: T0 + 2 * MINUTE, limit: 2 })
  same(
    connector.olderRequests[0],
    { instrument: 'BTCUSDT', timeframe: '1m', older: { before: T0 + 2 * MINUTE, limit: 2 } },
    'older page request forwards the shared series instrument, timeframe, boundary and limit',
  )
  connector.resolveOlder(0, [makeCandle(T0 + MINUTE, 101), makeCandle(T0, 100), makeCandle(T0 + 2 * MINUTE, 999), makeCandle(T0 + MINUTE, 111)])
  same(await pending, { status: 'merged', added: 2 }, 'older page reports how many candles were added ahead of the window')
  equal(closes(first.updates.at(-1)!), '100,101,102,303', 'older candles prepend sorted, dedupe and keep window and live precedence')
  equal(first.updates.at(-1) === second.updates.at(-1) && Object.isFrozen(first.updates.at(-1)), true, 'older page republishes one frozen shared series to every consumer')
  connector.emitCandle(0, makeCandle(T0 + 4 * MINUTE, 104))
  equal(closes(second.updates.at(-1)!), '100,101,102,303,104', 'live updates keep flowing on the merged window after an older page')
  firstSub.unsubscribe(); secondSub.unsubscribe()
}
// One older request in flight per shared series; later pages resume once it settles.
{
  const connector = new FakeConnector('fake-a')
  const engine = createCandlesEngine([connector])
  const consumer = makeConsumer()
  const sub = engine.subscribeCandles(BTC_1M, consumer.listener)
  connector.resolveHistory(0, [makeCandle(T0 + 2 * MINUTE, 102)])
  await flush()
  const firstPage = engine.loadOlderCandles(BTC_1M, { before: T0 + 2 * MINUTE, limit: 1 })
  same(await engine.loadOlderCandles(BTC_1M, { before: T0 + 2 * MINUTE, limit: 1 }), { status: 'busy', added: 0 }, 'a second older request while one is in flight is refused without another fetch')
  equal(connector.olderFetches, 1, 'only one older page is in flight per shared series')
  connector.resolveOlder(0, [makeCandle(T0 + MINUTE, 101)])
  same(await firstPage, { status: 'merged', added: 1 }, 'in-flight older page merges when it resolves')
  const nextPage = engine.loadOlderCandles(BTC_1M, { before: T0 + MINUTE, limit: 1 })
  equal(`${connector.olderFetches}/${connector.olderRequests[1].older?.before}`, `2/${T0 + MINUTE}`, 'the next older page fetches again after the previous one settles')
  connector.resolveOlder(1, [makeCandle(T0, 100)])
  same(await nextPage, { status: 'merged', added: 1 }, 'sequential older pages merge one at a time')
  equal(closes(consumer.updates.at(-1)!), '100,101,102', 'sequential older pages extend the shared window in order')
  sub.unsubscribe()
}
// Empty, clamped and no-progress pages stop paging at the provider horizon without errors.
{
  const connector = new FakeConnector('fake-a')
  const engine = createCandlesEngine([connector])
  const oneMin = makeConsumer(), fiveMin = makeConsumer()
  const oneSub = engine.subscribeCandles(BTC_1M, oneMin.listener), fiveSub = engine.subscribeCandles({ ...BTC_1M, timeframe: '5m' }, fiveMin.listener)
  connector.resolveHistory(0, [makeCandle(T0, 100)]); connector.resolveHistory(1, [makeCandle(T0, 500, { timeframe: '5m' })])
  await flush()
  const emptyPage = engine.loadOlderCandles(BTC_1M, { before: T0, limit: 2 })
  connector.resolveOlder(0, [])
  same(await emptyPage, { status: 'exhausted', added: 0 }, 'an empty older page stops paging at the provider horizon')
  equal(oneMin.updates.length, 1, 'an empty older page does not republish or invent candles')
  same(await engine.loadOlderCandles(BTC_1M, { before: T0, limit: 2 }), { status: 'exhausted', added: 0 }, 'an exhausted series stays exhausted without another request')
  equal(connector.olderFetches, 1, 'an exhausted series never fetches an older page again')
  const clampedPage = engine.loadOlderCandles({ ...BTC_1M, timeframe: '5m' }, { before: T0, limit: 2 })
  connector.resolveOlder(1, [makeCandle(T0, 999, { timeframe: '5m' })])
  same(await clampedPage, { status: 'exhausted', added: 0 }, 'a clamped page with no new older candle stops paging as no progress')
  equal(fiveMin.updates.length, 1, 'a no-progress older page does not republish the series')
  same(await engine.loadOlderCandles({ ...BTC_1M, timeframe: '5m' }, { before: T0, limit: 2 }), { status: 'exhausted', added: 0 }, 'a no-progress series stays exhausted')
  equal(`${connector.olderFetches}/${fiveMin.errors.length}/${oneMin.errors.length}`, '2/0/0', 'horizon termination stops cleanly without error or extra fetch')
  oneSub.unsubscribe(); fiveSub.unsubscribe()
}
// Stale boundaries, released series and invalid requests never fetch or merge into a replacement stream.
{
  const connector = new FakeConnector('fake-a')
  const engine = createCandlesEngine([connector])
  same(await engine.loadOlderCandles(BTC_1M, { before: T0, limit: 1 }), { status: 'inactive', added: 0 }, 'older history requires an active shared series')
  const stale = makeConsumer(), staleSub = engine.subscribeCandles(BTC_1M, stale.listener)
  equal((await engine.loadOlderCandles(BTC_1M, { before: T0, limit: 1 })).status, 'inactive', 'older history before initial history loads is inactive')
  connector.resolveHistory(0, [makeCandle(T0 + 2 * MINUTE, 102)])
  await flush()
  let invalidRejects = 0
  for (const older of [{ before: -1, limit: 1 }, { before: 1.5, limit: 1 }, { before: T0, limit: 0 }]) {
    try { await engine.loadOlderCandles(BTC_1M, older) } catch { invalidRejects += 1 }
  }
  equal(`${invalidRejects}/${connector.olderFetches}`, '3/0', 'invalid older page requests reject without fetching')
  equal((await engine.loadOlderCandles(BTC_1M, { before: T0, limit: 1 })).status, 'stale', 'a boundary older than the window oldest is rejected as stale')
  const stalePage = engine.loadOlderCandles(BTC_1M, { before: T0 + 2 * MINUTE, limit: 1 })
  equal(connector.olderFetches, 1, 'a valid boundary starts one older fetch')
  staleSub.unsubscribe()
  const fresh = makeConsumer()
  const freshSub = engine.subscribeCandles(BTC_1M, fresh.listener)
  connector.resolveHistory(1, [makeCandle(T0 + 5 * MINUTE, 505)])
  await flush()
  connector.resolveOlder(0, [makeCandle(T0, 100)])
  same(await stalePage, { status: 'stale', added: 0 }, 'an older page that resolves after its series is released is ignored as stale')
  equal(`${closes(fresh.updates.at(-1)!)}/${fresh.updates.length}/${stale.updates.length}/${connector.olderRequests.length}`, '505/1/1/1', 'the replacement stream keeps its own history and the released consumer gets nothing')
  freshSub.unsubscribe()
  equal((await engine.loadOlderCandles(BTC_1M, { before: T0 + 5 * MINUTE, limit: 1 })).status, 'inactive', 'released series leave older history inactive')
}
// Older page failures reject, report to attached consumers and stay retryable without synthetic candles.
{
  const connector = new FakeConnector('fake-a')
  const engine = createCandlesEngine([connector])
  const first = makeConsumer(), second = makeConsumer()
  const firstSub = engine.subscribeCandles(BTC_1M, first.listener), secondSub = engine.subscribeCandles(BTC_1M, second.listener)
  connector.resolveHistory(0, [makeCandle(T0 + MINUTE, 101)])
  await flush()
  const failure = new Error('older page failed')
  connector.failNextOlder = failure
  let caught: unknown
  try { await engine.loadOlderCandles(BTC_1M, { before: T0 + MINUTE, limit: 1 }) } catch (error) { caught = error }
  equal(`${caught === failure}/${first.errors[0] === failure}/${second.errors[0] === failure}`, 'true/true/true', 'an older page failure rejects the call and reports to every attached consumer')
  equal(`${closes(first.updates.at(-1)!)}/${first.updates.length}`, '101/1', 'a failed older page adds no synthetic candle or republish')
  const retry = engine.loadOlderCandles(BTC_1M, { before: T0 + MINUTE, limit: 1 })
  equal(`${connector.olderFetches}/${connector.pendingOlder.length}`, '2/1', 'a failed older page releases the in-flight slot for retry')
  connector.resolveOlder(0, [makeCandle(T0, 100)])
  same(await retry, { status: 'merged', added: 1 }, 'retrying after an older page failure merges the page')
  connector.emitCandle(0, makeCandle(T0 + 2 * MINUTE, 102))
  equal(closes(second.updates.at(-1)!), '100,101,102', 'live updates and subscribers survive an older page failure')
  firstSub.unsubscribe(); secondSub.unsubscribe()
}
console.log(`PASS: candles engine checks (${checks} assertions)`)
