/**
 * Deterministic Shared Trades bounded series checks with an in-memory fake connector.
 * Runs from the repo root with `node engine/tradesSeries.test.ts` (Node 24 type stripping).
 */
import type { Connector, DataCapability, ModuleIdentity, Trade, TradesListener, TradesSubscription } from '../contracts/index.ts'
import { createTradesEngine, TRADES_SERIES_CAPACITY, type TradesStreamRequest } from './index.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
function equal(actual: unknown, expected: unknown, message: string): void {
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
}

interface FakeSubscription { instrument: string; listener: TradesListener; unsubscribes: number }

class FakeConnector implements Connector {
  readonly identity: ModuleIdentity
  readonly availableData: readonly DataCapability[]
  readonly subscriptions: FakeSubscription[] = []
  failNextSubscribe: Error | undefined
  beforeSubscribeFails: ((listener: TradesListener) => void) | undefined

  constructor(id: string, instruments: readonly string[] = ['BTCUSDT', 'ETHUSDT']) {
    this.identity = { id, displayName: id, version: '1.0.0', author: 'test' }
    this.availableData = [{ dataType: 'trades', instruments }]
  }
  subscribeTrades(instrument: string, listener: TradesListener): TradesSubscription {
    if (this.failNextSubscribe) {
      const error = this.failNextSubscribe
      const notify = this.beforeSubscribeFails
      this.failNextSubscribe = undefined
      this.beforeSubscribeFails = undefined
      notify?.(listener)
      throw error
    }
    const record: FakeSubscription = { instrument, listener, unsubscribes: 0 }
    this.subscriptions.push(record)
    return { unsubscribe: () => { record.unsubscribes += 1 } }
  }
  emitTrade(index: number, trade: Trade): void { this.subscriptions[index].listener.onTrade(trade) }
  emitError(index: number, error: unknown): void { this.subscriptions[index].listener.onError?.(error) }
}

function makeConsumer(): { trades: Trade[]; errors: unknown[]; listener: TradesListener } {
  const trades: Trade[] = []
  const errors: unknown[] = []
  const listener: TradesListener = {
    onTrade: (trade) => { trades.push(trade) }, onError: (error) => { errors.push(error) },
  }
  return { trades, errors, listener }
}

function makeTrade(price: number, timestamp: number, symbol = 'BTCUSDT'): Trade {
  return { timestamp, venue: 'fake', symbol, price, quantity: 0.5, side: 'buy', tradeId: `${timestamp}-${price}` }
}

const BTC_REQUEST: TradesStreamRequest = { connectorId: 'fake-a', dataType: 'trades', instrument: 'BTCUSDT' }

// Two consumers share one upstream subscription, one derived series and Last Price.
{
  const connector = new FakeConnector('fake-a')
  const engine = createTradesEngine([connector])
  const first = makeConsumer()
  const second = makeConsumer()
  const firstSub = engine.subscribeTrades(BTC_REQUEST, first.listener)
  const secondSub = engine.subscribeTrades(BTC_REQUEST, second.listener)
  equal(connector.subscriptions.length, 1, 'two consumers share one upstream subscription')
  const initial = engine.getTradesSeries(BTC_REQUEST)
  equal(initial?.samples.length, 0, 'active stream starts with an empty ordered window')
  equal(initial?.lastPrice, undefined, 'active stream starts without Last Price')
  const base = 1_700_000_000_000
  const reads = { price: 0, timestamp: 0 }
  connector.emitTrade(0, {
    ...makeTrade(42000, base + 1),
    get timestamp() { reads.timestamp += 1; return base + 1 },
    get price() { reads.price += 1; return 42000 },
  })
  const snapshotA = engine.getTradesSeries(BTC_REQUEST)
  check(snapshotA !== undefined, 'series snapshot exists after the first live trade')
  equal(snapshotA === engine.getTradesSeries(BTC_REQUEST), true, 'consumers share the cached snapshot')
  equal(reads.price, 1, 'trade price is processed once per distinct stream')
  equal(reads.timestamp, 1, 'trade timestamp is processed once per distinct stream')
  check(Object.isFrozen(snapshotA) && Object.isFrozen(snapshotA.samples), 'snapshot is immutable for sharing')
  equal(snapshotA.samples.length, 1, 'first live trade adds one sample')
  equal(`${snapshotA.samples[0].timestamp}:${snapshotA.samples[0].price}`, `${base + 1}:42000`, 'sample keeps live timestamp and price')
  equal(snapshotA.lastPrice, 42000, 'snapshot Last Price equals the latest trade price')
  equal(engine.getLastPrice(BTC_REQUEST), 42000, 'getLastPrice equals the latest live trade price')
  equal(`${first.trades.length}:${second.trades.length}`, '1:1', 'both consumers receive the live trade')
  connector.emitTrade(0, makeTrade(42100, base + 2))
  const next = engine.getTradesSeries(BTC_REQUEST)
  check(next !== undefined, 'series snapshot exists after the next live trade')
  equal(next === snapshotA, false, 'a new live trade replaces the cached snapshot')
  equal(next.samples.map((sample) => sample.price).join(','), '42000,42100', 'live prices stay oldest first')
  equal(next.samples.map((sample) => sample.timestamp).join(','), `${base + 1},${base + 2}`, 'live timestamps stay oldest first')
  equal(next.lastPrice, 42100, 'snapshot Last Price follows the newest trade')
  equal(engine.getLastPrice(BTC_REQUEST), 42100, 'Last Price follows the newest live trade')
  equal(`${first.trades.length}:${second.trades.length}`, '2:2', 'both consumers keep receiving live updates')
  equal(reads.price + reads.timestamp, 2, 'reading the shared series never re-reads trade fields')
  firstSub.unsubscribe()
  secondSub.unsubscribe()
}

// The shared series keeps only the newest bounded window in arrival order.
{
  const connector = new FakeConnector('bounded-source')
  const engine = createTradesEngine([connector])
  const request: TradesStreamRequest = { ...BTC_REQUEST, connectorId: 'bounded-source' }
  const consumer = makeConsumer()
  const sub = engine.subscribeTrades(request, consumer.listener)
  equal(TRADES_SERIES_CAPACITY, 1024, 'documented per-stream capacity is 1024 samples')
  const total = TRADES_SERIES_CAPACITY * 2 + 5
  const base = 1_700_000_000_000
  for (let index = 0; index < total; index += 1) {
    connector.emitTrade(0, makeTrade(40_000 + index, base + index))
  }
  equal(consumer.trades.length, total, 'every actual live trade reaches the consumer')
  const snapshot = engine.getTradesSeries(request)
  check(snapshot !== undefined, 'bounded series snapshot exists after heavy live traffic')
  equal(snapshot.samples.length, TRADES_SERIES_CAPACITY, 'series length stays bounded by capacity')
  const firstIndex = total - TRADES_SERIES_CAPACITY
  let matched = true
  let ordered = true
  for (let index = 0; index < snapshot.samples.length; index += 1) {
    const expected = firstIndex + index
    const sample = snapshot.samples[index]
    if (sample.timestamp !== base + expected || sample.price !== 40_000 + expected) matched = false
    if (index > 0 && sample.timestamp <= snapshot.samples[index - 1].timestamp) ordered = false
  }
  check(matched, 'retained samples are the newest actual live trades')
  check(ordered, 'samples stay ordered oldest first')
  equal(snapshot.lastPrice, 40_000 + total - 1, 'Last Price is the newest live trade price')
  sub.unsubscribe()
}

// A late consumer reuses the upstream subscription and the already-derived series.
{
  const connector = new FakeConnector('reuse-source')
  const engine = createTradesEngine([connector])
  const request: TradesStreamRequest = { ...BTC_REQUEST, connectorId: 'reuse-source' }
  const early = makeConsumer()
  const late = makeConsumer()
  const earlySub = engine.subscribeTrades(request, early.listener)
  connector.emitTrade(0, makeTrade(41000, 100))
  connector.emitTrade(0, makeTrade(41100, 101))
  const earlySnapshot = engine.getTradesSeries(request)
  const lateSub = engine.subscribeTrades(request, late.listener)
  equal(connector.subscriptions.length, 1, 'late consumer reuses the single upstream subscription')
  equal(engine.getTradesSeries(request) === earlySnapshot, true, 'late consumer shares the derived snapshot')
  equal(earlySnapshot?.samples.length, 2, 'late consumer sees the existing ordered samples')
  connector.emitTrade(0, makeTrade(41200, 102))
  equal(early.trades.length, 3, 'early consumer receives the new live update')
  equal(late.trades.length, 1, 'late consumer receives only post-join trade callbacks')
  equal(engine.getTradesSeries(request)?.samples.map((sample) => sample.price).join(','), '41000,41100,41200', 'consumers see one ordered series')
  equal(engine.getLastPrice(request), 41200, 'shared Last Price follows the newest live trade')
  earlySub.unsubscribe()
  lateSub.unsubscribe()
}

// Separate stream keys keep separate series; equivalent settings share one series.
{
  const sourceA = new FakeConnector('source-a')
  const engine = createTradesEngine([sourceA])
  const base: TradesStreamRequest = { ...BTC_REQUEST, connectorId: 'source-a' }
  const eth: TradesStreamRequest = { ...base, instrument: 'ETHUSDT' }
  const fastA: TradesStreamRequest = { ...base, settings: { depth: 5, throttle: 'fast' } }
  const fastB: TradesStreamRequest = { ...base, settings: { throttle: 'fast', depth: 5 } }
  const subs = [base, eth, fastA, fastB].map((request) => engine.subscribeTrades(request, makeConsumer().listener))
  sourceA.emitTrade(0, makeTrade(42000, 200))
  sourceA.emitTrade(2, makeTrade(42500, 201))
  equal(engine.getTradesSeries(base)?.samples.map((sample) => sample.price).join(','), '42000', 'static key series keeps its own sample')
  equal(engine.getTradesSeries(eth)?.samples.length, 0, 'ETH series stays isolated from BTC samples')
  equal(engine.getTradesSeries(fastA) === engine.getTradesSeries(fastB), true, 'equivalent settings share a series')
  equal(engine.getTradesSeries(fastA)?.samples.map((sample) => sample.price).join(','), '42500', 'settings series keeps its own sample')
  for (const sub of subs) sub.unsubscribe()
}

// Last-consumer release stops upstream and disposes the window; one release keeps it alive.
{
  const connector = new FakeConnector('release-source')
  const engine = createTradesEngine([connector])
  const request: TradesStreamRequest = { ...BTC_REQUEST, connectorId: 'release-source' }
  const first = makeConsumer()
  const second = makeConsumer()
  const firstSub = engine.subscribeTrades(request, first.listener)
  const secondSub = engine.subscribeTrades(request, second.listener)
  connector.emitTrade(0, makeTrade(45000, 300))
  connector.emitTrade(0, makeTrade(45100, 301))
  const shared = engine.getTradesSeries(request)
  firstSub.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 0, 'releasing one consumer keeps upstream running')
  equal(engine.getTradesSeries(request) === shared, true, 'releasing one consumer keeps the shared series')
  connector.emitTrade(0, makeTrade(45200, 302))
  equal(engine.getTradesSeries(request)?.samples.length, 3, 'remaining consumer keeps the series updating')
  equal(first.trades.length, 2, 'released consumer receives no further trades')
  secondSub.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 1, 'releasing the last consumer stops upstream once')
  equal(engine.getTradesSeries(request), undefined, 'releasing the last consumer removes the series')
  equal(engine.getLastPrice(request), undefined, 'releasing the last consumer removes Last Price')
  connector.emitTrade(0, makeTrade(45300, 303))
  equal(second.trades.length, 3, 'stale emissions after release are ignored')
  equal(engine.getTradesSeries(request), undefined, 'stale emissions do not revive the disposed series')
  const fresh = makeConsumer()
  const freshSub = engine.subscribeTrades(request, fresh.listener)
  equal(connector.subscriptions.length, 2, 'resubscribing after release opens a fresh upstream subscription')
  const freshSnapshot = engine.getTradesSeries(request)
  equal(freshSnapshot?.samples.length, 0, 'fresh stream starts with a reset empty window')
  equal(freshSnapshot?.lastPrice, undefined, 'fresh stream starts without stale Last Price')
  connector.emitTrade(1, makeTrade(46000, 400))
  equal(engine.getTradesSeries(request)?.samples[0].price, 46000, 'fresh series starts from its own live trade')
  equal(fresh.trades.length, 1, 'fresh consumer receives fresh live trades')
  freshSub.unsubscribe()
  equal(connector.subscriptions[1].unsubscribes, 1, 'fresh subscription releases upstream once')
}

// Source errors and throwing consumers stay isolated from the shared series.
{
  const sourceA = new FakeConnector('source-a')
  const sourceB = new FakeConnector('source-b')
  const engine = createTradesEngine([sourceA, sourceB])
  const a1 = makeConsumer()
  const a2 = makeConsumer()
  const b = makeConsumer()
  const aRequest: TradesStreamRequest = { ...BTC_REQUEST, connectorId: 'source-a' }
  const bRequest: TradesStreamRequest = { ...BTC_REQUEST, connectorId: 'source-b' }
  const a1Sub = engine.subscribeTrades(aRequest, a1.listener)
  const a2Sub = engine.subscribeTrades(aRequest, a2.listener)
  const bSub = engine.subscribeTrades(bRequest, b.listener)
  sourceA.emitTrade(0, makeTrade(47000, 500))
  const sourceError = new Error('socket dropped')
  sourceA.emitError(0, sourceError)
  equal(a1.errors[0], sourceError, 'first consumer receives the source error')
  equal(a2.errors[0], sourceError, 'second consumer receives the source error')
  check(b.errors.length === 0 && engine.getTradesSeries(bRequest)?.samples.length === 0, 'error stays isolated to its source')
  equal(engine.getTradesSeries(aRequest)?.samples.length, 1, 'source error keeps the last live sample')
  const consumerErrors: unknown[] = []
  const crashingSub = engine.subscribeTrades(aRequest, {
    onTrade: () => { throw new Error('consumer bug') },
    onError: (error) => { consumerErrors.push(error) },
  })
  sourceA.emitTrade(0, makeTrade(47100, 501))
  equal(engine.getTradesSeries(aRequest)?.samples.length, 2, 'series updates before consumer callbacks are guarded')
  equal(engine.getTradesSeries(aRequest)?.lastPrice, 47100, 'series Last Price updates when a consumer throws')
  equal(a1.trades.length, 2, 'healthy consumer receives the trade after another throws')
  equal(a2.trades.length, 2, 'second healthy consumer receives the trade too')
  equal((consumerErrors[0] as Error | undefined)?.message, 'consumer bug', 'throwing consumer error is reported')
  equal(engine.getTradesSeries(bRequest)?.samples.length, 0, 'other source series is unaffected')
  a1Sub.unsubscribe()
  a2Sub.unsubscribe()
  bSub.unsubscribe()
  crashingSub.unsubscribe()
}

// A failed start after a synchronous live trade disposes the partial window before retry.
{
  const connector = new FakeConnector('sync-trade-source')
  const engine = createTradesEngine([connector])
  const request: TradesStreamRequest = { ...BTC_REQUEST, connectorId: 'sync-trade-source' }
  const failure = new Error('subscribe failed after synchronous trade')
  connector.failNextSubscribe = failure
  const consumer = makeConsumer()
  let inFlightCount = -1
  let inFlightPrice = -1
  const listener: TradesListener = {
    onTrade: (trade) => {
      consumer.trades.push(trade)
      const snapshot = engine.getTradesSeries(request)
      inFlightCount = snapshot?.samples.length ?? -1
      inFlightPrice = snapshot?.samples[0].price ?? -1
    },
    onError: (error) => { consumer.errors.push(error) },
  }
  connector.beforeSubscribeFails = (upstream) => { upstream.onTrade(makeTrade(49000, 700)) }
  const sub = engine.subscribeTrades(request, listener)
  equal(inFlightCount, 1, 'in-flight stream derives a sample during synchronous subscribe')
  equal(inFlightPrice, 49000, 'in-flight sample matches the synchronous live trade')
  equal(consumer.errors[0], failure, 'subscriber receives the failed-start error')
  equal(engine.getTradesSeries(request), undefined, 'failed start disposes the partial series')
  sub.unsubscribe()
  equal(connector.subscriptions.length, 0, 'failed start retains no upstream subscription')
  const retrySub = engine.subscribeTrades(request, makeConsumer().listener)
  equal(connector.subscriptions.length, 1, 'retry after failed start opens a fresh upstream subscription')
  equal(engine.getTradesSeries(request)?.samples.length, 0, 'retry stream starts with a reset empty window')
  equal(engine.getTradesSeries(request)?.lastPrice, undefined, 'retry stream starts without stale Last Price')
  connector.emitTrade(0, makeTrade(49100, 701))
  equal(engine.getTradesSeries(request)?.samples[0].price, 49100, 'retry series starts from its fresh live trade')
  retrySub.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 1, 'retry subscription releases upstream once')
}

console.log(`PASS: trades series checks (${checks} assertions)`)
