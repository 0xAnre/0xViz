// Deterministic Hyperliquid and Lighter Account Fills connector checks with mocked CCXT clients; no network or CCXT import.
import type { AccountFill, AccountFillsCapability, AccountFillsConnector, ModuleIdentity } from '../../contracts/index.ts'
import { HYPERLIQUID_ACCOUNT_FILLS_DATA, HYPERLIQUID_IDENTITY, createHyperliquidConnector, normaliseHyperliquidAccountFill, type HyperliquidAccountFillsExchange } from './connector.ts'
import { LIGHTER_ACCOUNT_FILLS_DATA, LIGHTER_IDENTITY, createLighterConnector, normaliseLighterAccountFill, type LighterAccountFillsExchange } from '../lighter/connector.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>((res) => { resolve = res }); return { promise, resolve } }
const ADDRESS = '0x000000000000000000000000000000000000dEaD', T0 = 1_700_000_023_000
const rawTrade = { symbol: 'BTC/USDC:USDC', side: 'buy', price: '42000.5', amount: '0.25', timestamp: T0, id: 42, takerOrMaker: 'taker' }, rawTradeNext = { ...rawTrade, side: 'sell', price: '42100', timestamp: T0 + 100, id: '43', takerOrMaker: 'maker' }
type Step = { type: 'batch'; raws: readonly unknown[] } | { type: 'error'; error: unknown } | { type: 'pending' }
interface FakeExchange extends HyperliquidAccountFillsExchange, LighterAccountFillsExchange {}
function fakeExchange(steps: readonly Step[] = []) {
  const pending: Array<(raws: readonly unknown[]) => void> = []; let watchCalls = 0, unwatchCalls = 0, closeCalls = 0
  const client: FakeExchange = { watchMyTrades() { const step = steps[watchCalls++]; if (step?.type === 'batch') return Promise.resolve(step.raws); if (step?.type === 'error') return Promise.reject(step.error); return new Promise<readonly unknown[]>((resolve) => { pending.push(resolve) }) }, unWatchMyTrades() { unwatchCalls += 1; return Promise.resolve() }, close() { closeCalls += 1; for (const resolve of pending.splice(0)) resolve([]); return Promise.resolve() } }
  return { client, get unwatchCalls() { return unwatchCalls }, get closeCalls() { return closeCalls } }
}
interface ConnectorOptions { createExchange?: (address: string) => Promise<FakeExchange>; reconnectDelayMs?: (attempt: number) => number }
interface VenueConfig { readonly name: string; readonly identity: ModuleIdentity; readonly data: readonly AccountFillsCapability[]; readonly normalise: (raw: unknown, address: string) => AccountFill | null; readonly create: (options: ConnectorOptions) => AccountFillsConnector }
const VENUES: readonly VenueConfig[] = [
  { name: 'hyperliquid', identity: HYPERLIQUID_IDENTITY, data: HYPERLIQUID_ACCOUNT_FILLS_DATA, normalise: normaliseHyperliquidAccountFill, create: createHyperliquidConnector },
  { name: 'lighter', identity: LIGHTER_IDENTITY, data: LIGHTER_ACCOUNT_FILLS_DATA, normalise: normaliseLighterAccountFill, create: createLighterConnector },
]
const expected = (venue: string, over: Partial<AccountFill> = {}): AccountFill => ({ timestamp: T0, venue, address: ADDRESS, symbol: 'BTC', price: 42_000.5, quantity: 0.25, side: 'buy', tradeId: '42', ...over })
async function metadataAndNormalisationCheck(): Promise<void> {
  for (const venue of VENUES) {
    const simple = venue.create({}), name = venue.name === 'hyperliquid' ? 'Hyperliquid' : 'Lighter', malformed: unknown[] = [null, 'x', {}, { ...rawTrade, symbol: 'ETH/USDC:USDC' }, { ...rawTrade, price: 0 }, { ...rawTrade, side: 'sell?' }, { ...rawTrade, timestamp: 1.5 }, { ...rawTrade, amount: '' }, { ...rawTrade, id: '' }]
    equal(`${simple.identity.id}/${simple.identity.displayName}/${simple.identity.version}/${simple.identity.author}`, `${venue.name}/${name}/0.1.0/0xViz`, `${venue.name} identity matches metadata`)
    check(simple.identity === venue.identity && simple.accountFillsAvailableData === venue.data && simple.availableData.length === 0, `${venue.name} exposes stable identity and declared Account Fills capability`); same(simple.accountFillsAvailableData, [{ dataType: 'accountFills', instruments: ['BTC'] }], `${venue.name} declares BTC Account Fills`)
    let rejected = 0, addressError = ''
    try { simple.subscribeTrades('BTC', { onTrade() {} }) } catch { rejected += 1 }; try { simple.subscribeAccountFills('ETH', ADDRESS, { onAccountFill() {} }) } catch { rejected += 1 }; try { simple.subscribeAccountFills('BTC', `0x${'1'.repeat(64)}`, { onAccountFill() {} }) } catch (error) { rejected += 1; addressError = messageOf(error) }
    equal(rejected, 3, `${venue.name} rejects unsupported trades/instrument and non-public wallet secrets synchronously`); check(addressError.includes('read-only public addresses only'), `${venue.name} invalid address error states the read-only public-address rule`)
    same(venue.normalise(rawTrade, ADDRESS), expected(venue.name), `${venue.name} CCXT trade maps to Account Fills with public address`); same(venue.normalise(rawTradeNext, ADDRESS), expected(venue.name, { timestamp: T0 + 100, price: 42_100, side: 'sell', tradeId: '43' }), `${venue.name} numeric strings and string ids normalise`)
    same(venue.normalise({ ...rawTrade, takerOrMaker: 'maker' }, ADDRESS), expected(venue.name), `${venue.name} maker buy preserves the tracked account buy side`); same(venue.normalise({ ...rawTradeNext, takerOrMaker: 'taker' }, ADDRESS), expected(venue.name, { timestamp: T0 + 100, price: 42_100, side: 'sell', tradeId: '43' }), `${venue.name} taker sell preserves the tracked account sell side`)
    for (const bad of malformed) equal(venue.normalise(bad, ADDRESS), null, `${venue.name} drops malformed or undeclared fills`)
  }
}
async function streamCheck(): Promise<void> {
  for (const venue of VENUES) {
    const fake = fakeExchange([{ type: 'batch', raws: [null, 'bad', rawTrade, rawTradeNext] }, { type: 'pending' }]), seen: string[] = [], delivered: AccountFill[] = [], gotBoth = deferred<void>()
    const connector = venue.create({ createExchange: (address) => { seen.push(address); return Promise.resolve(fake.client) }, reconnectDelayMs: () => 0 })
    const subscription = connector.subscribeAccountFills('BTC', ` ${ADDRESS} `, { onAccountFill(fill) { delivered.push(fill); if (delivered.length === 2) gotBoth.resolve() } })
    await gotBoth.promise
    equal(seen[0], ADDRESS, `${venue.name} forwards the trimmed tracked public address to the lazy CCXT client`); same(delivered, [expected(venue.name), expected(venue.name, { timestamp: T0 + 100, price: 42_100, side: 'sell', tradeId: '43' })], `${venue.name} validates, normalises and delivers taker buy and maker sell fills in arrival order`)
    subscription.unsubscribe(); subscription.unsubscribe(); await tick()
    equal(`${fake.unwatchCalls}/${fake.closeCalls}`, '1/1', `${venue.name} idempotent unsubscribe sends one unWatchMyTrades and closes the client`); equal(delivered.length, 2, `${venue.name} ignores late fills after unsubscribe`)
  }
}
async function reconnectAndListenerCheck(): Promise<void> {
  for (const venue of VENUES) {
    const boom = new Error(`${venue.name} socket failed`), failed = fakeExchange([{ type: 'error', error: boom }]), recovered = fakeExchange([{ type: 'batch', raws: [rawTrade] }, { type: 'pending' }]), errors: unknown[] = [], received: AccountFill[] = [], gotFill = deferred<void>(), seen: string[] = []; let factoryCalls = 0
    const subscription = venue.create({ createExchange: (address) => { seen.push(address); factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? failed.client : recovered.client) }, reconnectDelayMs: () => 0 })
      .subscribeAccountFills('BTC', ADDRESS, { onAccountFill(fill) { received.push(fill); gotFill.resolve() }, onError(error) { errors.push(error); throw new Error('onError failure must not break reconnect') } })
    await gotFill.promise
    equal(`${seen.length}/${seen.every((value) => value === ADDRESS)}/${failed.closeCalls}`, '2/true/1', `${venue.name} error closes the failed client and recreates the exchange for the same tracked address`); same(errors, [boom], `${venue.name} transport error reported once through isolated onError`); same(received, [expected(venue.name)], `${venue.name} fills resume after reconnect`)
    subscription.unsubscribe(); await tick(); equal(`${recovered.unwatchCalls}/${recovered.closeCalls}`, '1/1', `${venue.name} unsubscribe releases the reconnected stream once`)
  }
  const failing = fakeExchange([{ type: 'batch', raws: [rawTrade] }, { type: 'pending' }]), listenerError = new Error('fill listener failed'), errors: unknown[] = [], gotError = deferred<void>()
  const subscription = createHyperliquidConnector({ createExchange: () => Promise.resolve(failing.client), reconnectDelayMs: () => 0 }).subscribeAccountFills('BTC', ADDRESS, { onAccountFill() { throw listenerError }, onError(error) { errors.push(error); gotError.resolve() } })
  await gotError.promise; equal(errors[0], listenerError, 'throwing fill listener is isolated and reported to its own onError'); subscription.unsubscribe(); await tick()
}
await metadataAndNormalisationCheck(); await streamCheck(); await reconnectAndListenerCheck()
console.log(`PASS: account fills connector checks (${checks} assertions)`)
