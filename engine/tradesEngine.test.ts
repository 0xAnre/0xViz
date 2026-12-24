/**
 * Deterministic Shared Trades engine checks with an in-memory fake connector.
 * Runs from the repo root with `node engine/tradesEngine.test.ts` (Node 24 type stripping).
 */
import type { Connector, DataCapability, ModuleIdentity, Trade, TradesListener, TradesSubscription } from '../contracts/index.ts'
import { createTradesEngine, type TradesStreamRequest } from './index.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
function equal(actual: unknown, expected: unknown, message: string): void {
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
}
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

interface FakeSubscription { instrument: string; listener: TradesListener; unsubscribes: number }

class FakeConnector implements Connector {
  readonly identity: ModuleIdentity
  readonly availableData: readonly DataCapability[]
  readonly subscriptions: FakeSubscription[] = []
  subscribeAttempts = 0
  failNextSubscribe: Error | undefined
  beforeSubscribeFails: ((listener: TradesListener) => void) | undefined

  constructor(id: string, instruments: readonly string[] = ['BTCUSDT', 'ETHUSDT']) {
    this.identity = { id, displayName: id, version: '1.0.0', author: 'test' }
    this.availableData = [{ dataType: 'trades', instruments }]
  }
  subscribeTrades(instrument: string, listener: TradesListener): TradesSubscription {
    this.subscribeAttempts += 1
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
  emitTrade(index: number, trade: Trade): void {
    this.subscriptions[index].listener.onTrade(trade)
  }
  emitError(index: number, error: unknown): void {
    this.subscriptions[index].listener.onError?.(error)
  }
}

function makeConsumer(): { trades: Trade[]; errors: unknown[]; listener: TradesListener } {
  const trades: Trade[] = []
  const errors: unknown[] = []
  const listener: TradesListener = {
    onTrade: (trade) => { trades.push(trade) },
    onError: (error) => { errors.push(error) },
  }
  return { trades, errors, listener }
}

let tradeSequence = 0
function makeTrade(price: number, symbol = 'BTCUSDT'): Trade {
  tradeSequence += 1
  return {
    timestamp: 1_700_000_000_000 + tradeSequence, venue: 'fake', symbol, price,
    quantity: 0.5, side: 'buy', tradeId: String(tradeSequence),
  }
}

const BTC_REQUEST: TradesStreamRequest = {
  connectorId: 'fake-a', dataType: 'trades', instrument: 'BTCUSDT',
}

// Sharing, Last Price derivation and ref-counted release on one stream.
{
  const connector = new FakeConnector('fake-a')
  const engine = createTradesEngine([connector])
  const first = makeConsumer()
  const second = makeConsumer()
  const firstSub = engine.subscribeTrades(BTC_REQUEST, first.listener)
  const secondSub = engine.subscribeTrades(BTC_REQUEST, second.listener)
  equal(connector.subscriptions.length, 1, 'two consumers share exactly one upstream subscription')

  connector.emitTrade(0, makeTrade(42000))
  equal(first.trades.length, 1, 'first consumer receives shared updates')
  equal(second.trades.length, 1, 'second consumer receives shared updates')
  equal(engine.getLastPrice(BTC_REQUEST), 42000, 'Last Price equals latest trade price')

  firstSub.unsubscribe()
  firstSub.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 0, 'releasing one keeps the shared stream')
  connector.emitTrade(0, makeTrade(42100))
  equal(first.trades.length, 1, 'released consumer receives no further updates')
  equal(second.trades.length, 2, 'remaining consumer keeps receiving updates')
  equal(engine.getLastPrice(BTC_REQUEST), 42100, 'Last Price follows latest shared trade')

  secondSub.unsubscribe()
  secondSub.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 1, 'releasing last stops upstream exactly once')
  equal(engine.getLastPrice(BTC_REQUEST), undefined, 'stopped stream exposes no Last Price')
  connector.emitTrade(0, makeTrade(42200))
  equal(second.trades.length, 2, 'stale upstream emissions after stop are ignored')
  equal(engine.getLastPrice(BTC_REQUEST), undefined, 'stale emissions do not revive Last Price')
}

// Distinct source and instrument get distinct subscriptions without touching each other.
{
  const sourceA = new FakeConnector('source-a')
  const sourceB = new FakeConnector('source-b')
  const engine = createTradesEngine([sourceA, sourceB])
  const btc = makeConsumer()
  const eth = makeConsumer()
  const otherSource = makeConsumer()
  const sourceARequest: TradesStreamRequest = { ...BTC_REQUEST, connectorId: 'source-a' }
  const btcSub = engine.subscribeTrades(sourceARequest, btc.listener)
  const ethSub = engine.subscribeTrades({ ...sourceARequest, instrument: 'ETHUSDT' }, eth.listener)
  const otherSub = engine.subscribeTrades({ ...BTC_REQUEST, connectorId: 'source-b' }, otherSource.listener)
  equal(sourceA.subscriptions.length, 2, 'distinct instruments get distinct source subscriptions')
  equal(sourceA.subscriptions[0].instrument, 'BTCUSDT', 'first subscription targets BTCUSDT')
  equal(sourceA.subscriptions[1].instrument, 'ETHUSDT', 'second subscription targets ETHUSDT')
  equal(sourceB.subscriptions.length, 1, 'a distinct source gets its own subscription')
  sourceA.emitTrade(0, makeTrade(42000))
  equal(btc.trades.length, 1, 'BTC consumer receives BTC updates')
  equal(eth.trades.length, 0, 'ETH consumer is isolated from BTC updates')
  equal(otherSource.trades.length, 0, 'other source consumer is isolated from source-a updates')
  btcSub.unsubscribe()
  equal(sourceA.subscriptions[0].unsubscribes, 1, 'stopping BTC releases only BTC upstream')
  equal(sourceA.subscriptions[1].unsubscribes, 0, 'unrelated subscription on same source survives')
  ethSub.unsubscribe()
  otherSub.unsubscribe()
}

// Stream settings are part of the sharing key; key order does not change the key.
{
  const connector = new FakeConnector('settings-source')
  const engine = createTradesEngine([connector])
  const a = makeConsumer()
  const b = makeConsumer()
  const c = makeConsumer()
  const base: TradesStreamRequest = { ...BTC_REQUEST, connectorId: 'settings-source' }
  const subA = engine.subscribeTrades({ ...base, settings: { depth: 5, throttle: 'fast' } }, a.listener)
  const subB = engine.subscribeTrades({ ...base, settings: { throttle: 'fast', depth: 5 } }, b.listener)
  equal(connector.subscriptions.length, 1, 'equivalent settings in any key order share one subscription')
  const subC = engine.subscribeTrades({ ...base, settings: { depth: 5, throttle: 'slow' } }, c.listener)
  equal(connector.subscriptions.length, 2, 'different stream settings get distinct subscriptions')
  subA.unsubscribe()
  subB.unsubscribe()
  subC.unsubscribe()
}

// Last Price is derived once per distinct stream, not once per consumer.
{
  const connector = new FakeConnector('price-source')
  const engine = createTradesEngine([connector])
  const first = makeConsumer()
  const second = makeConsumer()
  const request: TradesStreamRequest = { ...BTC_REQUEST, connectorId: 'price-source' }
  const firstSub = engine.subscribeTrades(request, first.listener)
  const secondSub = engine.subscribeTrades(request, second.listener)
  let priceReads = 0
  const trackedTrade: Trade = {
    timestamp: 1, venue: 'fake', symbol: 'BTCUSDT', quantity: 1, side: 'sell', tradeId: 'tracked',
    get price() { priceReads += 1; return 43000 },
  }
  connector.emitTrade(0, trackedTrade)
  equal(priceReads, 1, 'each trade price is processed once per distinct stream')
  equal(engine.getLastPrice(request), 43000, 'Last Price equals the latest trade price')
  connector.emitTrade(0, makeTrade(43100))
  equal(engine.getLastPrice(request), 43100, 'Last Price updates to the newest trade price')
  firstSub.unsubscribe()
  secondSub.unsubscribe()
}

// Source errors and faulty consumers stay isolated and reported.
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
  const sourceError = new Error('socket dropped')
  sourceA.emitError(0, sourceError)
  equal(a1.errors[0], sourceError, 'first consumer receives the source error')
  equal(a2.errors[0], sourceError, 'second consumer receives the source error')
  equal(b.errors.length, 0, 'error is isolated to its own source stream')
  const consumerErrors: unknown[] = []
  const crashingSub = engine.subscribeTrades(aRequest, {
    onTrade: () => { throw new Error('consumer bug') },
    onError: (error) => { consumerErrors.push(error) },
  })
  sourceA.emitTrade(0, makeTrade(44000))
  equal(a1.trades.length, 1, 'source error does not stop later trade delivery')
  equal(a2.trades.length, 1, 'both healthy consumers receive the trade')
  equal(consumerErrors.length, 1, 'throwing consumer error is reported to that consumer')
  equal(messageOf(consumerErrors[0]), 'consumer bug', 'reported consumer error keeps its message')
  equal(b.trades.length, 0, 'other source stream is unaffected')
  a1Sub.unsubscribe()
  a2Sub.unsubscribe()
  bSub.unsubscribe()
  crashingSub.unsubscribe()
}

// Failed starts, unknown connectors and unsupported instruments report safely.
{
  const down = new FakeConnector('source-down')
  down.failNextSubscribe = new Error('subscribe failed')
  const healthy = new FakeConnector('source-healthy')
  const btcOnly = new FakeConnector('btc-only', ['BTCUSDT'])
  const engine = createTradesEngine([down, healthy, btcOnly])
  const downConsumer = makeConsumer()
  const downSub = engine.subscribeTrades({ ...BTC_REQUEST, connectorId: 'source-down' }, downConsumer.listener)
  equal(downConsumer.errors.length, 1, 'connector subscribe failure is reported to consumer')
  equal(messageOf(downConsumer.errors[0]), 'subscribe failed', 'subscribe failure keeps its message')
  downSub.unsubscribe()
  downSub.unsubscribe()
  equal(down.subscriptions.length, 0, 'failed start creates no retained upstream subscription')

  const healthyConsumer = makeConsumer()
  const healthySub = engine.subscribeTrades({ ...BTC_REQUEST, connectorId: 'source-healthy' }, healthyConsumer.listener)
  healthy.emitTrade(0, makeTrade(45000))
  equal(healthyConsumer.trades.length, 1, 'another source still subscribes after a failed source')
  healthySub.unsubscribe()

  const missingConsumer = makeConsumer()
  const missingSub = engine.subscribeTrades({ ...BTC_REQUEST, connectorId: 'missing' }, missingConsumer.listener)
  equal(missingConsumer.errors.length, 1, 'unknown connector is reported without crashing')
  missingSub.unsubscribe()

  const unsupportedConsumer = makeConsumer()
  const unsupportedSub = engine.subscribeTrades(
    { ...BTC_REQUEST, connectorId: 'btc-only', instrument: 'ETHUSDT' },
    unsupportedConsumer.listener,
  )
  equal(unsupportedConsumer.errors.length, 1, 'unsupported instrument is reported')
  equal(btcOnly.subscriptions.length, 0, 'connector is not called for an unsupported instrument')
  unsupportedSub.unsubscribe()

  // A failed stream is not retained, so a later consumer can retry normally.
  const retryConsumer = makeConsumer()
  const retrySub = engine.subscribeTrades({ ...BTC_REQUEST, connectorId: 'source-down' }, retryConsumer.listener)
  equal(down.subscriptions.length, 1, 'retry after failed start opens a new subscription')
  retrySub.unsubscribe()
  equal(down.subscriptions[0].unsubscribes, 1, 'retry subscription releases upstream once')
}

// Synchronous onError before a failed start cannot strand a dead stream or added consumers.
{
  const connector = new FakeConnector('sync-error-source')
  const engine = createTradesEngine([connector])
  const request: TradesStreamRequest = { ...BTC_REQUEST, connectorId: 'sync-error-source' }
  const failure = new Error('subscribe failed after synchronous error')
  connector.failNextSubscribe = failure
  const first = makeConsumer()
  const second = makeConsumer()
  let secondSub: TradesSubscription | undefined
  const firstListener: TradesListener = {
    onTrade: first.listener.onTrade,
    onError: (error) => {
      first.errors.push(error)
      if (!secondSub) secondSub = engine.subscribeTrades(request, second.listener)
    },
  }
  connector.beforeSubscribeFails = (listener) => {
    listener.onError?.(new Error('synchronous transport error'))
  }
  const firstSub = engine.subscribeTrades(request, firstListener)
  equal(connector.subscribeAttempts, 1, 'failed start called connector subscribe once')
  equal(first.errors.length, 2, 'original consumer receives sync error and failed-start error')
  equal(messageOf(first.errors[1]), 'subscribe failed after synchronous error', 'original consumer receives failed-start error')
  equal(second.errors.length, 1, 'reentrant consumer attached to the failed start is notified')
  equal(second.errors[0], failure, 'reentrant consumer receives the failed-start error')
  equal(engine.getLastPrice(request), undefined, 'failed stream is removed from Last Price lookup')
  secondSub?.unsubscribe()
  firstSub.unsubscribe()
  equal(secondSub !== undefined, true, 'reentrant consumer subscribed to the in-flight stream')
  equal(connector.subscriptions.length, 0, 'failed start leaves no retained upstream subscription')
  const retry = makeConsumer()
  const retrySub = engine.subscribeTrades(request, retry.listener)
  equal(
    connector.subscribeAttempts,
    2,
    'later subscribe retries connector.subscribeTrades rather than reusing a dead stream',
  )
  equal(connector.subscriptions.length, 1, 'retry creates a fresh upstream subscription')
  connector.emitTrade(0, makeTrade(47000))
  equal(retry.trades.length, 1, 'retry consumer receives trades on the fresh stream')
  equal(second.trades.length, 0, 'failed-start consumer receives no retry trades')
  equal(engine.getLastPrice(request), 47000, 'retry stream derives Last Price normally')
  retrySub.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 1, 'retry subscription releases its fresh upstream once')
}

// Synchronous onTrade before a failed start cannot leave a stale Last Price or dead stream.
{
  const connector = new FakeConnector('sync-trade-source')
  const engine = createTradesEngine([connector])
  const request: TradesStreamRequest = { ...BTC_REQUEST, connectorId: 'sync-trade-source' }
  const failure = new Error('subscribe failed after synchronous trade')
  connector.failNextSubscribe = failure
  const first = makeConsumer()
  const second = makeConsumer()
  let secondSub: TradesSubscription | undefined
  const firstListener: TradesListener = {
    onTrade: (trade) => {
      first.trades.push(trade)
      if (!secondSub) secondSub = engine.subscribeTrades(request, second.listener)
    },
    onError: (error) => { first.errors.push(error) },
  }
  connector.beforeSubscribeFails = (listener) => {
    listener.onTrade(makeTrade(48000))
  }
  const firstSub = engine.subscribeTrades(request, firstListener)
  equal(connector.subscribeAttempts, 1, 'failed start called connector subscribe once after sync trade')
  equal(first.trades.length, 1, 'original consumer receives synchronous trade during subscribe')
  equal(secondSub !== undefined, true, 'reentrant consumer attached to the in-flight stream after sync trade')
  equal(first.errors.length, 1, 'original consumer is notified of the failed start')
  equal(first.errors[0], failure, 'original consumer receives the failed-start error after sync trade')
  equal(second.errors.length, 1, 'reentrant consumer is notified of the failed start')
  equal(second.errors[0], failure, 'reentrant consumer receives the failed-start error after sync trade')
  equal(engine.getLastPrice(request), undefined, 'failed start exposes no stale Last Price from synchronous trade')
  secondSub?.unsubscribe()
  firstSub.unsubscribe()
  equal(connector.subscriptions.length, 0, 'failed start after sync trade leaves no retained upstream subscription')
  const retry = makeConsumer()
  const retrySub = engine.subscribeTrades(request, retry.listener)
  equal(connector.subscribeAttempts, 2, 'later subscribe retries connector after a failed start with sync trade')
  equal(connector.subscriptions.length, 1, 'retry after sync-trade failure opens a fresh upstream subscription')
  equal(engine.getLastPrice(request), undefined, 'retry stream starts without stale Last Price')
  connector.emitTrade(0, makeTrade(48100))
  equal(retry.trades.length, 1, 'retry consumer receives trades on the fresh stream after sync trade failure')
  equal(engine.getLastPrice(request), 48100, 'retry stream derives Last Price from its own trade')
  retrySub.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 1, 'retry subscription after sync-trade failure releases upstream once')
}

console.log(`PASS: trades engine checks (${checks} assertions)`)
