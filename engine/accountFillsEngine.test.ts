/** Deterministic Shared Account Fills engine checks with an in-memory fake connector; run with `node engine/accountFillsEngine.test.ts`. */
import type { AccountFill, AccountFillsCapability, AccountFillsConnector, AccountFillsListener, AccountFillsSubscription, DataCapability, ModuleIdentity, TradesListener, TradesSubscription } from '../contracts/index.ts'
import { AccountFillsHistoryUnavailableError } from '../contracts/accountFills.ts'
import { createAccountFillsEngine, type AccountFillsStreamRequest } from './accountFillsEngine.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
const ADDRESS = '0x000000000000000000000000000000000000dEaD', ADDRESS_B = '0x1111111111111111111111111111111111111111', T0 = 1_700_000_000_000
class FakeConnector implements AccountFillsConnector {
  readonly identity: ModuleIdentity; readonly availableData: readonly DataCapability[] = []; readonly accountFillsAvailableData: readonly AccountFillsCapability[]
  readonly subscriptions: Array<{ instrument: string; address: string; listener: AccountFillsListener; unsubscribes: number }> = []; failNext = false
  readonly historyCalls: Array<{ instrument: string; address: string; startTime: number; endTime: number }> = []; historyImpl?: (instrument: string, address: string, range: { startTime: number; endTime: number }) => Promise<readonly AccountFill[]>
  fetchAccountFillsHistory(instrument: string, address: string, range: { startTime: number; endTime: number }): Promise<readonly AccountFill[]> { this.historyCalls.push({ instrument, address, ...range }); return this.historyImpl ? this.historyImpl(instrument, address, range) : Promise.reject(new Error('history not stubbed')) }
  constructor(id: string, instruments: readonly string[] = ['BTC']) { this.identity = { id, displayName: id, version: '1.0.0', author: 'test' }; this.accountFillsAvailableData = [{ dataType: 'accountFills', instruments }] }
  subscribeTrades(_instrument: string, _listener: TradesListener): TradesSubscription { return { unsubscribe() {} } }
  subscribeAccountFills(instrument: string, address: string, listener: AccountFillsListener): AccountFillsSubscription { if (this.failNext) { this.failNext = false; throw new Error('subscribe failed') }; const record = { instrument, address, listener, unsubscribes: 0 }; this.subscriptions.push(record); return { unsubscribe: () => { record.unsubscribes += 1 } } }
  emit(index: number, fill: AccountFill): void { this.subscriptions[index].listener.onAccountFill(fill) }
  emitError(index: number, error: unknown): void { this.subscriptions[index].listener.onError?.(error) }
}
interface Consumer { fills: AccountFill[]; errors: unknown[]; listener: AccountFillsListener }
function makeConsumer(): Consumer { const fills: AccountFill[] = [], errors: unknown[] = []; return { fills, errors, listener: { onAccountFill: (fill) => { fills.push(fill) }, onError: (error) => { errors.push(error) } } } }
const fill = (timestamp: number, venue = 'hyperliquid', over: Partial<AccountFill> = {}): AccountFill => ({ timestamp, venue, address: ADDRESS, symbol: 'BTC', price: 42_000, quantity: 0.25, side: 'buy', tradeId: `t-${timestamp}`, ...over })
const BTC: AccountFillsStreamRequest = { connectorId: 'fake-a', dataType: 'accountFills', instrument: 'BTC', address: ADDRESS }
{
  const connector = new FakeConnector('fake-a'), engine = createAccountFillsEngine([connector]), first = makeConsumer(), second = makeConsumer()
  const firstSub = engine.subscribeAccountFills(BTC, first.listener), secondSub = engine.subscribeAccountFills({ ...BTC, address: ` ${ADDRESS} ` }, second.listener)
  equal(`${connector.subscriptions.length}/${connector.subscriptions[0].instrument}/${connector.subscriptions[0].address}`, `1/BTC/${ADDRESS}`, 'two consumers share one upstream subscription keyed by trimmed tracked address')
  const firstFill = fill(T0); connector.emit(0, firstFill); check(first.fills[0] === firstFill && second.fills[0] === firstFill, 'both consumers receive the same shared fill')
  const late = makeConsumer(), lateSub = engine.subscribeAccountFills(BTC, late.listener); equal(`${connector.subscriptions.length}/${late.fills.length}`, '1/0', 'late consumer reuses the stream and receives no replayed completed fills')
  connector.emit(0, fill(T0 + 100, 'hyperliquid', { side: 'sell' })); equal(`${first.fills.length}/${second.fills.length}/${late.fills.length}`, '2/2/1', 'all consumers receive the next shared fill')
  firstSub.unsubscribe(); firstSub.unsubscribe(); equal(connector.subscriptions[0].unsubscribes, 0, 'releasing one consumer keeps the shared upstream active')
  connector.emit(0, fill(T0 + 200)); equal(`${first.fills.length}/${second.fills.length}/${late.fills.length}`, '2/3/2', 'released consumer receives no further fills')
  secondSub.unsubscribe(); lateSub.unsubscribe(); lateSub.unsubscribe(); equal(connector.subscriptions[0].unsubscribes, 1, 'releasing the last consumer stops upstream exactly once')
  connector.emit(0, fill(T0 + 300)); equal(`${first.fills.length}/${second.fills.length}/${late.fills.length}`, '2/3/2', 'stale upstream emissions after release are ignored')
  const replacement = makeConsumer(), replacementSub = engine.subscribeAccountFills(BTC, replacement.listener); connector.emit(0, fill(T0 + 400))
  equal(`${replacement.fills.length}/${connector.subscriptions.length}`, '0/2', 'released stream emissions never leak into a replacement stream'); connector.emit(1, fill(T0 + 500)); equal(replacement.fills.length, 1, 'replacement stream delivers its own fills'); replacementSub.unsubscribe(); equal(connector.subscriptions[1].unsubscribes, 1, 'replacement stream releases its upstream once')
}
{
  const sourceA = new FakeConnector('source-a', ['BTC', 'ETH']), sourceB = new FakeConnector('source-b'), engine = createAccountFillsEngine([sourceA, sourceB])
  const subscriptions = [
    engine.subscribeAccountFills({ ...BTC, connectorId: 'source-a' }, makeConsumer().listener), engine.subscribeAccountFills({ ...BTC, connectorId: 'source-a', instrument: 'ETH' }, makeConsumer().listener),
    engine.subscribeAccountFills({ ...BTC, connectorId: 'source-a', address: ADDRESS_B }, makeConsumer().listener), engine.subscribeAccountFills({ ...BTC, connectorId: 'source-b' }, makeConsumer().listener),
    engine.subscribeAccountFills({ ...BTC, connectorId: 'source-a', settings: { b: 2, a: 'x' } }, makeConsumer().listener), engine.subscribeAccountFills({ ...BTC, connectorId: 'source-a', settings: { a: 'x', b: 2 } }, makeConsumer().listener),
  ]
  equal(`${sourceA.subscriptions.length}/${sourceB.subscriptions.length}`, '4/1', 'distinct connector/instrument/address/settings streams; settings key order shares'); for (const subscription of subscriptions) subscription.unsubscribe()
}
{
  const connector = new FakeConnector('fake-a'), engine = createAccountFillsEngine([connector]), listenerError = new Error('fill listener failed'), failingFills: AccountFill[] = [], failingErrors: unknown[] = [], healthy = makeConsumer()
  const failing: Consumer = { fills: failingFills, errors: failingErrors, listener: { onAccountFill(fill) { failingFills.push(fill); throw listenerError }, onError(error) { failingErrors.push(error); throw new Error('error handler failed') } } }
  const healthySub = engine.subscribeAccountFills(BTC, healthy.listener), failingSub = engine.subscribeAccountFills(BTC, failing.listener); connector.emit(0, fill(T0))
  equal(`${healthy.fills.length}/${failingFills.length}/${failingErrors[0] === listenerError}`, '1/1/true', 'throwing consumer is isolated and reported to that consumer')
  const upstreamError = new Error('upstream fills failed'); connector.emitError(0, upstreamError); equal(`${healthy.errors[0] === upstreamError}/${failingErrors[1] === upstreamError}`, 'true/true', 'upstream errors reach every consumer while throwing handlers stay isolated'); healthySub.unsubscribe(); failingSub.unsubscribe()
  const unknown = makeConsumer(); createAccountFillsEngine([]).subscribeAccountFills(BTC, unknown.listener); equal(messageOf(unknown.errors[0]), 'Unknown connector "fake-a".', 'unknown connector is reported without starting upstream')
  const none = makeConsumer(); createAccountFillsEngine([new FakeConnector('fake-a', [])]).subscribeAccountFills(BTC, none.listener); equal(messageOf(none.errors[0]), 'Connector "fake-a" does not supply accountFills for BTC.', 'connector without Account Fills capability is rejected')
  const invalid = makeConsumer(); createAccountFillsEngine([new FakeConnector('fake-a')]).subscribeAccountFills({ ...BTC, address: `0x${'1'.repeat(64)}` }, invalid.listener); equal(messageOf(invalid.errors[0]), 'Account Fills require a read-only public wallet address.', 'non-public or malformed addresses are rejected before upstream start')
  let duplicate = ''; try { createAccountFillsEngine([new FakeConnector('dup'), new FakeConnector('dup')]) } catch (error) { duplicate = messageOf(error) }; equal(duplicate, 'Duplicate connector ID "dup" for Account Fills engine.', 'duplicate connector IDs are rejected')
  connector.failNext = true; const failed = makeConsumer(), before = connector.subscriptions.length, failedSub = engine.subscribeAccountFills(BTC, failed.listener); equal(messageOf(failed.errors[0]), 'subscribe failed', 'failed upstream start notifies the attached consumer'); failedSub.unsubscribe()
  const retry = makeConsumer(), retrySub = engine.subscribeAccountFills(BTC, retry.listener); equal(connector.subscriptions.length, before + 1, 'failed stream leaves no dead stream; next request starts a fresh upstream'); connector.emit(before, fill(T0, 'hyperliquid', { side: 'sell' })); equal(retry.fills.length, 1, 'replacement stream delivers account fills'); retrySub.unsubscribe(); equal(connector.subscriptions[before].unsubscribes, 1, 'replacement stream releases its upstream once')
}
{
  const connector = new FakeConnector('fake-a'), engine = createAccountFillsEngine([connector]), history: AccountFill[] = [fill(T0 + 10)], request = { connectorId: 'fake-a', instrument: 'BTC', address: ` ${ADDRESS} `, startTime: T0, endTime: T0 + 1000 }
  const reject = async (target: ReturnType<typeof createAccountFillsEngine>, body: unknown): Promise<unknown> => { try { await target.fetchAccountFillsHistory(body as never); return 'resolved' } catch (error) { return error } }
  connector.historyImpl = async () => history
  const result = await engine.fetchAccountFillsHistory(request)
  check(result === history, 'historical retrieval returns connector fills unchanged')
  equal(JSON.stringify(connector.historyCalls), JSON.stringify([{ instrument: 'BTC', address: ADDRESS, startTime: T0, endTime: T0 + 1000 }]), 'history trims the public address and passes the validated finite range')
  equal(messageOf(await reject(engine, { ...request, connectorId: 'missing' })), 'Unknown connector "missing".', 'history rejects unknown connectors before any network call')
  const noCapability = createAccountFillsEngine([new FakeConnector('fake-b', [])])
  equal(messageOf(await reject(noCapability, { ...request, connectorId: 'fake-b' })), 'Connector "fake-b" does not supply accountFills history for BTC.', 'history rejects connectors without Account Fills capability')
  const liveOnly = new FakeConnector('fake-a'); Object.defineProperty(liveOnly, 'fetchAccountFillsHistory', { value: undefined })
  const unsupported = await reject(createAccountFillsEngine([liveOnly]), request)
  check(unsupported instanceof AccountFillsHistoryUnavailableError && messageOf(unsupported) === 'Connector "fake-a" does not supply accountFills history for BTC.', 'history reports live-only connectors as unavailable rather than failing the stream')
  equal(messageOf(await reject(engine, { ...request, address: `0x${'1'.repeat(64)}` })), 'Account Fills history requires a read-only public wallet address.', 'history validates the read-only public wallet address before upstream access')
  equal(messageOf(await reject(engine, { ...request, endTime: request.startTime })), 'Account Fills history requires a finite time range.', 'history rejects reversed ranges before upstream access')
  equal(messageOf(await reject(engine, { ...request, endTime: Infinity })), 'Account Fills history requires a finite time range.', 'history rejects non-finite ranges before upstream access')
  connector.historyImpl = () => Promise.reject(new Error('history down'))
  equal(messageOf(await reject(engine, request)), 'history down', 'connector history failures propagate unchanged')
  connector.historyImpl = async () => null as never
  equal(messageOf(await reject(engine, request)), 'Connector "fake-a" returned invalid Account Fills history.', 'non-array connector history responses are rejected')
  equal(connector.historyCalls.length, 3, 'rejected validation requests never reach the connector')
}
console.log(`PASS: account fills engine checks (${checks} assertions)`)
