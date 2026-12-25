// Deterministic Polymarket metadata and Order Book connector checks with a mocked CCXT prediction exchange; no network or CCXT import.
import type { OrderBook, PolymarketMarket } from '../../contracts/index.ts'
import { createOrderBookEngine } from '../../engine/index.ts'
import type { PolymarketExchange } from './connector.ts'
import {
  POLYMARKET_AVAILABLE_DATA, POLYMARKET_CAPABILITY_DECISIONS, POLYMARKET_CCXT_MODULE, POLYMARKET_IDENTITY,
  createPolymarketConnector, normaliseCcxtOrderBook, normaliseCcxtPolymarketMarkets,
} from './connector.ts'
let checks = 0; function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message), messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error), tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>((res) => { resolve = res }); return { promise, resolve } }

const T0 = 1_700_000_000_000, END_TIME = 1_761_868_800_000
const YES_SYMBOL = 'WILL_TRUMP_VISIT_CHINA_BY_OCTOBER_31:YES', NO_SYMBOL = 'WILL_TRUMP_VISIT_CHINA_BY_OCTOBER_31:NO', CLOSED_SYMBOL = 'CLOSED_MARKET:YES'
const YES_TOKEN = '45601394554497090173642354630373884477724604907691447337031201817815960365378', NO_TOKEN = '102652665954921241745169157447280060113772926009745753029489061659654862632571'
const CONDITION = '0x3d69cc559693ee46ba58da16e43c4e75b8da67b99c2e9a9d2f72bb0222d0f137', CLOSED_CONDITION = '0x2dd49c70f01a5e7c687a9820d606ff0d85fb50199735928d52d98b3a57586969'
const SLUG = 'will-trump-visit-china-by-october-31', QUESTION = 'Will Trump visit China by October 31?', CLOSED_SLUG = 'closed-market', CLOSED_QUESTION = 'Will the example market resolve?'
const activeMarketRow = { id: CONDITION, active: true, resolved: false, expiry: END_TIME, market: 'WILL_TRUMP_VISIT_CHINA_BY_OCTOBER_31', outcomes: [{ outcome: YES_SYMBOL, outcomeId: YES_TOKEN, label: 'Yes' }, { outcome: NO_SYMBOL, outcomeId: NO_TOKEN, label: 'No' }], info: { slug: SLUG, question: QUESTION } }
const resolvedMarketRow = { id: CLOSED_CONDITION, active: false, resolved: true, market: 'CLOSED_MARKET', outcomes: [{ outcome: CLOSED_SYMBOL, outcomeId: '1', label: 'Yes' }], info: { slug: CLOSED_SLUG, question: CLOSED_QUESTION } }
const metadataFixture = { [activeMarketRow.market]: activeMarketRow, [resolvedMarketRow.market]: resolvedMarketRow }
const expectedMarkets: PolymarketMarket[] = [
  { conditionId: CONDITION, slug: SLUG, question: QUESTION, outcomes: [{ symbol: YES_SYMBOL, tokenId: YES_TOKEN, label: 'Yes' }, { symbol: NO_SYMBOL, tokenId: NO_TOKEN, label: 'No' }], active: true, resolved: false, endTime: END_TIME },
  { conditionId: CLOSED_CONDITION, slug: CLOSED_SLUG, question: CLOSED_QUESTION, outcomes: [{ symbol: CLOSED_SYMBOL, tokenId: '1', label: 'Yes' }], active: false, resolved: true },
]
const expectedSymbols = [YES_SYMBOL, NO_SYMBOL, CLOSED_SYMBOL]
const rawBook = { outcome: YES_SYMBOL, outcomeId: YES_TOKEN, market: 'WILL_TRUMP_VISIT_CHINA_BY_OCTOBER_31', timestamp: T0, bids: [[0.4, 10], ['0.55', '5']], asks: [[0.7, 1], [0.6, '2']] }
const expectedBook: OrderBook = { timestamp: T0, venue: 'polymarket', symbol: YES_SYMBOL, bids: [{ price: 0.55, quantity: 5 }, { price: 0.4, quantity: 10 }], asks: [{ price: 0.6, quantity: 2 }, { price: 0.7, quantity: 1 }] }
const rawBookNext = { ...rawBook, timestamp: T0 + 100, bids: [[0.5, '1']], asks: [] }, expectedBookNext: OrderBook = { ...expectedBook, timestamp: T0 + 100, bids: [{ price: 0.5, quantity: 1 }], asks: [] }

function fakeMetadataExchange(markets: unknown = metadataFixture, failure?: unknown) {
  const loadCalls: unknown[][] = []; let closeCalls = 0
  const client: PolymarketExchange = {
    loadMarkets(reload?: boolean, params?: Record<string, unknown>) { loadCalls.push([reload, params]); return failure === undefined ? Promise.resolve(markets) : Promise.reject(failure) },
    close() { closeCalls += 1; return Promise.resolve() },
  }
  return { client, loadCalls, get closeCalls() { return closeCalls } }
}
type Step = { type: 'book'; raw: unknown } | { type: 'error'; error: unknown } | { type: 'pending' }
function fakeStreamExchange(steps: readonly Step[] = []) {
  const loadCalls: unknown[][] = [], requested: string[] = [], pending: Array<(raw: unknown) => void> = []; let watchCalls = 0, closeCalls = 0
  const client: PolymarketExchange = {
    loadMarkets(reload?: boolean, params?: Record<string, unknown>) { loadCalls.push([reload, params]); return Promise.resolve(metadataFixture) },
    watchOrderBook(outcome: string) {
      requested.push(outcome); const step = steps[watchCalls++]
      if (step?.type === 'book') return Promise.resolve(step.raw)
      if (step?.type === 'error') return Promise.reject(step.error)
      return new Promise<unknown>((resolve) => { pending.push(resolve) })
    },
    close() { closeCalls += 1; for (const resolve of pending.splice(0)) resolve(rawBook); return Promise.resolve() },
  }
  return { client, loadCalls, requested, pending, get closeCalls() { return closeCalls } }
}

{
  let created = false
  const connector = createPolymarketConnector({ createExchange: () => { created = true; return Promise.reject(new Error('unexpected')) } })
  equal(`${connector.identity.id}/${connector.identity.displayName}/${connector.identity.version}/${connector.identity.author}`, 'polymarket/Polymarket/0.1.0/0xViz', 'identity matches the registry record')
  check(connector.identity === POLYMARKET_IDENTITY && connector.availableData === POLYMARKET_AVAILABLE_DATA && connector.availableData.length === 0, 'stable identity and empty base DataType capabilities: trades and candles are out of scope')
  same(connector.orderBookAvailableData, [{ dataType: 'orderBook', instruments: [] }], 'Order Book capability is declared before metadata loads')
  same(connector.extendedAvailableData, [{ dataType: 'markets', instruments: [] }, { dataType: 'orderBook', instruments: [] }], 'extended capabilities declare markets metadata and Order Book')
  same(connector.markets, [], 'no market metadata is cached before loading')
  equal(POLYMARKET_CCXT_MODULE, 'ccxt/prediction/polymarket.js', 'CCXT First uses the prediction-market module, not the perps module')
  check(POLYMARKET_CAPABILITY_DECISIONS.markets.mode === 'ccxt' && POLYMARKET_CAPABILITY_DECISIONS.orderBook.mode === 'ccxt' && POLYMARKET_CAPABILITY_DECISIONS.markets.module === POLYMARKET_CCXT_MODULE && POLYMARKET_CAPABILITY_DECISIONS.orderBook.module === POLYMARKET_CCXT_MODULE, 'both capabilities are CCXT-supported with no native fallback')
  let rejected = 0; try { connector.subscribeTrades(YES_SYMBOL, { onTrade() {} }) } catch { rejected += 1 }; try { connector.subscribeOrderBook(CLOSED_SYMBOL, { onOrderBook() {} }) } catch { rejected += 1 }
  equal(rejected, 2, 'trades and undeclared Order Book instruments are rejected synchronously')
  equal(created, false, 'constructing and rejecting requests does not start CCXT')
}
{
  const fake = fakeMetadataExchange(); let factoryCalls = 0
  const connector = createPolymarketConnector({ createExchange: () => { factoryCalls += 1; return Promise.resolve(fake.client) } })
  const [first, second] = await Promise.all([connector.fetchMarkets(), connector.fetchMarkets()])
  equal(factoryCalls, 1, 'concurrent metadata loads share one lazy CCXT exchange client')
  same(fake.loadCalls, [[false, { status: 'all' }]], 'loadMarkets requests all market states once')
  same(first, expectedMarkets, 'CCXT prediction markets normalise to the #65 contract with source outcome order and optional endTime')
  check(first === second && connector.markets === first, 'loaded metadata is cached and shared by concurrent callers')
  same(connector.orderBookAvailableData, [{ dataType: 'orderBook', instruments: expectedSymbols }], 'Order Book instruments derive from loaded outcome metadata')
  same(connector.extendedAvailableData, [{ dataType: 'markets', instruments: expectedSymbols }, { dataType: 'orderBook', instruments: expectedSymbols }], 'extended capabilities expose loaded instruments')
  equal(fake.closeCalls, 1, 'metadata exchange client closes after loading')
  equal(await connector.fetchMarkets(), first, 'cached metadata is reused without creating another CCXT client')
  equal(factoryCalls, 1, 'cached fetchMarkets never calls createExchange again')
  await connector.fetchMarkets({ reload: true, status: 'active', limit: 5 })
  equal(factoryCalls, 2, 'reload creates a fresh lazy CCXT client')
  same(fake.loadCalls[1], [true, { status: 'active', limit: 5 }], 'reload forwards status and limit to fetchMarkets')
  equal(fake.closeCalls, 2, 'reloaded metadata client closes once')
}
{
  const failure = new Error('gamma unavailable'), failed = fakeMetadataExchange(undefined, failure), recovered = fakeMetadataExchange(); let factoryCalls = 0
  const connector = createPolymarketConnector({ createExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? failed.client : recovered.client) } })
  let reported = ''; await connector.fetchMarkets().catch((error: unknown) => { reported = messageOf(error) })
  equal(reported, 'gamma unavailable', 'metadata load failure propagates')
  equal(failed.closeCalls, 1, 'failed metadata client closes once')
  same(await connector.fetchMarkets(), expectedMarkets, 'metadata load retries on the next fetchMarkets call')
  equal(factoryCalls, 2, 'failed metadata load leaves no stuck pending promise')
}
{
  const malformed: unknown[] = [null, 'text', { ...activeMarketRow, id: 'not-hex' }, { ...activeMarketRow, info: { question: QUESTION } }, { ...activeMarketRow, info: { slug: SLUG } }, { ...activeMarketRow, active: 'true' }, { ...activeMarketRow, resolved: undefined }, { ...activeMarketRow, outcomes: [] }, { ...activeMarketRow, outcomes: 'none' }, { ...activeMarketRow, outcomes: [{ outcome: YES_SYMBOL, outcomeId: '', label: 'Yes' }] }, { ...activeMarketRow, outcomes: [{ outcome: YES_SYMBOL, outcomeId: YES_TOKEN }] }, { ...activeMarketRow, expiry: -1 }, { ...activeMarketRow, expiry: 1.5 }, { ...activeMarketRow, expiry: 'soon' }]
  for (const raw of malformed) equal(normaliseCcxtPolymarketMarkets([raw]).length, 0, 'malformed market metadata is dropped')
  same(normaliseCcxtPolymarketMarkets({ bad: null, active: activeMarketRow, invalid: malformed[3] }), [expectedMarkets[0]], 'loadMarkets dictionary values keep valid markets only')
  equal(normaliseCcxtPolymarketMarkets('none').length, 0, 'non-list metadata normalises to an empty market list')
}
{
  same(normaliseCcxtOrderBook(rawBook, YES_SYMBOL), expectedBook, 'CCXT prediction order book maps to #33 OrderBook with sorted levels and numeric strings')
  same(normaliseCcxtOrderBook(rawBookNext, YES_SYMBOL), expectedBookNext, 'empty book sides normalise')
  equal(normaliseCcxtOrderBook(rawBook, NO_SYMBOL), null, 'order book normaliser rejects an undeclared instrument')
  const malformed: unknown[] = [null, 'text', {}, { ...rawBook, outcome: NO_SYMBOL }, { ...rawBook, outcome: undefined }, { ...rawBook, timestamp: -1 }, { ...rawBook, timestamp: 1.5 }, { ...rawBook, timestamp: '100' }, { ...rawBook, bids: 'none' }, { ...rawBook, asks: undefined }, { ...rawBook, bids: [[0.5]] }, { ...rawBook, bids: [[0.5, 0]] }, { ...rawBook, asks: [['abc', 1]] }, { ...rawBook, bids: [[-0.5, 1]] }, { ...rawBook, bids: [[0.5, -1]] }, { ...rawBook, asks: [null] }]
  for (const raw of malformed) equal(normaliseCcxtOrderBook(raw, YES_SYMBOL), null, 'malformed order book snapshots are dropped')
}
{
  const meta = fakeMetadataExchange(), stream = fakeStreamExchange([{ type: 'book', raw: null }, { type: 'book', raw: rawBook }, { type: 'book', raw: rawBookNext }])
  const delivered: OrderBook[] = [], errors: unknown[] = [], gotBoth = deferred<void>(); let factoryCalls = 0, rejected = 0
  const connector = createPolymarketConnector({ createExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? meta.client : stream.client) }, reconnectDelayMs: () => 0 })
  try { connector.subscribeOrderBook(CLOSED_SYMBOL, { onOrderBook() {} }) } catch { rejected += 1 }
  equal(rejected, 1, 'subscribeOrderBook rejects an instrument before metadata declares it')
  await connector.fetchMarkets()
  const subscription = connector.subscribeOrderBook(YES_SYMBOL, { onOrderBook(orderBook) { delivered.push(orderBook); if (delivered.length === 2) gotBoth.resolve() }, onError(error) { errors.push(error) } })
  await gotBoth.promise
  equal(factoryCalls, 2, 'one metadata client plus one lazy stream client')
  same(stream.loadCalls, [[false, { status: 'all' }]], 'stream client warms the CCXT outcome cache for all market states before watchOrderBook')
  equal(stream.requested[0], YES_SYMBOL, 'watchOrderBook uses the declared outcome handle')
  same(delivered, [expectedBook, expectedBookNext], 'valid snapshots normalise in arrival order and malformed books are dropped')
  equal(errors.length, 0, 'normal stream reports no errors')
  subscription.unsubscribe(); subscription.unsubscribe(); await tick()
  equal(stream.closeCalls, 1, 'idempotent unsubscribe closes the CCXT client once: the prediction module has no unWatchOrderBook')
  equal(delivered.length, 2, 'late emissions after unsubscribe are ignored')
}
{
  const meta = fakeMetadataExchange(), boom = new Error('order book socket failed'), failed = fakeStreamExchange([{ type: 'error', error: boom }]), recovered = fakeStreamExchange([{ type: 'book', raw: rawBook }])
  const errors: unknown[] = [], received: OrderBook[] = [], gotBook = deferred<void>(); let factoryCalls = 0
  const connector = createPolymarketConnector({ createExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? meta.client : factoryCalls === 2 ? failed.client : recovered.client) }, reconnectDelayMs: () => 0 })
  await connector.fetchMarkets()
  const subscription = connector.subscribeOrderBook(YES_SYMBOL, { onOrderBook(orderBook) { received.push(orderBook); gotBook.resolve() }, onError(error) { errors.push(error); throw new Error('onError listener failure must not break reconnect') } })
  await gotBook.promise
  equal(factoryCalls, 3, 'stream error closes the failed client and recreates the exchange')
  equal(failed.closeCalls, 1, 'failed stream client closes once')
  same(errors, [boom], 'stream transport error is reported once through onError')
  equal(recovered.requested[0], YES_SYMBOL, 'reconnected client watches the same outcome handle')
  same(received, [expectedBook], 'order books resume after reconnect')
  subscription.unsubscribe(); await tick()
  equal(recovered.closeCalls, 1, 'unsubscribe closes the reconnected client once')
}
{
  const meta = fakeMetadataExchange(), unsupported: PolymarketExchange = { loadMarkets() { return Promise.resolve(metadataFixture) }, close() { return Promise.resolve() } }
  const errors: unknown[] = [], reported = deferred<void>(); let factoryCalls = 0
  const connector = createPolymarketConnector({ createExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? meta.client : unsupported) }, reconnectDelayMs: () => 60_000 })
  await connector.fetchMarkets()
  const subscription = connector.subscribeOrderBook(YES_SYMBOL, { onOrderBook() {}, onError(error) { errors.push(error); reported.resolve() } })
  await reported.promise
  equal(messageOf(errors[0]), 'CCXT watchOrderBook is unavailable for polymarket; native Polymarket CLOB WebSocket fallback required.', 'missing CCXT watchOrderBook names the documented native fallback')
  subscription.unsubscribe(); await tick()
}
{
  const meta = fakeMetadataExchange(), stream = fakeStreamExchange([{ type: 'book', raw: rawBook }]); let factoryCalls = 0
  const connector = createPolymarketConnector({ createExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? meta.client : stream.client) } })
  await connector.fetchMarkets()
  const engine = createOrderBookEngine([connector]), first: OrderBook[] = [], second: OrderBook[] = [], errors: unknown[] = []
  const gotBook = deferred<void>(), request = { connectorId: 'polymarket', dataType: 'orderBook' as const, instrument: YES_SYMBOL }
  const firstSub = engine.subscribeOrderBook(request, { onOrderBook(orderBook) { first.push(orderBook); gotBook.resolve() }, onError(error) { errors.push(error) } })
  const secondSub = engine.subscribeOrderBook(request, { onOrderBook(orderBook) { second.push(orderBook) }, onError(error) { errors.push(error) } })
  await gotBook.promise
  equal(stream.loadCalls.length, 1, 'engine shares one upstream Polymarket client and one outcome-cache warm-up')
  same(stream.requested, [YES_SYMBOL, YES_SYMBOL], 'the single shared upstream re-arms watchOrderBook for the same outcome handle')
  equal(factoryCalls, 2, 'engine sharing reuses the single stream client created after metadata')
  same([first, second], [[expectedBook], [expectedBook]], 'both consumers receive the same normalised Polymarket snapshot')
  const late: OrderBook[] = [], lateSub = engine.subscribeOrderBook(request, { onOrderBook(orderBook) { late.push(orderBook) }, onError(error) { errors.push(error) } })
  check(late.length === 1 && late[0] === first[0], 'late consumer receives the latest Polymarket snapshot without a new upstream')
  firstSub.unsubscribe(); firstSub.unsubscribe(); equal(stream.closeCalls, 0, 'releasing one consumer keeps the shared Polymarket upstream active')
  secondSub.unsubscribe(); lateSub.unsubscribe(); lateSub.unsubscribe(); await tick()
  equal(stream.closeCalls, 1, 'releasing the last engine consumer closes the shared Polymarket client once')
  same(errors, [], 'shared stream produces no consumer errors')
}
console.log(`PASS: Polymarket connector checks (${checks} assertions)`)
