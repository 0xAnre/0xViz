// Deterministic Hyperliquid public Trades/Candles/Order Book and #39 Account Fills connector checks plus Lighter Account Fills; mocked CCXT clients, no network or CCXT import.
import type { AccountFill, AccountFillsCapability, AccountFillsConnector, Candle, DataCapability, ModuleIdentity, OrderBook, Timeframe, Trade } from '../../contracts/index.ts'
import { TIMEFRAMES } from '../../contracts/index.ts'
import { HYPERLIQUID_ACCOUNT_FILLS_DATA, HYPERLIQUID_AVAILABLE_DATA, HYPERLIQUID_IDENTITY, HYPERLIQUID_ORDER_BOOK_DATA, createHyperliquidConnector, normaliseHyperliquidAccountFill, normaliseHyperliquidCandle, normaliseHyperliquidOrderBook, normaliseHyperliquidTrade, type HyperliquidAccountFillsExchange, type HyperliquidMarketExchange } from './connector.ts'
import { LIGHTER_ACCOUNT_FILLS_DATA, LIGHTER_AVAILABLE_DATA, LIGHTER_IDENTITY, LIGHTER_LIQUIDATIONS_DATA, LIGHTER_ORDER_BOOK_DATA, createLighterConnector, normaliseLighterAccountFill, type LighterAccountFillsExchange } from '../lighter/connector.ts'
import { createCandlesEngine, createOrderBookEngine, createTradesEngine } from '../../engine/index.ts'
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
interface VenueConfig { readonly name: string; readonly identity: ModuleIdentity; readonly data: readonly AccountFillsCapability[]; readonly baseData: readonly DataCapability[]; readonly expectedData: readonly DataCapability[]; readonly normalise: (raw: unknown, address: string) => AccountFill | null; readonly create: (options: ConnectorOptions) => AccountFillsConnector }
const VENUES: readonly VenueConfig[] = [
  { name: 'hyperliquid', identity: HYPERLIQUID_IDENTITY, data: HYPERLIQUID_ACCOUNT_FILLS_DATA, baseData: HYPERLIQUID_AVAILABLE_DATA, expectedData: [{ dataType: 'trades', instruments: ['BTCUSDT'] }, { dataType: 'candles', instruments: ['BTCUSDT'] }], normalise: normaliseHyperliquidAccountFill, create: createHyperliquidConnector },
  { name: 'lighter', identity: LIGHTER_IDENTITY, data: LIGHTER_ACCOUNT_FILLS_DATA, baseData: LIGHTER_AVAILABLE_DATA, expectedData: [{ dataType: 'trades', instruments: ['BTCUSDT'] }], normalise: normaliseLighterAccountFill, create: createLighterConnector },
]
const expected = (venue: string, over: Partial<AccountFill> = {}): AccountFill => ({ timestamp: T0, venue, address: ADDRESS, symbol: 'BTC', price: 42_000.5, quantity: 0.25, side: 'buy', tradeId: '42', ...over })
async function metadataAndNormalisationCheck(): Promise<void> {
  for (const venue of VENUES) {
    const simple = venue.create({}), name = venue.name === 'hyperliquid' ? 'Hyperliquid' : 'Lighter', malformed: unknown[] = [null, 'x', {}, { ...rawTrade, symbol: 'ETH/USDC:USDC' }, { ...rawTrade, price: 0 }, { ...rawTrade, side: 'sell?' }, { ...rawTrade, timestamp: 1.5 }, { ...rawTrade, amount: '' }, { ...rawTrade, id: '' }]
    equal(`${simple.identity.id}/${simple.identity.displayName}/${simple.identity.version}/${simple.identity.author}`, `${venue.name}/${name}/0.1.0/0xViz`, `${venue.name} identity matches metadata`)
    check(simple.identity === venue.identity && simple.accountFillsAvailableData === venue.data && simple.availableData === venue.baseData, `${venue.name} exposes stable identity and declared Account Fills capability`); same(simple.accountFillsAvailableData, [{ dataType: 'accountFills', instruments: ['BTC'] }], `${venue.name} declares BTC Account Fills`); same(simple.availableData, venue.expectedData, `${venue.name} declares its availableData capabilities`)
    let rejected = 0, addressError = ''
    try { simple.subscribeTrades('BTC', { onTrade() {} }) } catch { rejected += 1 }; try { simple.subscribeAccountFills('ETH', ADDRESS, { onAccountFill() {} }) } catch { rejected += 1 }; try { simple.subscribeAccountFills('BTC', `0x${'1'.repeat(64)}`, { onAccountFill() {} }) } catch (error) { rejected += 1; addressError = messageOf(error) }
    equal(rejected, 3, `${venue.name} rejects unsupported trades/instrument and non-public wallet secrets synchronously`); check(addressError.includes('read-only public addresses only'), `${venue.name} invalid address error states the read-only public-address rule`)
    same(venue.normalise(rawTrade, ADDRESS), expected(venue.name), `${venue.name} CCXT trade maps to Account Fills with public address`); same(venue.normalise(rawTradeNext, ADDRESS), expected(venue.name, { timestamp: T0 + 100, price: 42_100, side: 'sell', tradeId: '43' }), `${venue.name} numeric strings and string ids normalise`)
    same(venue.normalise({ ...rawTrade, takerOrMaker: 'maker' }, ADDRESS), expected(venue.name), `${venue.name} maker buy preserves the tracked account buy side`); same(venue.normalise({ ...rawTradeNext, takerOrMaker: 'taker' }, ADDRESS), expected(venue.name, { timestamp: T0 + 100, price: 42_100, side: 'sell', tradeId: '43' }), `${venue.name} taker sell preserves the tracked account sell side`)
    for (const bad of malformed) equal(venue.normalise(bad, ADDRESS), null, `${venue.name} drops malformed or undeclared fills`)
  }
  const lighter = createLighterConnector({})
  same(lighter.orderBookAvailableData, [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }], 'Lighter Order Book capability declares BTCUSDT'); same(lighter.liquidationAvailableData, [{ dataType: 'liquidations', instruments: ['BTCUSDT'] }], 'Lighter Liquidations capability declares BTCUSDT')
  check(lighter.orderBookAvailableData === LIGHTER_ORDER_BOOK_DATA && lighter.liquidationAvailableData === LIGHTER_LIQUIDATIONS_DATA, 'Lighter exposes declared Order Book and Liquidations capability constants')
  let marketRejected = 0
  try { lighter.subscribeTrades('BTC', { onTrade() {} }) } catch { marketRejected += 1 }; try { lighter.subscribeOrderBook('BTC', { onOrderBook() {} }) } catch { marketRejected += 1 }; try { lighter.subscribeLiquidations('BTC', { onLiquidation() {} }) } catch { marketRejected += 1 }
  equal(marketRejected, 3, 'Lighter Trades, Order Book and Liquidations subscriptions reject undeclared instruments synchronously')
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
const MARKET_INSTRUMENT = 'BTCUSDT', CCXT_SYMBOL = 'BTC/USDC:USDC'
const rawMarketBuy = { symbol: CCXT_SYMBOL, id: '981894269203506', side: 'buy', price: 48586.8, amount: 0.003, timestamp: T0 }, rawMarketSell = { ...rawMarketBuy, id: 981894269203507, side: 'sell', price: '48500.5', amount: '0.01', timestamp: T0 + 100 }
const expectedMarketTrade = (over: Partial<Trade> = {}): Trade => ({ timestamp: T0, venue: 'hyperliquid', symbol: MARKET_INSTRUMENT, price: 48586.8, quantity: 0.003, side: 'buy', tradeId: '981894269203506', ...over })
const candleDurations: readonly [Timeframe, number][] = [['1m', 60_000], ['5m', 300_000], ['15m', 900_000], ['30m', 1_800_000], ['1h', 3_600_000], ['2h', 7_200_000], ['4h', 14_400_000], ['1d', 86_400_000], ['1w', 604_800_000]]
const candleRow = [T0, 42000.1, 42010.5, 41995.2, 42005.7, 12.345]
const expectedCandle = (timeframe: Timeframe, duration: number, at = T0, close = 42005.7, volume = 12.345): Candle => ({ openTime: at, closeTime: at + duration - 1, venue: 'hyperliquid', symbol: MARKET_INSTRUMENT, timeframe, open: 42000.1, high: 42010.5, low: 41995.2, close, volume })
const rawBook = { symbol: CCXT_SYMBOL, timestamp: T0, bids: [['42000', '2'], [42000.5, 1.25]], asks: [[42002, 3], [42001, 0.5]] }
const expectedBook = (timestamp = T0, bids = [{ price: 42000.5, quantity: 1.25 }, { price: 42000, quantity: 2 }], asks = [{ price: 42001, quantity: 0.5 }, { price: 42002, quantity: 3 }]): OrderBook => ({ timestamp, venue: 'hyperliquid', symbol: MARKET_INSTRUMENT, bids, asks })
type MarketStep = { type: 'resolve'; value: unknown } | { type: 'reject'; error: unknown } | { type: 'pending' }
function fakeMarketExchange(steps: readonly MarketStep[] = [], unwatchResult: () => Promise<unknown> = () => Promise.resolve()) {
  const watchCalls: Array<{ method: 'trades' | 'candles' | 'book'; args: (string | undefined)[] }> = [], fetchCalls: string[] = [], fetchArgs: unknown[][] = [], unwatchCalls: Array<{ method: 'trades' | 'candles' | 'book'; args: (string | undefined)[] }> = [], pending: Array<{ resolve: (value: unknown) => void }> = []
  let stepIndex = 0, closeCalls = 0
  const next = (): Promise<unknown> => { const step = steps[stepIndex]; stepIndex += 1; if (step?.type === 'resolve') return Promise.resolve(step.value); if (step?.type === 'reject') return Promise.reject(step.error); return new Promise<unknown>((resolve) => { pending.push({ resolve }) }) }
  const client: HyperliquidMarketExchange = {
    watchTrades(symbol) { watchCalls.push({ method: 'trades', args: [symbol] }); return next() as Promise<readonly unknown[]> },
    watchOHLCV(symbol, timeframe) { watchCalls.push({ method: 'candles', args: [symbol, timeframe] }); return next() as Promise<readonly unknown[]> },
    watchOrderBook(symbol) { watchCalls.push({ method: 'book', args: [symbol] }); return next() },
    fetchOHLCV(symbol, timeframe, since, limit) { fetchCalls.push(`${symbol}:${timeframe}`); fetchArgs.push([symbol, timeframe, since, limit]); return next() as Promise<readonly unknown[]> },
    unWatchTrades(symbol) { unwatchCalls.push({ method: 'trades', args: [symbol] }); return unwatchResult() },
    unWatchOHLCV(symbol, timeframe) { unwatchCalls.push({ method: 'candles', args: [symbol, timeframe] }); return unwatchResult() },
    unWatchOrderBook(symbol) { unwatchCalls.push({ method: 'book', args: [symbol] }); return unwatchResult() },
    close() { closeCalls += 1; for (const item of pending.splice(0)) item.resolve([]); return Promise.resolve() },
  }
  return { client, watchCalls, fetchCalls, fetchArgs, unwatchCalls, pending, get closeCalls() { return closeCalls } }
}
async function hyperliquidMarketMetadataCheck(): Promise<void> {
  let marketCreated = false, fillsCreated = false
  const connector = createHyperliquidConnector({ createMarketExchange: () => { marketCreated = true; return Promise.reject(new Error('unexpected')) }, createExchange: () => { fillsCreated = true; return Promise.reject(new Error('unexpected')) } })
  check(connector.identity === HYPERLIQUID_IDENTITY && connector.accountFillsAvailableData === HYPERLIQUID_ACCOUNT_FILLS_DATA, 'public market connector preserves identity and Account Fills capability')
  same(connector.availableData, [{ dataType: 'trades', instruments: ['BTCUSDT'] }, { dataType: 'candles', instruments: ['BTCUSDT'] }], 'availableData declares BTCUSDT trades and candles'); check(connector.availableData === HYPERLIQUID_AVAILABLE_DATA, 'availableData exposes the declared capability constant')
  same(connector.orderBookAvailableData, [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }], 'orderBookAvailableData declares BTCUSDT order book snapshots'); check(connector.orderBookAvailableData === HYPERLIQUID_ORDER_BOOK_DATA, 'orderBookAvailableData exposes the declared capability constant')
  let rejected = 0, fetchRejected = 0
  try { connector.subscribeTrades('ETHUSDT', { onTrade() {} }) } catch { rejected += 1 }; try { connector.subscribeCandles('ETHUSDT', '1m', { onCandle() {} }) } catch { rejected += 1 }; try { connector.subscribeCandles('BTCUSDT', '3m' as Timeframe, { onCandle() {} }) } catch { rejected += 1 }; try { connector.subscribeOrderBook('BTC', { onOrderBook() {} }) } catch { rejected += 1 }
  equal(rejected, 4, 'public market subscriptions reject undeclared instruments and timeframes synchronously')
  try { await connector.fetchCandleHistory('ETHUSDT', '1m') } catch { fetchRejected += 1 }; try { await connector.fetchCandleHistory('BTCUSDT', '3m' as Timeframe) } catch { fetchRejected += 1 }
  equal(`${fetchRejected}/${marketCreated}/${fillsCreated}`, '2/false/false', 'fetchCandleHistory rejects invalid requests and invalid requests never start CCXT')
}
async function hyperliquidMarketNormalisationCheck(): Promise<void> {
  same(normaliseHyperliquidTrade(rawMarketBuy, MARKET_INSTRUMENT), expectedMarketTrade(), 'CCXT unified public trade maps to the #16 Trade contract')
  same(normaliseHyperliquidTrade(rawMarketSell, MARKET_INSTRUMENT), expectedMarketTrade({ timestamp: T0 + 100, price: 48500.5, quantity: 0.01, side: 'sell', tradeId: '981894269203507' }), 'numeric strings and numeric ids normalise for public trades')
  const malformedTrades: unknown[] = [null, 'text', {}, { ...rawMarketBuy, symbol: 'BTC/USDT:USDT' }, { ...rawMarketBuy, timestamp: -1 }, { ...rawMarketBuy, timestamp: 1.5 }, { ...rawMarketBuy, price: 0 }, { ...rawMarketBuy, price: 'abc' }, { ...rawMarketBuy, amount: -1 }, { ...rawMarketBuy, amount: '' }, { ...rawMarketBuy, side: 'BUY' }, { ...rawMarketBuy, side: undefined }, { ...rawMarketBuy, id: '' }, { ...rawMarketBuy, id: 1.5 }]
  for (const raw of malformedTrades) equal(normaliseHyperliquidTrade(raw, MARKET_INSTRUMENT), null, 'malformed trade payloads are dropped'); equal(normaliseHyperliquidTrade(rawMarketBuy, 'BTC'), null, 'trade normaliser rejects an undeclared instrument')
  same(candleDurations.map(([tf]) => tf), [...TIMEFRAMES], 'test table covers the nine approved timeframes in order')
  for (const [timeframe, duration] of candleDurations) same(normaliseHyperliquidCandle(candleRow, MARKET_INSTRUMENT, timeframe), expectedCandle(timeframe, duration), `OHLCV normalises to a Candle for ${timeframe}`)
  const malformedCandles: unknown[] = [null, 'text', {}, [], [T0], [-1, 1, 2, 1, 2, 1], [1.5, 1, 2, 1, 2, 1], [T0, 0, 2, 1, 2, 1], [T0, 'abc', 2, 1, 2, 1], [T0, 1, 2, 1, 2, -1], [T0, 1, 2, 1, 2, Number.NaN], [T0, 3, 2, 1, 2, 1], [T0, 1, 2, 3, 2, 1], [T0, 1, 2, 1, 3, 1], [T0, 1, 1, 1, 1, '']]
  for (const raw of malformedCandles) equal(normaliseHyperliquidCandle(raw, MARKET_INSTRUMENT, '1m'), null, 'malformed OHLCV rows are dropped'); equal(normaliseHyperliquidCandle(candleRow, MARKET_INSTRUMENT, '3m' as Timeframe), null, 'candle normaliser rejects an unsupported timeframe'); equal(normaliseHyperliquidCandle(candleRow, 'ETHUSDT', '1m'), null, 'candle normaliser rejects an undeclared instrument')
  same(normaliseHyperliquidOrderBook(rawBook, MARKET_INSTRUMENT), expectedBook(), 'CCXT order book snapshot maps to the #33 contract with bids descending and asks ascending')
  const malformedBooks: unknown[] = [null, 'text', {}, { ...rawBook, symbol: 'BTC/USDT:USDT' }, { ...rawBook, timestamp: -1 }, { ...rawBook, timestamp: 1.5 }, { ...rawBook, bids: 'none' }, { ...rawBook, asks: undefined }, { ...rawBook, bids: [['42000']] }, { ...rawBook, bids: [['abc', 1]] }, { ...rawBook, asks: [[42000, 0]] }, { ...rawBook, asks: [[42000, 1], null] }, { ...rawBook, bids: [[-42000, 1]] }]
  for (const raw of malformedBooks) equal(normaliseHyperliquidOrderBook(raw, MARKET_INSTRUMENT), null, 'malformed order book snapshots are dropped'); equal(normaliseHyperliquidOrderBook(rawBook, 'ETHUSDT'), null, 'order book normaliser rejects an undeclared instrument')
}
async function hyperliquidCandleHistoryCheck(): Promise<void> {
  const historyRows: readonly unknown[] = [[T0 + 60_000, 42000.1, 42010.5, 41995.2, 42006.5, 8.25], null, candleRow, [T0, 42000.1, 42010.5, 41995.2, 42007.5, 20]]
  const fake = fakeMarketExchange(candleDurations.map(() => ({ type: 'resolve' as const, value: historyRows }))); let creates = 0
  const connector = createHyperliquidConnector({ createMarketExchange: () => { creates += 1; return Promise.resolve(fake.client) } })
  for (const [timeframe, duration] of candleDurations) same(await connector.fetchCandleHistory(MARKET_INSTRUMENT, timeframe), [expectedCandle(timeframe, duration, T0, 42007.5, 20), expectedCandle(timeframe, duration, T0 + 60_000, 42006.5, 8.25)], `fetchCandleHistory normalises, sorts and dedupes ${timeframe}`)
  same(fake.fetchCalls, candleDurations.map(([tf]) => `${CCXT_SYMBOL}:${tf}`), 'fetchOHLCV uses the Hyperliquid BTCUSDT perpetual CCXT symbol for all nine timeframes')
  equal(`${creates}/${fake.closeCalls}`, '9/9', 'each history fetch uses one lazy exchange and closes it after fetching')
  const boom = new Error('history failed'), failing = fakeMarketExchange([{ type: 'reject', error: boom }]), badShape = fakeMarketExchange([{ type: 'resolve', value: 'not-an-array' }]); let rejects = 0
  try { await createHyperliquidConnector({ createMarketExchange: () => Promise.resolve(failing.client) }).fetchCandleHistory(MARKET_INSTRUMENT, '1m') } catch (error) { equal(error, boom, 'fetchOHLCV rejection propagates'); rejects += 1 }
  try { await createHyperliquidConnector({ createMarketExchange: () => Promise.resolve(badShape.client) }).fetchCandleHistory(MARKET_INSTRUMENT, '1m') } catch { rejects += 1 }
  equal(`${rejects}/${failing.closeCalls}/${badShape.closeCalls}`, '2/1/1', 'failed and non-array history requests reject and close the client')
}
async function hyperliquidCandleOlderPageCheck(): Promise<void> {
  const boundary = T0 + 2 * 60_000
  const olderRows: readonly unknown[] = [
    [T0, 42000.1, 42010.5, 41995.2, 42001, 5], null,
    [T0 + 60_000, 42000.1, 42010.5, 41995.2, 42002, 6],
    [T0 + 60_000, 42000.1, 42010.5, 41995.2, 42009, 7],
    [boundary, 42000.1, 42010.5, 41995.2, 42003, 8],
    [boundary + 60_000, 42000.1, 42010.5, 41995.2, 42004, 9],
  ]
  const fake = fakeMarketExchange([{ type: 'resolve', value: olderRows }, { type: 'resolve', value: olderRows }]); let creates = 0
  const connector = createHyperliquidConnector({ createMarketExchange: () => { creates += 1; return Promise.resolve(fake.client) } })
  equal(creates, 0, 'creating the connector does not import or create CCXT before an older-page fetch')
  same(
    await connector.fetchCandleHistory(MARKET_INSTRUMENT, '1m', { before: boundary, limit: 2 }),
    [expectedCandle('1m', 60_000, T0, 42001, 5), expectedCandle('1m', 60_000, T0 + 60_000, 42009, 7)],
    'older page normalises, sorts and dedupes candles strictly older than the boundary',
  )
  same(fake.fetchArgs[0], [CCXT_SYMBOL, '1m', T0, 2], 'older page uses CCXT fetchOHLCV since = before - limit * interval and the page limit')
  await connector.fetchCandleHistory(MARKET_INSTRUMENT, '1m', { before: 10, limit: 5 })
  equal(fake.fetchArgs[1][2], 0, 'older page since clamps at epoch zero')
  equal(`${creates}/${fake.closeCalls}`, '2/2', 'each older-page fetch lazily creates one exchange and closes it after fetching')
  const lazy = createHyperliquidConnector({ createMarketExchange: () => { creates += 1; return Promise.reject(new Error('unexpected')) } })
  let invalidRejects = 0
  for (const older of [{ before: -1, limit: 1 }, { before: 1.5, limit: 1 }, { before: boundary, limit: 0 }, { before: boundary, limit: 2.5 }]) {
    try { await lazy.fetchCandleHistory(MARKET_INSTRUMENT, '1m', older) } catch { invalidRejects += 1 }
  }
  equal(`${invalidRejects}/${creates}`, '4/2', 'invalid older-page requests reject without creating a CCXT client')
}
async function hyperliquidTradeStreamCheck(): Promise<void> {
  const fake = fakeMarketExchange([{ type: 'resolve', value: [null, 'bad', rawMarketBuy, rawMarketSell] }, { type: 'pending' }]), delivered: Trade[] = [], errors: unknown[] = [], gotBoth = deferred<void>()
  const subscription = createHyperliquidConnector({ createMarketExchange: () => Promise.resolve(fake.client), reconnectDelayMs: () => 0 }).subscribeTrades(MARKET_INSTRUMENT, { onTrade(trade) { delivered.push(trade); if (delivered.length === 2) gotBoth.resolve() }, onError(error) { errors.push(error) } })
  await gotBoth.promise; same(fake.watchCalls[0], { method: 'trades', args: [CCXT_SYMBOL] }, 'watchTrades uses the Hyperliquid BTCUSDT perpetual CCXT symbol')
  same(delivered, [expectedMarketTrade(), expectedMarketTrade({ timestamp: T0 + 100, price: 48500.5, quantity: 0.01, side: 'sell', tradeId: '981894269203507' })], 'valid public trades normalise in arrival order and malformed trades are dropped'); equal(errors.length, 0, 'normal trade stream produces no errors')
  subscription.unsubscribe(); subscription.unsubscribe(); await tick()
  same(fake.unwatchCalls, [{ method: 'trades', args: [CCXT_SYMBOL] }], 'idempotent unsubscribe sends one CCXT unWatchTrades'); equal(fake.closeCalls, 1, 'trade unsubscribe closes the CCXT client once'); equal(delivered.length, 2, 'late trade updates after unsubscribe are not delivered')
}
async function hyperliquidTeardownCheck(): Promise<void> {
  const gate = deferred<void>(), fake = fakeMarketExchange([{ type: 'pending' }], () => gate.promise), errors: unknown[] = []
  const subscription = createHyperliquidConnector({ createMarketExchange: () => Promise.resolve(fake.client) }).subscribeTrades(MARKET_INSTRUMENT, { onTrade() {}, onError(error) { errors.push(error) } })
  await tick(); subscription.unsubscribe(); await tick(); equal(`${fake.unwatchCalls.length}/${fake.closeCalls}`, '1/0', 'unsubscribe starts CCXT unWatchTrades and waits before closing the client')
  gate.resolve(); await tick(); equal(`${fake.unwatchCalls.length}/${fake.closeCalls}/${errors.length}`, '1/1/0', 'close runs after unWatchTrades settles with no teardown errors')
  const stuck = fakeMarketExchange([{ type: 'pending' }], () => new Promise<unknown>(() => {})), stuckErrors: unknown[] = []
  const stuckSub = createHyperliquidConnector({ createMarketExchange: () => Promise.resolve(stuck.client), unwatchTimeoutMs: 0 }).subscribeTrades(MARKET_INSTRUMENT, { onTrade() {}, onError(error) { stuckErrors.push(error) } })
  await tick(); stuckSub.unsubscribe(); await new Promise((resolve) => setTimeout(resolve, 10)); equal(`${stuck.unwatchCalls.length}/${stuck.closeCalls}/${stuckErrors.length}`, '1/1/0', 'stuck unWatchTrades falls back to close after the bounded wait')
}
async function hyperliquidCandleStreamCheck(): Promise<void> {
  const nextRow = [T0 + 60_000, 42000.1, 42010.5, 41995.2, 42006.5, 8.25], fake = fakeMarketExchange([{ type: 'resolve', value: [candleRow, null, nextRow] }, { type: 'pending' }]), delivered: Candle[] = [], errors: unknown[] = [], gotBoth = deferred<void>()
  const subscription = createHyperliquidConnector({ createMarketExchange: () => Promise.resolve(fake.client), reconnectDelayMs: () => 0 }).subscribeCandles(MARKET_INSTRUMENT, '1m', { onCandle(candle) { delivered.push(candle); if (delivered.length === 2) gotBoth.resolve() }, onError(error) { errors.push(error) } })
  await gotBoth.promise; same(fake.watchCalls[0], { method: 'candles', args: [CCXT_SYMBOL, '1m'] }, 'watchOHLCV uses the Hyperliquid BTCUSDT perpetual CCXT symbol and timeframe')
  same(delivered, [expectedCandle('1m', 60_000), expectedCandle('1m', 60_000, T0 + 60_000, 42006.5, 8.25)], 'OHLCV rows normalise in arrival order and malformed rows are dropped'); equal(errors.length, 0, 'normal candle stream produces no errors')
  subscription.unsubscribe(); subscription.unsubscribe(); await tick()
  same(fake.unwatchCalls, [{ method: 'candles', args: [CCXT_SYMBOL, '1m'] }], 'idempotent unsubscribe sends one CCXT unWatchOHLCV'); equal(fake.closeCalls, 1, 'candle unsubscribe closes the CCXT client once'); equal(delivered.length, 2, 'late candle updates after unsubscribe are not delivered')
}
async function hyperliquidOrderBookStreamCheck(): Promise<void> {
  const nextRaw = { ...rawBook, timestamp: T0 + 100, bids: [[42001, 1]], asks: [] }, fake = fakeMarketExchange([{ type: 'resolve', value: null }, { type: 'resolve', value: rawBook }, { type: 'resolve', value: nextRaw }]), delivered: OrderBook[] = [], gotBoth = deferred<void>()
  const subscription = createHyperliquidConnector({ createMarketExchange: () => Promise.resolve(fake.client), reconnectDelayMs: () => 0 }).subscribeOrderBook(MARKET_INSTRUMENT, { onOrderBook(orderBook) { delivered.push(orderBook); if (delivered.length === 2) gotBoth.resolve() } })
  await gotBoth.promise; same(fake.watchCalls[0], { method: 'book', args: [CCXT_SYMBOL] }, 'watchOrderBook uses the Hyperliquid BTCUSDT perpetual CCXT symbol')
  same(delivered, [expectedBook(), expectedBook(T0 + 100, [{ price: 42001, quantity: 1 }], [])], 'full order book snapshots normalise in arrival order and malformed books are dropped')
  subscription.unsubscribe(); subscription.unsubscribe(); await tick()
  same(fake.unwatchCalls, [{ method: 'book', args: [CCXT_SYMBOL] }], 'idempotent order book unsubscribe sends one CCXT unWatchOrderBook'); equal(fake.closeCalls, 1, 'order book unsubscribe closes the CCXT client once'); equal(delivered.length, 2, 'late order book updates after unsubscribe are not delivered')
}
async function hyperliquidTradeReconnectCheck(): Promise<void> {
  const boom = new Error('trade socket failed'), failed = fakeMarketExchange([{ type: 'reject', error: boom }]), recovered = fakeMarketExchange([{ type: 'resolve', value: [rawMarketBuy] }, { type: 'pending' }]), errors: unknown[] = [], received: Trade[] = [], gotTrade = deferred<void>(); let factoryCalls = 0
  const subscription = createHyperliquidConnector({ createMarketExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? failed.client : recovered.client) }, reconnectDelayMs: () => 0 }).subscribeTrades(MARKET_INSTRUMENT, { onTrade(trade) { received.push(trade); gotTrade.resolve() }, onError(error) { errors.push(error); throw new Error('onError failure must not break reconnect') } })
  await gotTrade.promise; equal(`${factoryCalls}/${failed.closeCalls}/${errors.length}`, '2/1/1', 'trade error closes the failed client and recreates the exchange'); equal(errors[0], boom, 'trade transport error reported once through isolated onError'); same(received, [expectedMarketTrade()], 'public trades resume after reconnect')
  subscription.unsubscribe(); await tick(); same(recovered.unwatchCalls, [{ method: 'trades', args: [CCXT_SYMBOL] }], 'unsubscribe releases the reconnected trade stream'); equal(`${recovered.closeCalls}/${errors.length}`, '1/1', 'reconnected trade client closes once with no extra errors')
}
async function hyperliquidCandleReconnectCheck(): Promise<void> {
  const boom = new Error('candle socket failed'), listenerError = new Error('candle listener failed'), failed = fakeMarketExchange([{ type: 'reject', error: boom }]), recovered = fakeMarketExchange([{ type: 'resolve', value: [candleRow] }, { type: 'pending' }]), errors: unknown[] = [], received: Candle[] = [], gotCandle = deferred<void>(); let factoryCalls = 0
  const subscription = createHyperliquidConnector({ createMarketExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? failed.client : recovered.client) }, reconnectDelayMs: () => 0 }).subscribeCandles(MARKET_INSTRUMENT, '1m', { onCandle(candle) { received.push(candle); gotCandle.resolve(); if (received.length === 1) throw listenerError }, onError(error) { errors.push(error); throw new Error('onError failure must not break reconnect') } })
  await gotCandle.promise; same(errors, [boom, listenerError], 'candle transport and listener errors are isolated and reported through onError'); equal(`${factoryCalls}/${failed.closeCalls}`, '2/1', 'candle error closes the failed client and recreates the exchange'); same(received, [expectedCandle('1m', 60_000)], 'candles resume after reconnect')
  subscription.unsubscribe(); await tick(); same(recovered.unwatchCalls, [{ method: 'candles', args: [CCXT_SYMBOL, '1m'] }], 'unsubscribe releases the reconnected candle stream'); equal(`${recovered.closeCalls}/${errors.length}`, '1/2', 'reconnected candle client closes once with only the two recorded errors')
}
async function hyperliquidOrderBookReconnectCheck(): Promise<void> {
  const boom = new Error('order book socket failed'), failed = fakeMarketExchange([{ type: 'reject', error: boom }]), recovered = fakeMarketExchange([{ type: 'resolve', value: rawBook }, { type: 'pending' }]), errors: unknown[] = [], received: OrderBook[] = [], gotBook = deferred<void>(); let factoryCalls = 0
  const subscription = createHyperliquidConnector({ createMarketExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? failed.client : recovered.client) }, reconnectDelayMs: () => 0 }).subscribeOrderBook(MARKET_INSTRUMENT, { onOrderBook(orderBook) { received.push(orderBook); gotBook.resolve() }, onError(error) { errors.push(error); throw new Error('onError failure must not break reconnect') } })
  await gotBook.promise; equal(`${factoryCalls}/${failed.closeCalls}/${errors.length}`, '2/1/1', 'order book error closes the failed client and recreates the exchange'); same(errors, [boom], 'order book transport error reported once through isolated onError'); same(received, [expectedBook()], 'order book snapshots resume after reconnect')
  subscription.unsubscribe(); await tick(); same(recovered.unwatchCalls, [{ method: 'book', args: [CCXT_SYMBOL] }], 'unsubscribe releases the reconnected order book stream'); equal(recovered.closeCalls, 1, 'reconnected order book client closes once')
}
async function hyperliquidOrderBookUnavailableCheck(): Promise<void> {
  const errors: unknown[] = [], reported = deferred<void>(), unsupported: HyperliquidMarketExchange = { watchTrades: () => Promise.resolve([]), fetchOHLCV: () => Promise.resolve([]), watchOHLCV: () => Promise.resolve([]) }
  const subscription = createHyperliquidConnector({ createMarketExchange: () => Promise.resolve(unsupported), reconnectDelayMs: () => 60_000 }).subscribeOrderBook(MARKET_INSTRUMENT, { onOrderBook() {}, onError(error) { errors.push(error); reported.resolve() } })
  await reported.promise; equal(messageOf(errors[0]), 'CCXT watchOrderBook is unavailable for hyperliquid.', 'missing CCXT watchOrderBook reports the unavailable feature'); subscription.unsubscribe(); await tick()
}
async function hyperliquidTradesEngineSharingCheck(): Promise<void> {
  const fake = fakeMarketExchange([{ type: 'pending' }]); let creates = 0
  const connector = createHyperliquidConnector({ createMarketExchange: () => { creates += 1; return Promise.resolve(fake.client) }, reconnectDelayMs: () => 0 }), engine = createTradesEngine([connector]), request = { connectorId: 'hyperliquid', dataType: 'trades' as const, instrument: MARKET_INSTRUMENT }, first: Trade[] = [], second: Trade[] = []
  const firstSub = engine.subscribeTrades(request, { onTrade(trade) { first.push(trade) } }), secondSub = engine.subscribeTrades(request, { onTrade(trade) { second.push(trade) } })
  await tick(); equal(`${creates}/${fake.watchCalls.length}`, '1/1', 'Shared Trades engine starts one upstream exchange and one watchTrades for both consumers')
  fake.pending.shift()!.resolve([rawMarketBuy]); await tick(); check(first[0] === second[0] && JSON.stringify(first) === JSON.stringify([expectedMarketTrade()]), 'Trades engine consumers receive the same shared normalised trade')
  firstSub.unsubscribe(); firstSub.unsubscribe(); await tick(); equal(`${fake.unwatchCalls.length}/${fake.closeCalls}`, '0/0', 'releasing one Trades engine consumer keeps the shared upstream active')
  secondSub.unsubscribe(); secondSub.unsubscribe(); await tick(); equal(`${fake.unwatchCalls.length}/${fake.closeCalls}`, '1/1', 'releasing the last Trades engine consumer releases the upstream once')
}
async function hyperliquidCandlesEngineSharingCheck(): Promise<void> {
  const watchFake = fakeMarketExchange([{ type: 'pending' }]), historyFake = fakeMarketExchange([{ type: 'resolve', value: [candleRow] }]), fakes = [watchFake, historyFake], first: (readonly Candle[])[] = [], second: (readonly Candle[])[] = []; let creates = 0
  const connector = createHyperliquidConnector({ createMarketExchange: () => Promise.resolve(fakes[creates++].client), reconnectDelayMs: () => 0 }), engine = createCandlesEngine([connector]), request = { connectorId: 'hyperliquid', dataType: 'candles' as const, instrument: MARKET_INSTRUMENT, timeframe: '1m' as const }
  const firstSub = engine.subscribeCandles(request, { onCandles(candles) { first.push(candles) } }), secondSub = engine.subscribeCandles(request, { onCandles(candles) { second.push(candles) } })
  await tick(); equal(`${creates}/${watchFake.watchCalls.length}/${historyFake.fetchCalls.length}/${historyFake.closeCalls}`, '2/1/1/1', 'Shared Candles engine starts one live watch exchange and one history fetch exchange')
  check(second[0] === first[0] && JSON.stringify(first[0]) === JSON.stringify([expectedCandle('1m', 60_000)]), 'Candles engine consumers share one merged history series')
  watchFake.pending.shift()!.resolve([[T0 + 60_000, 42000.1, 42010.5, 41995.2, 42006.5, 8.25]]); await tick()
  same(first[1], [expectedCandle('1m', 60_000), expectedCandle('1m', 60_000, T0 + 60_000, 42006.5, 8.25)], 'live OHLCV update merges into the shared Candles engine series')
  firstSub.unsubscribe(); firstSub.unsubscribe(); await tick(); equal(`${watchFake.unwatchCalls.length}/${watchFake.closeCalls}`, '0/0', 'releasing one Candles engine consumer keeps the live upstream active')
  secondSub.unsubscribe(); secondSub.unsubscribe(); await tick(); same(watchFake.unwatchCalls, [{ method: 'candles', args: [CCXT_SYMBOL, '1m'] }], 'releasing the last Candles engine consumer sends one unWatchOHLCV'); equal(watchFake.closeCalls, 1, 'releasing the last Candles engine consumer closes the live client once')
}
async function hyperliquidOrderBookEngineSharingCheck(): Promise<void> {
  const fake = fakeMarketExchange([{ type: 'pending' }]); let creates = 0
  const connector = createHyperliquidConnector({ createMarketExchange: () => { creates += 1; return Promise.resolve(fake.client) }, reconnectDelayMs: () => 0 }), engine = createOrderBookEngine([connector]), request = { connectorId: 'hyperliquid', dataType: 'orderBook' as const, instrument: MARKET_INSTRUMENT }, first: OrderBook[] = [], second: OrderBook[] = []
  const firstSub = engine.subscribeOrderBook(request, { onOrderBook(book) { first.push(book) } }), secondSub = engine.subscribeOrderBook(request, { onOrderBook(book) { second.push(book) } })
  await tick(); equal(`${creates}/${fake.watchCalls.length}`, '1/1', 'Shared Order Book engine starts one upstream exchange and one watchOrderBook for both consumers')
  fake.pending.shift()!.resolve(rawBook); await tick(); check(first[0] === second[0] && JSON.stringify(first) === JSON.stringify([expectedBook()]), 'Order Book engine consumers receive the same shared normalised snapshot')
  firstSub.unsubscribe(); firstSub.unsubscribe(); await tick(); equal(`${fake.unwatchCalls.length}/${fake.closeCalls}`, '0/0', 'releasing one Order Book engine consumer keeps the shared upstream active')
  secondSub.unsubscribe(); secondSub.unsubscribe(); await tick(); equal(`${fake.unwatchCalls.length}/${fake.closeCalls}`, '1/1', 'releasing the last Order Book engine consumer releases the upstream once')
}
async function accountFillsHistoryCheck(): Promise<void> {
  const reject = async (run: () => Promise<unknown>): Promise<string> => { try { await run(); return 'resolved' } catch (error) { return messageOf(error) } }
  const start = T0, end = T0 + 5000, offline = createHyperliquidConnector({ createExchange: () => { throw new Error('unexpected network') } })
  equal(await reject(() => offline.fetchAccountFillsHistory!('ETH', ADDRESS, { startTime: start, endTime: end })), 'Unsupported instrument "ETH" for hyperliquid.', 'Hyperliquid history rejects undeclared instruments before network access')
  equal(await reject(() => offline.fetchAccountFillsHistory!('BTC', `0x${'1'.repeat(64)}`, { startTime: start, endTime: end })), 'Invalid public wallet address for hyperliquid; read-only public addresses only.', 'Hyperliquid history rejects private keys and malformed addresses before network access')
  equal(await reject(() => offline.fetchAccountFillsHistory!('BTC', ADDRESS, { startTime: end, endTime: end })), 'Invalid Account Fills history range for hyperliquid.', 'Hyperliquid history rejects reversed or empty ranges before network access')
  const calls: unknown[][] = [], page1 = Array.from({ length: 2000 }, (_, index) => ({ ...rawTrade, id: `h${index}`, timestamp: start + 100 + index, side: index % 2 === 0 ? 'buy' : 'sell' }))
  const pages: readonly (readonly unknown[])[] = [page1, [{ ...rawTrade, id: 'h0', timestamp: start + 100 }, { ...rawTrade, id: 'new', timestamp: start + 3000, side: 'sell' }, { ...rawTrade, id: 'late', timestamp: end }, { ...rawTrade, id: 'early', timestamp: start - 1 }, { ...rawTrade, id: 'other', timestamp: start + 500, address: `0x${'1'.repeat(40)}` }]]
  let closed = 0
  const client: HyperliquidAccountFillsExchange = { watchMyTrades: () => Promise.resolve([]), fetchMyTrades: (symbol, since, limit, params) => { calls.push([symbol, since, limit, params]); return Promise.resolve(pages[calls.length - 1] ?? []) }, close: () => { closed += 1; return Promise.resolve() } }
  const connector = createHyperliquidConnector({ createExchange: (address) => { equal(address, ADDRESS, 'Hyperliquid history forwards the trimmed public address to the lazy CCXT client'); return Promise.resolve(client) } })
  const fills = await connector.fetchAccountFillsHistory!('BTC', ` ${ADDRESS} `, { startTime: start, endTime: end })
  same(calls, [[null, start, 2000, { until: end }], [null, start + 2099, 2000, { until: end }]], 'Hyperliquid history pages the unfiltered userFillsByTime forward from the newest fill within the half-open range')
  same([fills.length, fills[0], fills[fills.length - 1]], [2001, expected('hyperliquid', { tradeId: 'h0', timestamp: start + 100, side: 'buy' }), expected('hyperliquid', { tradeId: 'new', timestamp: start + 3000, side: 'sell' })], 'Hyperliquid history normalises, sorts, dedupes and drops out-of-range or other-address fills')
  equal(closed, 1, 'Hyperliquid history closes the lazy client exactly once')
  // Regression B1: CCXT userFillsByTime is all-coin (server cap 2000) and CCXT filters the symbol
  // client-side, so a full raw page yields far fewer than 2000 BTC rows; paging must not stop there.
  const mixedCalls: unknown[][] = []
  const mixedPage1 = Array.from({ length: 2000 }, (_, index) => index < 600
    ? { ...rawTrade, id: `m-btc-${index}`, timestamp: start + 10 + index * 2, address: ADDRESS }
    : { ...rawTrade, id: `m-eth-${index}`, symbol: 'ETH/USDC:USDC', timestamp: start + 11 + index * 2, address: ADDRESS })
  const mixedPage2 = [
    { ...rawTrade, id: 'm-btc-late', timestamp: start + 4500, side: 'sell', address: ADDRESS },
    { ...rawTrade, id: 'm-btc-0', timestamp: start + 10, address: ADDRESS },
    { ...rawTrade, id: 'm-btc-at-end', timestamp: end, address: ADDRESS },
    { ...rawTrade, id: 'm-btc-other-owner', timestamp: start + 4600, address: `0x${'1'.repeat(40)}` },
  ]
  const mixedPages: readonly (readonly unknown[])[] = [mixedPage1, mixedPage2]
  const mixedClient: HyperliquidAccountFillsExchange = { watchMyTrades: () => Promise.resolve([]), fetchMyTrades: (symbol, since, limit, params) => { mixedCalls.push([symbol, since, limit, params]); return Promise.resolve(mixedPages[mixedCalls.length - 1] ?? []) }, close: () => Promise.resolve() }
  const mixedFills = await createHyperliquidConnector({ createExchange: () => Promise.resolve(mixedClient) }).fetchAccountFillsHistory!('BTC', ADDRESS, { startTime: start, endTime: end })
  equal(`${mixedCalls.length}/${mixedCalls[0][0]}/${mixedCalls[1][0]}`, '2/undefined/undefined', 'a full all-coin page with fewer than 2000 BTC rows still requests the next page without a symbol filter')
  same(mixedCalls.map((call) => call[1]), [start, start + 4009], 'cursor advances to the newest raw all-coin fill time, not the newest BTC fill')
  const mixedIds = mixedFills.map((fill) => fill.tradeId)
  check(mixedFills.length === 601 && new Set(mixedIds).size === 601 && mixedFills.every((fill) => fill.venue === 'hyperliquid' && fill.symbol === 'BTC' && fill.address === ADDRESS), 'mixed-coin paging keeps all 600 first-page BTC fills plus the second-page BTC fill with no duplicates or foreign coins')
  same([mixedFills[0].tradeId, mixedFills[mixedFills.length - 1].tradeId, mixedIds.includes('m-btc-0'), mixedIds.includes('m-btc-at-end'), mixedIds.includes('m-btc-other-owner')], ['m-btc-0', 'm-btc-late', true, false, false], 'mixed-coin history dedupes by trade id and drops out-of-range or other-address fills')
  const emptyFirstCalls: unknown[][] = [], emptyFirstPage = Array.from({ length: 2000 }, (_, index) => ({ ...rawTrade, id: `e-eth-${index}`, symbol: 'ETH/USDC:USDC', timestamp: start + 1 + index }))
  const emptyFirstPages: readonly (readonly unknown[])[] = [emptyFirstPage, [{ ...rawTrade, id: 'e-btc', timestamp: start + 2500, address: ADDRESS }]]
  const emptyFirstClient: HyperliquidAccountFillsExchange = { watchMyTrades: () => Promise.resolve([]), fetchMyTrades: (symbol, since, limit, params) => { emptyFirstCalls.push([symbol, since, limit, params]); return Promise.resolve(emptyFirstPages[emptyFirstCalls.length - 1] ?? []) }, close: () => Promise.resolve() }
  const emptyFirstFills = await createHyperliquidConnector({ createExchange: () => Promise.resolve(emptyFirstClient) }).fetchAccountFillsHistory!('BTC', ADDRESS, { startTime: start, endTime: end })
  same([emptyFirstCalls.length, emptyFirstFills.length, emptyFirstFills[0]?.tradeId], [2, 1, 'e-btc'], 'a full all-coin page with no BTC rows still advances to the next page instead of ending history')
  const noFetch: HyperliquidAccountFillsExchange = { watchMyTrades: () => Promise.resolve([]) }
  equal(await reject(() => createHyperliquidConnector({ createExchange: () => Promise.resolve(noFetch) }).fetchAccountFillsHistory!('BTC', ADDRESS, { startTime: start, endTime: end })), 'CCXT fetchMyTrades is unavailable for hyperliquid.', 'Hyperliquid history reports a missing CCXT fetchMyTrades surface')
  const badResponse: HyperliquidAccountFillsExchange = { watchMyTrades: () => Promise.resolve([]), fetchMyTrades: async () => null as never }
  equal(await reject(() => createHyperliquidConnector({ createExchange: () => Promise.resolve(badResponse) }).fetchAccountFillsHistory!('BTC', ADDRESS, { startTime: start, endTime: end })), 'CCXT fetchMyTrades returned a non-array response.', 'Hyperliquid history rejects non-array CCXT responses')
  const failing: HyperliquidAccountFillsExchange = { watchMyTrades: () => Promise.resolve([]), fetchMyTrades: () => Promise.reject(new Error('hyperliquid history down')) }
  equal(await reject(() => createHyperliquidConnector({ createExchange: () => Promise.resolve(failing) }).fetchAccountFillsHistory!('BTC', ADDRESS, { startTime: start, endTime: end })), 'hyperliquid history down', 'Hyperliquid history propagates upstream failures')
}
await metadataAndNormalisationCheck(); await streamCheck(); await reconnectAndListenerCheck()
const accountFillsChecks = checks
await hyperliquidMarketMetadataCheck(); await hyperliquidMarketNormalisationCheck(); await hyperliquidCandleHistoryCheck(); await hyperliquidCandleOlderPageCheck()
await hyperliquidTradeStreamCheck(); await hyperliquidCandleStreamCheck(); await hyperliquidOrderBookStreamCheck(); await hyperliquidTeardownCheck()
await hyperliquidTradeReconnectCheck(); await hyperliquidCandleReconnectCheck(); await hyperliquidOrderBookReconnectCheck(); await hyperliquidOrderBookUnavailableCheck()
await hyperliquidTradesEngineSharingCheck(); await hyperliquidCandlesEngineSharingCheck(); await hyperliquidOrderBookEngineSharingCheck()
await accountFillsHistoryCheck()
console.log(`PASS: hyperliquid connector checks (${checks} assertions; ${accountFillsChecks} Account Fills assertions preserved)`)
