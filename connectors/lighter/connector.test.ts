// Deterministic Lighter BTCUSDT Trades, Order Book and Liquidations connector checks with mocked CCXT clients; no network or CCXT import.
import type { Liquidation, OrderBook, Trade } from '../../contracts/index.ts'
import { createLiquidationsEngine, createOrderBookEngine, createTradesEngine } from '../../engine/index.ts'
import {
  LIGHTER_ACCOUNT_FILLS_DATA, LIGHTER_AVAILABLE_DATA, LIGHTER_IDENTITY, LIGHTER_LIQUIDATIONS_DATA, LIGHTER_ORDER_BOOK_DATA,
  createLighterConnector, normaliseLighterLiquidation, normaliseLighterOrderBook, normaliseLighterTrade, type LighterAccountFillsExchange, type LighterMarketExchange,
} from './connector.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>((res) => { resolve = res }); return { promise, resolve } }

const T0 = 1_700_000_000_000
const rawTrade = { symbol: 'BTC/USDC:USDC', timestamp: T0, price: '42000.5', amount: '0.25', side: 'buy', id: 42 }
const rawTradeNext = { ...rawTrade, timestamp: T0 + 100, price: '42100', amount: '0.1', side: 'sell', id: '43' }
const expectedTrade: Trade = { timestamp: T0, venue: 'lighter', symbol: 'BTCUSDT', price: 42_000.5, quantity: 0.25, side: 'buy', tradeId: '42' }
const expectedTradeNext: Trade = { ...expectedTrade, timestamp: T0 + 100, price: 42_100, quantity: 0.1, side: 'sell', tradeId: '43' }
const rawBook = { symbol: 'BTC/USDC:USDC', timestamp: T0, bids: [[42_000.5, 1.25], ['42000', '2']], asks: [[42_001, 0.5]] }
const expectedBook: OrderBook = { timestamp: T0, venue: 'lighter', symbol: 'BTCUSDT', bids: [{ price: 42_000.5, quantity: 1.25 }, { price: 42_000, quantity: 2 }], asks: [{ price: 42_001, quantity: 0.5 }] }
const rawBookNext = { ...rawBook, timestamp: T0 + 100, bids: [[42_001, 1]], asks: [] }
const expectedBookNext: OrderBook = { ...expectedBook, timestamp: T0 + 100, bids: [{ price: 42_001, quantity: 1 }], asks: [] }
const rawLiquidation = { symbol: 'BTC/USDC:USDC', timestamp: T0, price: 42_000.5, baseValue: 0.25, quoteValue: 10_500.125, side: 'sell' }
const rawLiquidationNext = { ...rawLiquidation, timestamp: T0 + 100, side: 'buy', price: '41900', baseValue: '1', quoteValue: '41900' }
const expectedLiquidation: Liquidation = { timestamp: T0, venue: 'lighter', symbol: 'BTCUSDT', side: 'long', price: 42_000.5, quantity: 0.25, notional: 10_500.125 }
const expectedLiquidationNext: Liquidation = { ...expectedLiquidation, timestamp: T0 + 100, side: 'short', price: 41_900, quantity: 1, notional: 41_900 }

type Step = { type: 'value'; value: unknown } | { type: 'error'; error: unknown } | { type: 'pending' }
function fakeExchange(steps: readonly Step[] = [], unwatchGate?: () => Promise<unknown> | unknown, options: { omitUnWatchTrades?: boolean; omitUnWatchLiquidations?: boolean } = {}) {
  const watched: string[] = [], unwatched: string[] = [], pending: Array<(value: unknown) => void> = []
  let watchCalls = 0, closeCalls = 0
  const next = (kind: string, symbol: string): Promise<unknown> => {
    watched.push(`${kind}:${symbol}`)
    const step = steps[watchCalls]; watchCalls += 1
    if (step?.type === 'value') return Promise.resolve(step.value)
    if (step?.type === 'error') return Promise.reject(step.error)
    return new Promise<unknown>((resolve) => { pending.push(resolve) })
  }
  const unsub = (kind: string, symbol: string): Promise<unknown> => {
    unwatched.push(`${kind}:${symbol}`)
    return Promise.resolve(unwatchGate ? unwatchGate() : undefined)
  }
  const client: LighterMarketExchange = {
    watchTrades(symbol) { return next('trades', symbol) as Promise<readonly unknown[]> },
    ...(options.omitUnWatchTrades ? {} : { unWatchTrades(symbol: string) { return unsub('trades', symbol) } }),
    watchOrderBook(symbol) { return next('book', symbol) },
    unWatchOrderBook(symbol) { return unsub('book', symbol) },
    watchLiquidations(symbol) { return next('liquidations', symbol) as Promise<readonly unknown[]> },
    ...(options.omitUnWatchLiquidations ? {} : { unWatchLiquidations(symbol: string) { return unsub('liquidations', symbol) } }),
    close() { closeCalls += 1; for (const resolve of pending.splice(0)) resolve(undefined); return Promise.resolve() },
  }
  return { client, watched, unwatched, get closeCalls() { return closeCalls } }
}

async function metadataAndNormalisationCheck(): Promise<void> {
  let created = 0
  const connector = createLighterConnector({ createExchange: () => { created += 1; return Promise.reject(new Error('unexpected')) }, createMarketExchange: () => { created += 1; return Promise.reject(new Error('unexpected')) } })
  check(connector.identity === LIGHTER_IDENTITY, 'identity is the stable module identity')
  same(connector.identity, { id: 'lighter', displayName: 'Lighter', version: '0.1.0', author: '0xViz' }, 'identity matches the registry metadata record')
  check(connector.availableData === LIGHTER_AVAILABLE_DATA, 'availableData exposes the declared Trades capability')
  same(connector.availableData, [{ dataType: 'trades', instruments: ['BTCUSDT'] }], 'Trades capability declares BTCUSDT')
  check(connector.orderBookAvailableData === LIGHTER_ORDER_BOOK_DATA && connector.liquidationAvailableData === LIGHTER_LIQUIDATIONS_DATA, 'Order Book and Liquidations capabilities expose declared records')
  same(connector.orderBookAvailableData, [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }], 'Order Book capability declares BTCUSDT')
  same(connector.liquidationAvailableData, [{ dataType: 'liquidations', instruments: ['BTCUSDT'] }], 'Liquidations capability declares BTCUSDT')
  check(connector.accountFillsAvailableData === LIGHTER_ACCOUNT_FILLS_DATA, 'Account Fills capability is preserved')
  same(connector.accountFillsAvailableData, [{ dataType: 'accountFills', instruments: ['BTC'] }], 'Account Fills capability still declares BTC')
  equal(created, 0, 'creating the connector does not start CCXT')
  let rejected = 0, instrumentError = ''
  try { connector.subscribeTrades('ETHUSDT', { onTrade() {} }) } catch (error) { rejected += 1; instrumentError = messageOf(error) }
  try { connector.subscribeOrderBook('BTC', { onOrderBook() {} }) } catch { rejected += 1 }
  try { connector.subscribeLiquidations('BTC', { onLiquidation() {} }) } catch { rejected += 1 }
  equal(rejected, 3, 'market subscriptions reject undeclared instruments synchronously')
  equal(instrumentError, 'Unsupported instrument "ETHUSDT" for lighter.', 'unsupported instrument error names the connector')
  equal(created, 0, 'rejected subscriptions do not create a CCXT client')

  same(normaliseLighterTrade(rawTrade, 'BTCUSDT'), expectedTrade, 'CCXT trade on BTC/USDC:USDC maps to the #16 Trade contract for declared BTCUSDT')
  same(normaliseLighterTrade(rawTradeNext, 'BTCUSDT'), expectedTradeNext, 'numeric strings and string ids normalise')
  equal(normaliseLighterTrade(rawTrade, 'ETHUSDT'), null, 'trade normaliser rejects an undeclared instrument')
  const malformedTrades: unknown[] = [null, 'text', {}, { ...rawTrade, symbol: 'BTC/USDT:USDT' }, { ...rawTrade, timestamp: -1 }, { ...rawTrade, timestamp: 1.5 }, { ...rawTrade, price: 0 }, { ...rawTrade, price: 'abc' }, { ...rawTrade, amount: -1 }, { ...rawTrade, side: 'BUY' }, { ...rawTrade, side: undefined }, { ...rawTrade, id: '' }, { ...rawTrade, id: 1.5 }]
  for (const raw of malformedTrades) equal(normaliseLighterTrade(raw, 'BTCUSDT'), null, 'malformed or wrong-symbol trades are dropped')

  same(normaliseLighterOrderBook(rawBook, 'BTCUSDT'), expectedBook, 'CCXT full order book snapshot maps to the #33 OrderBook contract for declared BTCUSDT')
  same(normaliseLighterOrderBook(rawBookNext, 'BTCUSDT'), expectedBookNext, 'empty asks and numeric strings normalise')
  equal(normaliseLighterOrderBook(rawBook, 'ETHUSDT'), null, 'order book normaliser rejects an undeclared instrument')
  const malformedBooks: unknown[] = [null, 'text', {}, { ...rawBook, symbol: 'BTC/USDT:USDT' }, { ...rawBook, timestamp: -1 }, { ...rawBook, timestamp: 1.5 }, { ...rawBook, bids: 'none' }, { ...rawBook, asks: undefined }, { ...rawBook, bids: [[42_000]] }, { ...rawBook, bids: [['abc', 1]] }, { ...rawBook, asks: [[42_000, 0]] }, { ...rawBook, asks: [[42_000, 1], null] }, { ...rawBook, bids: [[-42_000, 1]] }]
  for (const raw of malformedBooks) equal(normaliseLighterOrderBook(raw, 'BTCUSDT'), null, 'malformed order book snapshots are dropped')

  same(normaliseLighterLiquidation(rawLiquidation, 'BTCUSDT'), expectedLiquidation, 'CCXT liquidation maps to the #35 Liquidations contract with liquidated position side')
  same(normaliseLighterLiquidation({ ...rawLiquidation, quoteValue: undefined }, 'BTCUSDT'), expectedLiquidation, 'missing quoteValue derives notional from price and base quantity')
  same(normaliseLighterLiquidation(rawLiquidationNext, 'BTCUSDT'), expectedLiquidationNext, 'buy forced orders map to short liquidations and numeric strings normalise')
  equal(normaliseLighterLiquidation(rawLiquidation, 'ETHUSDT'), null, 'liquidation normaliser rejects an undeclared instrument')
  const malformedLiquidations: unknown[] = [null, 'text', {}, { ...rawLiquidation, symbol: 'BTC/USDT:USDT' }, { ...rawLiquidation, timestamp: -1 }, { ...rawLiquidation, timestamp: 1.5 }, { ...rawLiquidation, side: 'SELL' }, { ...rawLiquidation, side: undefined }, { ...rawLiquidation, price: 0 }, { ...rawLiquidation, price: 'abc' }, { ...rawLiquidation, baseValue: -1 }, { ...rawLiquidation, baseValue: '' }, { ...rawLiquidation, quoteValue: 0 }, { ...rawLiquidation, quoteValue: 'abc' }]
  for (const raw of malformedLiquidations) equal(normaliseLighterLiquidation(raw, 'BTCUSDT'), null, 'malformed liquidations are dropped')
}

async function streamCheck(): Promise<void> {
  {
    const fake = fakeExchange([{ type: 'value', value: [null, 'bad', rawTrade, rawTradeNext] }, { type: 'pending' }]), delivered: Trade[] = [], gotBoth = deferred<void>()
    const subscription = createLighterConnector({ createMarketExchange: () => Promise.resolve(fake.client), reconnectDelayMs: () => 0 }).subscribeTrades('BTCUSDT', { onTrade(trade) { delivered.push(trade); if (delivered.length === 2) gotBoth.resolve() } })
    await gotBoth.promise
    equal(fake.watched[0], 'trades:BTC/USDC:USDC', 'watchTrades watches the unified Lighter BTC/USDC:USDC perpetual for declared BTCUSDT')
    same(delivered, [expectedTrade, expectedTradeNext], 'valid trades normalise in arrival order and malformed entries are dropped')
    subscription.unsubscribe(); subscription.unsubscribe(); await tick()
    same(fake.unwatched, ['trades:BTC/USDC:USDC'], 'idempotent unsubscribe sends one CCXT unWatchTrades'); equal(fake.closeCalls, 1, 'unsubscribe closes the CCXT client once'); equal(delivered.length, 2, 'late trades after unsubscribe are not delivered')
  }
  {
    const fake = fakeExchange([{ type: 'value', value: null }, { type: 'value', value: rawBook }, { type: 'value', value: rawBookNext }, { type: 'pending' }]), delivered: OrderBook[] = [], gotBoth = deferred<void>()
    const subscription = createLighterConnector({ createMarketExchange: () => Promise.resolve(fake.client), reconnectDelayMs: () => 0 }).subscribeOrderBook('BTCUSDT', { onOrderBook(book) { delivered.push(book); if (delivered.length === 2) gotBoth.resolve() } })
    await gotBoth.promise
    equal(`${fake.watched[0]}/${new Set(fake.watched).size}`, 'book:BTC/USDC:USDC/1', 'watchOrderBook watches the unified Lighter BTC/USDC:USDC perpetual for declared BTCUSDT')
    same(delivered, [expectedBook, expectedBookNext], 'full order book snapshots normalise in arrival order and malformed books are dropped')
    subscription.unsubscribe(); await tick()
    same(fake.unwatched, ['book:BTC/USDC:USDC'], 'unsubscribe sends CCXT unWatchOrderBook'); equal(fake.closeCalls, 1, 'order book unsubscribe closes the CCXT client once')
  }
  {
    const fake = fakeExchange([{ type: 'value', value: [rawLiquidation, null, rawLiquidationNext] }, { type: 'pending' }]), delivered: Liquidation[] = [], gotBoth = deferred<void>()
    const subscription = createLighterConnector({ createMarketExchange: () => Promise.resolve(fake.client), reconnectDelayMs: () => 0 }).subscribeLiquidations('BTCUSDT', { onLiquidation(liquidation) { delivered.push(liquidation); if (delivered.length === 2) gotBoth.resolve() } })
    await gotBoth.promise
    equal(`${fake.watched[0]}/${new Set(fake.watched).size}`, 'liquidations:BTC/USDC:USDC/1', 'watchLiquidations watches the unified Lighter BTC/USDC:USDC perpetual for declared BTCUSDT')
    same(delivered, [expectedLiquidation, expectedLiquidationNext], 'valid liquidations normalise in arrival order and malformed events are dropped')
    subscription.unsubscribe(); subscription.unsubscribe(); await tick()
    same(fake.unwatched, ['liquidations:BTC/USDC:USDC'], 'idempotent liquidation unsubscribe sends one unWatchLiquidations'); equal(fake.closeCalls, 1, 'liquidation unsubscribe closes the CCXT client once')
  }
}

async function lifecycleCheck(): Promise<void> {
  {
    const boom = new Error('lighter socket failed'), failed = fakeExchange([{ type: 'error', error: boom }]), recovered = fakeExchange([{ type: 'value', value: [rawTrade] }, { type: 'pending' }]), errors: unknown[] = [], received: Trade[] = [], gotTrade = deferred<void>()
    let factoryCalls = 0
    const subscription = createLighterConnector({ createMarketExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? failed.client : recovered.client) }, reconnectDelayMs: () => 0 }).subscribeTrades('BTCUSDT', { onTrade(trade) { received.push(trade); gotTrade.resolve() }, onError(error) { errors.push(error); throw new Error('onError failure must not break reconnect') } })
    await gotTrade.promise
    equal(`${factoryCalls}/${failed.closeCalls}`, '2/1', 'transport error closes the failed client and recreates the market exchange')
    same(errors, [boom], 'transport error is reported once through isolated onError'); same(received, [expectedTrade], 'trades resume after reconnect')
    subscription.unsubscribe(); await tick()
    same(recovered.unwatched, ['trades:BTC/USDC:USDC'], 'unsubscribe releases the reconnected stream'); equal(`${recovered.closeCalls}/${errors.length}`, '1/1', 'reconnected client closes once and adds no error')
  }
  {
    const listenerError = new Error('liquidation listener failed'), fake = fakeExchange([{ type: 'value', value: [rawLiquidation, rawLiquidationNext] }, { type: 'pending' }]), errors: unknown[] = [], received: Liquidation[] = [], gotSecond = deferred<void>()
    const subscription = createLighterConnector({ createMarketExchange: () => Promise.resolve(fake.client), reconnectDelayMs: () => 0 }).subscribeLiquidations('BTCUSDT', { onLiquidation(liquidation) { received.push(liquidation); if (received.length === 1) throw listenerError; gotSecond.resolve() }, onError(error) { errors.push(error) } })
    await gotSecond.promise
    equal(received.length, 2, 'stream continues after an onLiquidation listener throws'); equal(errors[0], listenerError, 'listener exception is isolated and reported through onError')
    subscription.unsubscribe(); await tick()
  }
  {
    const gate = deferred<void>(), fake = fakeExchange([{ type: 'value', value: rawBook }, { type: 'pending' }], () => gate.promise), delivered: OrderBook[] = [], gotBook = deferred<void>()
    const subscription = createLighterConnector({ createMarketExchange: () => Promise.resolve(fake.client), reconnectDelayMs: () => 0 }).subscribeOrderBook('BTCUSDT', { onOrderBook(book) { delivered.push(book); gotBook.resolve() } })
    await gotBook.promise
    subscription.unsubscribe(); subscription.unsubscribe()
    same(fake.unwatched, ['book:BTC/USDC:USDC'], 'unsubscribe starts unWatchOrderBook synchronously'); equal(fake.closeCalls, 0, 'close waits for unWatch to settle before closing')
    gate.resolve(); await tick()
    equal(fake.closeCalls, 1, 'close runs once after unWatch settles'); same(delivered, [expectedBook], 'no order book is delivered after unsubscribe')
  }
  {
    const gate = deferred<void>(), fake = fakeExchange([{ type: 'value', value: [rawLiquidation] }, { type: 'pending' }], () => gate.promise, { omitUnWatchLiquidations: true }), delivered: Liquidation[] = [], gotLiquidation = deferred<void>()
    const subscription = createLighterConnector({ createMarketExchange: () => Promise.resolve(fake.client), reconnectDelayMs: () => 0 }).subscribeLiquidations('BTCUSDT', { onLiquidation(liquidation) { delivered.push(liquidation); gotLiquidation.resolve() } })
    await gotLiquidation.promise
    subscription.unsubscribe(); subscription.unsubscribe()
    same(fake.unwatched, ['trades:BTC/USDC:USDC'], 'Liquidations teardown falls back to unWatchTrades when unWatchLiquidations is absent'); equal(fake.closeCalls, 0, 'fallback close waits for unWatchTrades to settle')
    gate.resolve(); await tick()
    equal(fake.closeCalls, 1, 'fallback teardown closes the client once after unWatchTrades settles'); same(delivered, [expectedLiquidation], 'liquidation is delivered before fallback teardown')
  }
  {
    const fake = fakeExchange([{ type: 'value', value: [rawLiquidation] }, { type: 'pending' }], undefined, { omitUnWatchLiquidations: true, omitUnWatchTrades: true }), delivered: Liquidation[] = [], gotLiquidation = deferred<void>()
    const subscription = createLighterConnector({ createMarketExchange: () => Promise.resolve(fake.client), reconnectDelayMs: () => 0 }).subscribeLiquidations('BTCUSDT', { onLiquidation(liquidation) { delivered.push(liquidation); gotLiquidation.resolve() } })
    await gotLiquidation.promise
    subscription.unsubscribe(); await tick()
    same(fake.unwatched, [], 'Liquidations teardown skips unWatch when neither unWatchLiquidations nor unWatchTrades exists'); same(delivered, [expectedLiquidation], 'liquidation is delivered when no unWatch method exists'); equal(fake.closeCalls, 1, 'client still closes once when no unWatch method exists')
  }
}

async function selfUnsubscriptionCheck(): Promise<void> {
  {
    const fake = fakeExchange([{ type: 'value', value: [rawTrade, rawTradeNext] }, { type: 'pending' }]), delivered: Trade[] = [], first = deferred<void>()
    const subscription = createLighterConnector({ createMarketExchange: () => Promise.resolve(fake.client), reconnectDelayMs: () => 0 }).subscribeTrades('BTCUSDT', { onTrade(trade) { delivered.push(trade); subscription.unsubscribe(); first.resolve() } })
    await first.promise; await tick(); await tick()
    same(delivered, [expectedTrade], 'unsubscribing inside onTrade stops delivery of the second trade in the same batch')
    same(fake.unwatched, ['trades:BTC/USDC:USDC'], 'self-unsubscription sends one unWatchTrades')
    equal(fake.closeCalls, 1, 'self-unsubscription closes the Trades client once')
    subscription.unsubscribe(); await tick()
    same(fake.unwatched, ['trades:BTC/USDC:USDC'], 'repeated unsubscribe after self-unsubscription sends no second unWatchTrades'); equal(fake.closeCalls, 1, 'repeated unsubscribe after self-unsubscription does not close again')
  }
  {
    const fake = fakeExchange([{ type: 'value', value: [rawLiquidation, rawLiquidationNext] }, { type: 'pending' }]), delivered: Liquidation[] = [], first = deferred<void>()
    const subscription = createLighterConnector({ createMarketExchange: () => Promise.resolve(fake.client), reconnectDelayMs: () => 0 }).subscribeLiquidations('BTCUSDT', { onLiquidation(liquidation) { delivered.push(liquidation); subscription.unsubscribe(); first.resolve() } })
    await first.promise; await tick(); await tick()
    same(delivered, [expectedLiquidation], 'unsubscribing inside onLiquidation stops delivery of the second liquidation in the same batch')
    same(fake.unwatched, ['liquidations:BTC/USDC:USDC'], 'self-unsubscription sends one unWatchLiquidations')
    equal(fake.closeCalls, 1, 'self-unsubscription closes the Liquidations client once')
    subscription.unsubscribe(); await tick()
    same(fake.unwatched, ['liquidations:BTC/USDC:USDC'], 'repeated unsubscribe after self-unsubscription sends no second unWatchLiquidations'); equal(fake.closeCalls, 1, 'repeated unsubscribe after self-unsubscription does not close Liquidations again')
  }
}

async function engineSharingCheck(): Promise<void> {
  {
    let factories = 0
    const fake = fakeExchange([{ type: 'value', value: [rawTrade] }, { type: 'pending' }]), first: Trade[] = [], second: Trade[] = [], gotBoth = deferred<void>()
    const connector = createLighterConnector({ createMarketExchange: () => { factories += 1; return Promise.resolve(fake.client) } }), engine = createTradesEngine([connector]), request = { connectorId: 'lighter', dataType: 'trades' as const, instrument: 'BTCUSDT' }
    const firstSub = engine.subscribeTrades(request, { onTrade(trade) { first.push(trade); if (first.length + second.length >= 2) gotBoth.resolve() } })
    const secondSub = engine.subscribeTrades(request, { onTrade(trade) { second.push(trade); if (first.length + second.length >= 2) gotBoth.resolve() } })
    await gotBoth.promise
    equal(factories, 1, 'Trades engine shares one Lighter upstream per key'); same([first, second], [[expectedTrade], [expectedTrade]], 'both Trades consumers receive normalised Lighter trades')
    firstSub.unsubscribe(); equal(fake.closeCalls, 0, 'releasing one Trades consumer keeps the shared upstream active')
    secondSub.unsubscribe(); await tick(); same(fake.unwatched, ['trades:BTC/USDC:USDC'], 'last Trades consumer releases unWatchTrades'); equal(fake.closeCalls, 1, 'last Trades consumer closes the shared client once')
  }
  {
    let factories = 0
    const fake = fakeExchange([{ type: 'value', value: rawBook }, { type: 'pending' }]), first: OrderBook[] = [], second: OrderBook[] = [], gotBoth = deferred<void>()
    const connector = createLighterConnector({ createMarketExchange: () => { factories += 1; return Promise.resolve(fake.client) } }), engine = createOrderBookEngine([connector]), request = { connectorId: 'lighter', dataType: 'orderBook' as const, instrument: 'BTCUSDT' }
    const firstSub = engine.subscribeOrderBook(request, { onOrderBook(book) { first.push(book); if (first.length + second.length >= 2) gotBoth.resolve() } })
    const secondSub = engine.subscribeOrderBook(request, { onOrderBook(book) { second.push(book); if (first.length + second.length >= 2) gotBoth.resolve() } })
    await gotBoth.promise
    equal(factories, 1, 'Order Book engine shares one Lighter upstream per key'); same([first, second], [[expectedBook], [expectedBook]], 'both Order Book consumers receive normalised Lighter snapshots')
    firstSub.unsubscribe(); equal(fake.closeCalls, 0, 'releasing one Order Book consumer keeps the shared upstream active')
    secondSub.unsubscribe(); await tick(); same(fake.unwatched, ['book:BTC/USDC:USDC'], 'last Order Book consumer releases unWatchOrderBook'); equal(fake.closeCalls, 1, 'last Order Book consumer closes the shared client once')
  }
  {
    let factories = 0
    const fake = fakeExchange([{ type: 'value', value: [rawLiquidation] }, { type: 'pending' }]), first: Liquidation[] = [], second: Liquidation[] = [], gotBoth = deferred<void>()
    const connector = createLighterConnector({ createMarketExchange: () => { factories += 1; return Promise.resolve(fake.client) } }), engine = createLiquidationsEngine([connector]), request = { connectorId: 'lighter', dataType: 'liquidations' as const, instrument: 'BTCUSDT' }
    const firstSub = engine.subscribeLiquidations(request, { onLiquidation(liquidation) { first.push(liquidation); if (first.length + second.length >= 2) gotBoth.resolve() } })
    const secondSub = engine.subscribeLiquidations(request, { onLiquidation(liquidation) { second.push(liquidation); if (first.length + second.length >= 2) gotBoth.resolve() } })
    await gotBoth.promise
    equal(factories, 1, 'Liquidations engine shares one Lighter upstream per key'); same([first, second], [[expectedLiquidation], [expectedLiquidation]], 'both Liquidations consumers receive normalised Lighter events')
    firstSub.unsubscribe(); equal(fake.closeCalls, 0, 'releasing one Liquidations consumer keeps the shared upstream active')
    secondSub.unsubscribe(); await tick(); same(fake.unwatched, ['liquidations:BTC/USDC:USDC'], 'last Liquidations consumer releases unWatchLiquidations'); equal(fake.closeCalls, 1, 'last Liquidations consumer closes the shared client once')
  }
}

async function accountFillsHistoryCheck(): Promise<void> {
  const reject = async (run: () => Promise<unknown>): Promise<string> => { try { await run(); return 'resolved' } catch (error) { return messageOf(error) } }
  const ADDRESS = '0x000000000000000000000000000000000000dEaD', start = T0, end = T0 + 5000, offline = createLighterConnector({ createExchange: () => { throw new Error('unexpected network') } })
  equal(await reject(() => offline.fetchAccountFillsHistory!('ETH', ADDRESS, { startTime: start, endTime: end })), 'Unsupported instrument "ETH" for lighter.', 'Lighter history rejects undeclared instruments before network access')
  equal(await reject(() => offline.fetchAccountFillsHistory!('BTC', `0x${'1'.repeat(64)}`, { startTime: start, endTime: end })), 'Invalid public wallet address for lighter; read-only public addresses only.', 'Lighter history rejects private keys and malformed addresses before network access')
  equal(await reject(() => offline.fetchAccountFillsHistory!('BTC', ADDRESS, { startTime: start, endTime: start })), 'Invalid Account Fills history range for lighter.', 'Lighter history rejects reversed or empty ranges before network access')
  const rawFill = { ...rawTrade, info: undefined }, calls: unknown[][] = [], page1 = [{ ...rawFill, id: 'l2', timestamp: start + 200, info: {} }, { ...rawFill, id: 'l1', timestamp: start + 500, info: { next_cursor: 'c2' } }], page2 = [{ ...rawFill, id: 'l1', timestamp: start + 500 }, { ...rawFill, id: 'l3', timestamp: start + 900, side: 'sell' }, { ...rawFill, id: 'other', timestamp: start + 700, address: `0x${'1'.repeat(40)}` }, { ...rawFill, id: 'early', timestamp: start - 1 }, { ...rawFill, id: 'late', timestamp: end }]
  const pages: readonly (readonly unknown[])[] = [page1, page2]
  let closed = 0
  const client: LighterAccountFillsExchange = { watchMyTrades: () => Promise.resolve([]), fetchMyTrades: (symbol, since, limit, params) => { calls.push([symbol, since, limit, params]); return Promise.resolve(pages[calls.length - 1] ?? []) }, close: () => { closed += 1; return Promise.resolve() } }
  const connector = createLighterConnector({ createExchange: (address) => { equal(address, ADDRESS, 'Lighter history forwards the trimmed public address to the lazy CCXT client'); return Promise.resolve(client) } })
  const fills = await connector.fetchAccountFillsHistory!('BTC', ` ${ADDRESS} `, { startTime: start, endTime: end })
  same(calls, [['BTC/USDC:USDC', start, 100, { until: end }], ['BTC/USDC:USDC', start, 100, { until: end, cursor: 'c2' }]], 'Lighter history requests the public trades page with an exclusive until bound and follows the trade info next_cursor')
  same([fills.length, fills[0], fills[fills.length - 1]], [3, { timestamp: start + 200, venue: 'lighter', address: ADDRESS, symbol: 'BTC', price: 42_000.5, quantity: 0.25, side: 'buy', tradeId: 'l2' }, { timestamp: start + 900, venue: 'lighter', address: ADDRESS, symbol: 'BTC', price: 42_000.5, quantity: 0.25, side: 'sell', tradeId: 'l3' }], 'Lighter history normalises, sorts, dedupes and drops out-of-range or other-address fills')
  equal(closed, 1, 'Lighter history closes the lazy client exactly once')
  const noFetch: LighterAccountFillsExchange = { watchMyTrades: () => Promise.resolve([]) }
  equal(await reject(() => createLighterConnector({ createExchange: () => Promise.resolve(noFetch) }).fetchAccountFillsHistory!('BTC', ADDRESS, { startTime: start, endTime: end })), 'CCXT fetchMyTrades is unavailable for lighter.', 'Lighter history reports a missing CCXT fetchMyTrades surface')
  const badResponse: LighterAccountFillsExchange = { watchMyTrades: () => Promise.resolve([]), fetchMyTrades: async () => null as never }
  equal(await reject(() => createLighterConnector({ createExchange: () => Promise.resolve(badResponse) }).fetchAccountFillsHistory!('BTC', ADDRESS, { startTime: start, endTime: end })), 'CCXT fetchMyTrades returned a non-array response.', 'Lighter history rejects non-array CCXT responses')
  const failing: LighterAccountFillsExchange = { watchMyTrades: () => Promise.resolve([]), fetchMyTrades: () => Promise.reject(new Error('lighter history down')) }
  equal(await reject(() => createLighterConnector({ createExchange: () => Promise.resolve(failing) }).fetchAccountFillsHistory!('BTC', ADDRESS, { startTime: start, endTime: end })), 'lighter history down', 'Lighter history propagates upstream failures')
}
await metadataAndNormalisationCheck(); await streamCheck(); await lifecycleCheck(); await selfUnsubscriptionCheck(); await engineSharingCheck(); await accountFillsHistoryCheck()
console.log(`PASS: lighter connector checks (${checks} assertions)`)
