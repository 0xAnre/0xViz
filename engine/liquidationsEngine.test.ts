/** Deterministic Shared Liquidations engine checks with an in-memory fake connector; run with `node engine/liquidationsEngine.test.ts`. */
import type { Connector, DataCapability, Liquidation, LiquidationCapability, LiquidationsListener, LiquidationsSubscription, ModuleIdentity, TradesListener, TradesSubscription } from '../contracts/index.ts'
import { createLiquidationsEngine, type LiquidationsStreamRequest } from './index.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
class FakeConnector implements Connector {
  readonly identity: ModuleIdentity; readonly availableData: readonly DataCapability[] = [{ dataType: 'trades', instruments: ['BTCUSDT'] }]
  readonly liquidationAvailableData: readonly LiquidationCapability[]; readonly subscriptions: Array<{ instrument: string; listener: LiquidationsListener; unsubscribes: number }> = []
  failNext = false
  constructor(id: string, instruments: readonly string[] = ['BTCUSDT'], capabilities?: readonly LiquidationCapability[]) {
    this.identity = { id, displayName: id, version: '1.0.0', author: 'test' }; this.liquidationAvailableData = capabilities ?? [{ dataType: 'liquidations', instruments }]
  }
  subscribeTrades(_instrument: string, _listener: TradesListener): TradesSubscription { return { unsubscribe() {} } }
  subscribeLiquidations(instrument: string, listener: LiquidationsListener): LiquidationsSubscription {
    if (this.failNext) { this.failNext = false; throw new Error('subscribe failed') }
    const record = { instrument, listener, unsubscribes: 0 }; this.subscriptions.push(record)
    return { unsubscribe: () => { record.unsubscribes += 1 } }
  }
  emit(index: number, liquidation: Liquidation): void { this.subscriptions[index].listener.onLiquidation(liquidation) }
  emitError(index: number, error: unknown): void { this.subscriptions[index].listener.onError?.(error) }
}
interface Consumer { events: Liquidation[]; errors: unknown[]; listener: LiquidationsListener }
function makeConsumer(): Consumer { const events: Liquidation[] = [], errors: unknown[] = []; return { events, errors, listener: { onLiquidation: (liquidation) => { events.push(liquidation) }, onError: (error) => { errors.push(error) } } } }
const T0 = 1_700_000_000_000
const event = (timestamp: number, side: 'long' | 'short' = 'long'): Liquidation => ({ timestamp, venue: 'fake', symbol: 'BTCUSDT', side, price: 42_000, quantity: 0.5, notional: 21_000 })
const BTC: LiquidationsStreamRequest = { connectorId: 'fake-a', dataType: 'liquidations', instrument: 'BTCUSDT' }
{
  const connector = new FakeConnector('fake-a'), engine = createLiquidationsEngine([connector])
  const first = makeConsumer(), second = makeConsumer()
  const firstSub = engine.subscribeLiquidations(BTC, first.listener), secondSub = engine.subscribeLiquidations(BTC, second.listener)
  equal(connector.subscriptions.length, 1, 'two consumers share one upstream liquidations subscription')
  const firstEvent = event(T0); connector.emit(0, firstEvent)
  check(first.events[0] === firstEvent && second.events[0] === firstEvent, 'both consumers receive the same shared liquidation event')
  const late = makeConsumer(), lateSub = engine.subscribeLiquidations(BTC, late.listener)
  equal(`${connector.subscriptions.length}/${late.events.length}`, '1/0', 'late consumer reuses the stream and receives no replayed completed events')
  connector.emit(0, event(T0 + 100, 'short'))
  equal(`${first.events.length}/${second.events.length}/${late.events.length}`, '2/2/1', 'all consumers receive the next shared event')
  firstSub.unsubscribe(); firstSub.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 0, 'releasing one consumer keeps the shared upstream active')
  connector.emit(0, event(T0 + 200))
  equal(`${first.events.length}/${second.events.length}/${late.events.length}`, '2/3/2', 'released consumer receives no further events')
  secondSub.unsubscribe(); lateSub.unsubscribe(); lateSub.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 1, 'releasing the last consumer stops upstream exactly once')
  connector.emit(0, event(T0 + 300))
  equal(`${first.events.length}/${second.events.length}/${late.events.length}`, '2/3/2', 'stale upstream emissions after release are ignored')
  const replacement = makeConsumer(), replacementSub = engine.subscribeLiquidations(BTC, replacement.listener); connector.emit(0, event(T0 + 400))
  equal(`${replacement.events.length}/${connector.subscriptions.length}`, '0/2', 'released stream emissions never leak into a replacement stream')
  connector.emit(1, event(T0 + 500)); equal(replacement.events.length, 1, 'replacement stream delivers its own events')
  replacementSub.unsubscribe(); equal(connector.subscriptions[1].unsubscribes, 1, 'replacement stream releases its upstream once')
}
{
  const sourceA = new FakeConnector('source-a', ['BTCUSDT', 'ETHUSDT']), sourceB = new FakeConnector('source-b'), engine = createLiquidationsEngine([sourceA, sourceB])
  const subscriptions = [
    engine.subscribeLiquidations({ ...BTC, connectorId: 'source-a' }, makeConsumer().listener),
    engine.subscribeLiquidations({ ...BTC, connectorId: 'source-a', instrument: 'ETHUSDT' }, makeConsumer().listener),
    engine.subscribeLiquidations({ ...BTC, connectorId: 'source-b' }, makeConsumer().listener),
    engine.subscribeLiquidations({ ...BTC, connectorId: 'source-a', settings: { b: 2, a: 'x' } }, makeConsumer().listener),
    engine.subscribeLiquidations({ ...BTC, connectorId: 'source-a', settings: { a: 'x', b: 2 } }, makeConsumer().listener),
  ]
  equal(`${sourceA.subscriptions.length}/${sourceB.subscriptions.length}`, '3/1', 'distinct connector/instrument/settings streams; settings key order shares')
  for (const subscription of subscriptions) subscription.unsubscribe()
}
{
  const connector = new FakeConnector('fake-a'), engine = createLiquidationsEngine([connector])
  const listenerError = new Error('liquidation listener failed'), failingEvents: Liquidation[] = [], failingErrors: unknown[] = [], healthy = makeConsumer()
  const failing: Consumer = { events: failingEvents, errors: failingErrors, listener: { onLiquidation(liquidation) { failingEvents.push(liquidation); throw listenerError }, onError(error) { failingErrors.push(error); throw new Error('error handler failed') } } }
  const healthySub = engine.subscribeLiquidations(BTC, healthy.listener), failingSub = engine.subscribeLiquidations(BTC, failing.listener)
  connector.emit(0, event(T0))
  equal(`${healthy.events.length}/${failingEvents.length}/${failingErrors[0] === listenerError}`, '1/1/true', 'throwing consumer is isolated and reported to that consumer')
  const upstreamError = new Error('upstream liquidations failed'); connector.emitError(0, upstreamError)
  equal(`${healthy.errors[0] === upstreamError}/${failingErrors[1] === upstreamError}`, 'true/true', 'upstream errors reach every consumer while throwing handlers stay isolated')
  healthySub.unsubscribe(); failingSub.unsubscribe()
  const unknown = makeConsumer(); createLiquidationsEngine([]).subscribeLiquidations(BTC, unknown.listener); equal(messageOf(unknown.errors[0]), 'Unknown connector "fake-a".', 'unknown connector is reported without starting upstream')
  const noEvents = makeConsumer(); createLiquidationsEngine([new FakeConnector('fake-a', ['BTCUSDT'], [])]).subscribeLiquidations(BTC, noEvents.listener); equal(messageOf(noEvents.errors[0]), 'Connector "fake-a" does not supply liquidations for BTCUSDT.', 'connector without Liquidations capability is rejected')
  let duplicate = ''
  try { createLiquidationsEngine([new FakeConnector('dup'), new FakeConnector('dup')]) } catch (error) { duplicate = messageOf(error) }
  equal(duplicate, 'Duplicate connector ID "dup" for Liquidations engine.', 'duplicate connector IDs are rejected')
  connector.failNext = true; const failed = makeConsumer(), before = connector.subscriptions.length
  const failedSub = engine.subscribeLiquidations(BTC, failed.listener); equal(messageOf(failed.errors[0]), 'subscribe failed', 'failed upstream start notifies the attached consumer')
  failedSub.unsubscribe()
  const retry = makeConsumer(), retrySub = engine.subscribeLiquidations(BTC, retry.listener); equal(connector.subscriptions.length, before + 1, 'failed stream leaves no dead stream; next request starts a fresh upstream')
  connector.emit(before, event(T0, 'short')); equal(retry.events.length, 1, 'replacement stream delivers liquidation events')
  retrySub.unsubscribe(); equal(connector.subscriptions[before].unsubscribes, 1, 'replacement stream releases its upstream once')
}
console.log(`PASS: liquidations engine checks (${checks} assertions)`)
