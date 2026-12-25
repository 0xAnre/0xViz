/** Deterministic Shared Price Levels engine checks with an in-memory fake connector; run with `node engine/priceLevelsEngine.test.ts`. */
import type { Connector, DataCapability, ModuleIdentity, PriceLevel, PriceLevelProfile, PriceLevelsCapability, PriceLevelsListener, PriceLevelsSnapshot, PriceLevelsSubscription, TradesListener, TradesSubscription } from '../contracts/index.ts'
import { createPriceLevelsEngine, type PriceLevelsStreamRequest } from './index.ts'
let checks = 0; function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const equal = (actual: unknown, expected: unknown, message: string): void => { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error), PROFILES: readonly PriceLevelProfile[] = ['liquidation', 'stop-loss', 'take-profit']
class FakeConnector implements Connector { readonly identity: ModuleIdentity; readonly availableData: readonly DataCapability[] = [{ dataType: 'trades', instruments: ['BTC'] }]; readonly priceLevelsAvailableData: readonly PriceLevelsCapability[]; readonly subscriptions: Array<{ instrument: string; profile: PriceLevelProfile; listener: PriceLevelsListener; unsubscribes: number }> = []; failNext = false
  constructor(id: string, instruments: readonly string[] = ['BTC'], profiles: readonly PriceLevelProfile[] = PROFILES) { this.identity = { id, displayName: id, version: '1.0.0', author: 'test' }; this.priceLevelsAvailableData = [{ dataType: 'priceLevels', instruments, profiles }] }
  subscribeTrades(_instrument: string, _listener: TradesListener): TradesSubscription { return { unsubscribe() {} } }
  subscribePriceLevels(instrument: string, profile: PriceLevelProfile, listener: PriceLevelsListener): PriceLevelsSubscription { if (this.failNext) { this.failNext = false; throw new Error('subscribe failed') }; const record = { instrument, profile, listener, unsubscribes: 0 }; this.subscriptions.push(record); return { unsubscribe: () => { record.unsubscribes += 1 } } }
  emit(index: number, snapshot: PriceLevelsSnapshot): void { this.subscriptions[index].listener.onPriceLevels(snapshot) }
  emitError(index: number, error: unknown): void { this.subscriptions[index].listener.onError?.(error) }
}
interface Consumer { snapshots: PriceLevelsSnapshot[]; errors: unknown[]; listener: PriceLevelsListener }
const consumer = (): Consumer => { const snapshots: PriceLevelsSnapshot[] = [], errors: unknown[] = []; return { snapshots, errors, listener: { onPriceLevels: (snapshot) => { snapshots.push(snapshot) }, onError: (error) => { errors.push(error) } } } }
const T0 = 1_700_000_000_000
const level = (price: number, side: 'long' | 'short' = 'long', quantity = 1): PriceLevel => ({ timestamp: T0, venue: 'fake', symbol: 'BTC', profile: 'liquidation', side, price, quantity })
const snapshot = (profile: PriceLevelProfile, price: number): PriceLevelsSnapshot => ({ timestamp: T0, venue: 'fake', symbol: 'BTC', profile, levels: [{ ...level(price), profile }] })
const LIQ: PriceLevelsStreamRequest = { connectorId: 'fake-a', dataType: 'priceLevels', instrument: 'BTC', profile: 'liquidation' }
{
  const c = new FakeConnector('fake-a'), e = createPriceLevelsEngine([c]), a = consumer(), b = consumer(), sa = e.subscribePriceLevels(LIQ, a.listener), sb = e.subscribePriceLevels(LIQ, b.listener)
  check(c.subscriptions.length === 1 && c.subscriptions[0].profile === 'liquidation', 'two consumers share one upstream profile subscription')
  const s0 = snapshot('liquidation', 42_000); c.emit(0, s0); check(a.snapshots[0] === s0 && b.snapshots[0] === s0, 'both consumers receive the same shared snapshot')
  const late = consumer(), sl = e.subscribePriceLevels(LIQ, late.listener); check(c.subscriptions.length === 1 && late.snapshots.length === 1 && late.snapshots[0] === s0, 'late consumer reuses the stream and replays the latest snapshot')
  c.emit(0, snapshot('liquidation', 42_100)); equal(`${a.snapshots.length}/${b.snapshots.length}/${late.snapshots.length}`, '2/2/2', 'all consumers receive the next shared snapshot')
  sa.unsubscribe(); sa.unsubscribe(); equal(c.subscriptions[0].unsubscribes, 0, 'releasing one consumer keeps the shared upstream active')
  c.emit(0, snapshot('liquidation', 42_200)); equal(`${a.snapshots.length}/${b.snapshots.length}/${late.snapshots.length}`, '2/3/3', 'released consumer receives no further updates')
  sb.unsubscribe(); sl.unsubscribe(); sl.unsubscribe(); equal(c.subscriptions[0].unsubscribes, 1, 'releasing the last consumer stops upstream exactly once')
  c.emit(0, snapshot('liquidation', 42_300)); equal(`${a.snapshots.length}/${b.snapshots.length}/${late.snapshots.length}`, '2/3/3', 'stale upstream emissions after release are ignored')
  const r = consumer(), sr = e.subscribePriceLevels(LIQ, r.listener); c.emit(0, snapshot('liquidation', 42_400)); equal(`${r.snapshots.length}/${c.subscriptions.length}`, '0/2', 'a released stream never leaks its latest snapshot or emissions into a replacement stream')
  c.emit(1, snapshot('liquidation', 42_500)); equal(r.snapshots.length, 1, 'replacement stream delivers its own snapshots'); sr.unsubscribe(); equal(c.subscriptions[1].unsubscribes, 1, 'replacement stream releases its upstream once')
}
{
  const a = new FakeConnector('source-a', ['BTC', 'ETH']), b = new FakeConnector('source-b'), e = createPriceLevelsEngine([a, b])
  const subs = [e.subscribePriceLevels({ ...LIQ, connectorId: 'source-a' }, consumer().listener), e.subscribePriceLevels({ ...LIQ, connectorId: 'source-a', instrument: 'ETH' }, consumer().listener), e.subscribePriceLevels({ ...LIQ, connectorId: 'source-a', profile: 'stop-loss' }, consumer().listener), e.subscribePriceLevels({ ...LIQ, connectorId: 'source-b' }, consumer().listener), e.subscribePriceLevels({ ...LIQ, connectorId: 'source-a', settings: { b: 2, a: 'x' } }, consumer().listener), e.subscribePriceLevels({ ...LIQ, connectorId: 'source-a', settings: { a: 'x', b: 2 } }, consumer().listener)]
  equal(`${a.subscriptions.length}/${b.subscriptions.length}`, '4/1', 'distinct connector/instrument/profile/settings streams; settings key order shares')
  equal(a.subscriptions.map((s) => s.profile).join(','), 'liquidation,liquidation,stop-loss,liquidation', 'profile is part of the shared stream identity')
  for (const sub of subs) sub.unsubscribe()
}
{
  const c = new FakeConnector('fake-a'), e = createPriceLevelsEngine([c]), listenerError = new Error('price levels listener failed'), failingSnaps: PriceLevelsSnapshot[] = [], failingErrors: unknown[] = [], healthy = consumer()
  const failing: Consumer = { snapshots: failingSnaps, errors: failingErrors, listener: { onPriceLevels(snap) { failingSnaps.push(snap); throw listenerError }, onError(error) { failingErrors.push(error); throw new Error('error handler failed') } } }
  const hs = e.subscribePriceLevels(LIQ, healthy.listener), fs = e.subscribePriceLevels(LIQ, failing.listener); c.emit(0, snapshot('liquidation', 41_000))
  equal(`${healthy.snapshots.length}/${failingSnaps.length}/${failingErrors[0] === listenerError}`, '1/1/true', 'throwing consumer is isolated and reported to that consumer')
  const upstream = new Error('upstream price levels failed'); c.emitError(0, upstream); equal(`${healthy.errors[0] === upstream}/${failingErrors[1] === upstream}`, 'true/true', 'upstream errors reach every consumer while throwing handlers stay isolated')
  hs.unsubscribe(); fs.unsubscribe()
  const unknown = consumer(); createPriceLevelsEngine([]).subscribePriceLevels(LIQ, unknown.listener); equal(messageOf(unknown.errors[0]), 'Unknown connector "fake-a".', 'unknown connector is reported without starting upstream')
  const none = consumer(); createPriceLevelsEngine([new FakeConnector('fake-a', ['BTC'], [])]).subscribePriceLevels(LIQ, none.listener); equal(messageOf(none.errors[0]), 'Connector "fake-a" does not supply priceLevels for BTC.', 'connector without Price Levels capability is rejected')
  const wrong = consumer(); createPriceLevelsEngine([new FakeConnector('fake-a', ['BTC'], ['stop-loss'])]).subscribePriceLevels(LIQ, wrong.listener); equal(messageOf(wrong.errors[0]), 'Connector "fake-a" does not supply priceLevels for BTC.', 'connector without the requested profile is rejected')
  let duplicate = ''; try { createPriceLevelsEngine([new FakeConnector('dup'), new FakeConnector('dup')]) } catch (error) { duplicate = messageOf(error) }; equal(duplicate, 'Duplicate connector ID "dup" for Price Levels engine.', 'duplicate connector IDs are rejected')
  c.failNext = true; const failed = consumer(), before = c.subscriptions.length, failedSub = e.subscribePriceLevels(LIQ, failed.listener)
  equal(messageOf(failed.errors[0]), 'subscribe failed', 'failed upstream start notifies the attached consumer'); failedSub.unsubscribe()
  const retry = consumer(), retrySub = e.subscribePriceLevels(LIQ, retry.listener); equal(c.subscriptions.length, before + 1, 'failed stream leaves no dead stream; next request starts a fresh upstream')
  c.emit(before, snapshot('liquidation', 40_500)); equal(retry.snapshots.length, 1, 'replacement stream delivers snapshots'); retrySub.unsubscribe(); equal(c.subscriptions[before].unsubscribes, 1, 'replacement stream releases its upstream once')
}
console.log(`PASS: price levels engine checks (${checks} assertions)`)
