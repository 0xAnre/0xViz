/** Deterministic Shared Order Book engine checks with an in-memory fake connector; run with `node engine/orderBookEngine.test.ts`. */
import type { Connector, DataCapability, ModuleIdentity, OrderBook, OrderBookCapability, OrderBookListener, OrderBookSubscription, TradesListener, TradesSubscription } from '../contracts/index.ts'
import { createOrderBookEngine, type OrderBookStreamRequest } from './index.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
class FakeConnector implements Connector {
  readonly identity: ModuleIdentity
  readonly availableData: readonly DataCapability[] = [{ dataType: 'trades', instruments: ['BTCUSDT'] }]
  readonly orderBookAvailableData: readonly OrderBookCapability[]
  readonly subscriptions: Array<{ instrument: string; listener: OrderBookListener; unsubscribes: number }> = []
  failNext = false
  constructor(id: string, instruments: readonly string[] = ['BTCUSDT'], capabilities?: readonly OrderBookCapability[]) {
    this.identity = { id, displayName: id, version: '1.0.0', author: 'test' }
    this.orderBookAvailableData = capabilities ?? [{ dataType: 'orderBook', instruments }]
  }
  subscribeTrades(_instrument: string, _listener: TradesListener): TradesSubscription { return { unsubscribe() {} } }
  subscribeOrderBook(instrument: string, listener: OrderBookListener): OrderBookSubscription {
    if (this.failNext) { this.failNext = false; throw new Error('subscribe failed') }
    const record = { instrument, listener, unsubscribes: 0 }; this.subscriptions.push(record)
    return { unsubscribe: () => { record.unsubscribes += 1 } }
  }
  emit(index: number, orderBook: OrderBook): void { this.subscriptions[index].listener.onOrderBook(orderBook) }
  emitError(index: number, error: unknown): void { this.subscriptions[index].listener.onError?.(error) }
}
interface Consumer { books: OrderBook[]; errors: unknown[]; listener: OrderBookListener }
function makeConsumer(): Consumer { const books: OrderBook[] = [], errors: unknown[] = []; return { books, errors, listener: { onOrderBook: (orderBook) => { books.push(orderBook) }, onError: (error) => { errors.push(error) } } } }
const T0 = 1_700_000_000_000
const book = (timestamp: number, bid: number, ask: number): OrderBook => ({ timestamp, venue: 'fake', symbol: 'BTCUSDT', bids: [{ price: bid, quantity: 1 }], asks: [{ price: ask, quantity: 2 }] })
const BTC: OrderBookStreamRequest = { connectorId: 'fake-a', dataType: 'orderBook', instrument: 'BTCUSDT' }
{
  const connector = new FakeConnector('fake-a'), engine = createOrderBookEngine([connector])
  const first = makeConsumer(), second = makeConsumer()
  const firstSub = engine.subscribeOrderBook(BTC, first.listener), secondSub = engine.subscribeOrderBook(BTC, second.listener)
  equal(connector.subscriptions.length, 1, 'two consumers share one upstream order book subscription')
  const snapshot = book(T0, 100, 101); connector.emit(0, snapshot)
  check(first.books[0] === snapshot && second.books[0] === snapshot, 'both consumers receive the same shared snapshot')
  const late = makeConsumer(), lateSub = engine.subscribeOrderBook(BTC, late.listener)
  equal(`${connector.subscriptions.length}/${late.books.length}/${late.books[0] === snapshot}`, '1/1/true', 'late consumer reuses the stream and immediately receives the latest snapshot')
  connector.emit(0, book(T0 + 100, 102, 103))
  equal(`${first.books.length}/${second.books.length}/${late.books.length}`, '2/2/2', 'all consumers receive the next shared snapshot')
  firstSub.unsubscribe(); firstSub.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 0, 'releasing one consumer keeps the shared upstream active')
  connector.emit(0, book(T0 + 200, 104, 105))
  equal(`${first.books.length}/${second.books.length}/${late.books.length}`, '2/3/3', 'released consumer receives no further updates')
  secondSub.unsubscribe(); lateSub.unsubscribe(); lateSub.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 1, 'releasing the last consumer stops upstream exactly once')
  connector.emit(0, book(T0 + 300, 106, 107))
  equal(`${first.books.length}/${second.books.length}/${late.books.length}`, '2/3/3', 'stale upstream emissions after release are ignored')
}
{
  const sourceA = new FakeConnector('source-a', ['BTCUSDT', 'ETHUSDT']), sourceB = new FakeConnector('source-b'), engine = createOrderBookEngine([sourceA, sourceB])
  const subscriptions = [
    engine.subscribeOrderBook({ ...BTC, connectorId: 'source-a' }, makeConsumer().listener),
    engine.subscribeOrderBook({ ...BTC, connectorId: 'source-a', instrument: 'ETHUSDT' }, makeConsumer().listener),
    engine.subscribeOrderBook({ ...BTC, connectorId: 'source-b' }, makeConsumer().listener),
    engine.subscribeOrderBook({ ...BTC, connectorId: 'source-a', settings: { b: 2, a: 'x' } }, makeConsumer().listener),
    engine.subscribeOrderBook({ ...BTC, connectorId: 'source-a', settings: { a: 'x', b: 2 } }, makeConsumer().listener),
  ]
  equal(`${sourceA.subscriptions.length}/${sourceB.subscriptions.length}`, '3/1', 'distinct connector/instrument/settings streams; settings key order shares')
  for (const subscription of subscriptions) subscription.unsubscribe()
}
{
  const connector = new FakeConnector('fake-a'), engine = createOrderBookEngine([connector])
  const listenerError = new Error('order book listener failed'), failingBooks: OrderBook[] = [], failingErrors: unknown[] = []
  const healthy = makeConsumer()
  const failing: Consumer = { books: failingBooks, errors: failingErrors, listener: { onOrderBook(orderBook) { failingBooks.push(orderBook); throw listenerError }, onError(error) { failingErrors.push(error); throw new Error('error handler failed') } } }
  const healthySub = engine.subscribeOrderBook(BTC, healthy.listener), failingSub = engine.subscribeOrderBook(BTC, failing.listener)
  connector.emit(0, book(T0, 1, 2))
  equal(`${healthy.books.length}/${failingBooks.length}/${failingErrors[0] === listenerError}`, '1/1/true', 'throwing consumer is isolated and reported to that consumer')
  const upstreamError = new Error('upstream order book failed'); connector.emitError(0, upstreamError)
  equal(`${healthy.errors[0] === upstreamError}/${failingErrors[1] === upstreamError}`, 'true/true', 'upstream errors reach every consumer while throwing handlers stay isolated')
  healthySub.unsubscribe(); failingSub.unsubscribe()
  const unknown = makeConsumer(); createOrderBookEngine([]).subscribeOrderBook(BTC, unknown.listener)
  equal(messageOf(unknown.errors[0]), 'Unknown connector "fake-a".', 'unknown connector is reported without starting upstream')
  const noBook = makeConsumer(); createOrderBookEngine([new FakeConnector('fake-a', ['BTCUSDT'], [])]).subscribeOrderBook(BTC, noBook.listener)
  equal(messageOf(noBook.errors[0]), 'Connector "fake-a" does not supply orderBook for BTCUSDT.', 'connector without Order Book capability is rejected')
  let duplicate = ''
  try { createOrderBookEngine([new FakeConnector('dup'), new FakeConnector('dup')]) } catch (error) { duplicate = messageOf(error) }
  equal(duplicate, 'Duplicate connector ID "dup" for Order Book engine.', 'duplicate connector IDs are rejected')
  connector.failNext = true; const failed = makeConsumer(), before = connector.subscriptions.length
  const failedSub = engine.subscribeOrderBook(BTC, failed.listener)
  equal(messageOf(failed.errors[0]), 'subscribe failed', 'failed upstream start notifies the attached consumer')
  failedSub.unsubscribe()
  const retry = makeConsumer(), retrySub = engine.subscribeOrderBook(BTC, retry.listener)
  equal(connector.subscriptions.length, before + 1, 'failed stream leaves no dead stream; next request starts a fresh upstream')
  connector.emit(before, book(T0, 5, 6)); equal(retry.books.length, 1, 'replacement stream delivers snapshots')
  retrySub.unsubscribe()
  equal(connector.subscriptions[before].unsubscribes, 1, 'replacement stream releases its upstream once')
}
console.log(`PASS: order book engine checks (${checks} assertions)`)
