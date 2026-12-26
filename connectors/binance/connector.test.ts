// Deterministic Binance USD-M Trades and Candles connector checks with a mocked CCXT client; no network or CCXT import.
import type { Candle, FundingRate, Liquidation, OpenInterest, OrderBook, Timeframe, Trade } from '../../contracts/index.ts'
import { TIMEFRAMES } from '../../contracts/index.ts'
import type { BinanceUsdmExchange } from './connector.ts'
import {
  BINANCE_USDM_AVAILABLE_DATA,
  BINANCE_USDM_EXTENDED_AVAILABLE_DATA,
  BINANCE_USDM_IDENTITY,
  BINANCE_USDM_LIQUIDATIONS_DATA,
  BINANCE_USDM_ORDER_BOOK_DATA,
  createBinanceUsdmConnector,
  createBinanceUsdmTradesConnector,
  normaliseCcxtCandle,
  normaliseCcxtFundingRate,
  normaliseCcxtLiquidation,
  normaliseCcxtOpenInterest,
  normaliseCcxtOrderBook,
  normaliseCcxtTrade,
} from './connector.ts'

let checks = 0

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
function equal(actual: unknown, expected: unknown, message: string): void {
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
}
const same = (actual: unknown, expected: unknown, message: string): void =>
  equal(JSON.stringify(actual), JSON.stringify(expected), message)

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => { resolve = res })
  return { promise, resolve }
}
type Step =
  | { type: 'trades'; trades: readonly unknown[] }
  | { type: 'error'; error: unknown }
  | { type: 'pending' }

function fakeExchange(steps: readonly Step[] = []) {
  const symbols: string[] = []
  const unwatchSymbols: string[] = []
  const pending: Array<{ resolve: (trades: readonly unknown[]) => void }> = []
  let watchCalls = 0
  let closeCalls = 0
  const client: BinanceUsdmExchange = {
    watchTrades(symbol: string) {
      symbols.push(symbol)
      const step = watchCalls < steps.length ? steps[watchCalls] : undefined
      watchCalls += 1
      if (step?.type === 'trades') return Promise.resolve(step.trades)
      if (step?.type === 'error') return Promise.reject(step.error)
      return new Promise<readonly unknown[]>((resolve) => { pending.push({ resolve }) })
    },
    unWatchTrades(symbol: string) { unwatchSymbols.push(symbol); return Promise.resolve() },
    fetchOHLCV() { return Promise.resolve([]) },
    watchOHLCV() { return Promise.resolve([]) },
    close() {
      closeCalls += 1
      for (const item of pending.splice(0)) item.resolve([])
      return Promise.resolve()
    },
  }
  return { client, symbols, unwatchSymbols, get closeCalls() { return closeCalls } }
}

const buyTrade = {
  info: { e: 'trade', s: 'BTCUSDT', t: 8578984022, p: '48586.80', q: '0.003', T: 1798119181786, m: false },
  timestamp: 1798119181786, datetime: '2026-12-24T13:33:01.786Z', symbol: 'BTC/USDT:USDT',
  id: '8578984022', side: 'buy', price: 48586.8, amount: 0.003,
}
const sellTrade = { ...buyTrade, timestamp: 1798119181900, id: 8578984023, side: 'sell', price: '48500.5', amount: '0.01' }
const expectedBuy: Trade = { timestamp: 1798119181786, venue: 'binance-usdm', symbol: 'BTCUSDT', price: 48586.8, quantity: 0.003, side: 'buy', tradeId: '8578984022' }
const expectedSell: Trade = { timestamp: 1798119181900, venue: 'binance-usdm', symbol: 'BTCUSDT', price: 48500.5, quantity: 0.01, side: 'sell', tradeId: '8578984023' }

const fakeOptions = (client: BinanceUsdmExchange) => ({ createExchange: () => Promise.resolve(client), reconnectDelayMs: () => 0 })
async function metadataCheck(): Promise<void> {
  let created = false
  const connector = createBinanceUsdmTradesConnector({
    createExchange: () => { created = true; return Promise.reject(new Error('unexpected')) },
  })
  equal(connector.identity.id, 'binance-usdm', 'identity.id matches the registry record')
  equal(connector.identity.displayName, 'Binance USD-M', 'identity.displayName')
  equal(connector.identity.version, '0.1.0', 'identity.version')
  equal(connector.identity.author, '0xViz', 'identity.author')
  check(connector.identity === BINANCE_USDM_IDENTITY, 'identity is the stable module identity')
  same(
    connector.availableData,
    [{ dataType: 'trades', instruments: ['BTCUSDT'] }, { dataType: 'candles', instruments: ['BTCUSDT'] }],
    'availableData declares BTCUSDT trades and candles',
  )
  check(connector.availableData === BINANCE_USDM_AVAILABLE_DATA, 'availableData exposes the declared capability')
  check(connector.orderBookAvailableData === BINANCE_USDM_ORDER_BOOK_DATA, 'orderBookAvailableData exposes the declared Order Book capability')
  equal(created, false, 'creating the connector does not start CCXT')
  let rejected = false
  try { connector.subscribeTrades('ETHUSDT', { onTrade() {} }) } catch { rejected = true }
  check(rejected, 'unsupported instrument is rejected synchronously')
}
async function normalisationCheck(): Promise<void> {
  const fake = fakeExchange([{ type: 'trades', trades: [buyTrade, sellTrade] }])
  const delivered: Trade[] = []
  const errors: unknown[] = []
  const both = deferred<void>()
  const subscription = createBinanceUsdmTradesConnector(fakeOptions(fake.client)).subscribeTrades('BTCUSDT', {
    onTrade(trade) { delivered.push(trade); if (delivered.length === 2) both.resolve() },
    onError(error) { errors.push(error) },
  })
  await both.promise
  equal(fake.symbols[0], 'BTC/USDT:USDT', 'watchTrades uses the USD-M BTCUSDT perpetual symbol')
  equal(delivered.length, 2, 'both valid trades delivered in arrival order')
  same(delivered[0], expectedBuy, 'CCXT trade maps to the Trade contract')
  same(delivered[1], expectedSell, 'numeric-string price/amount and numeric id normalise')
  equal(errors.length, 0, 'normal stream produces no errors')
  equal(fake.unwatchSymbols.length, 0, 'subscription stays open before unsubscribe')
  subscription.unsubscribe()
  await tick()
  same(fake.unwatchSymbols, ['BTC/USDT:USDT'], 'unsubscribe sends CCXT unWatchTrades')
  equal(fake.closeCalls, 1, 'unsubscribe closes the CCXT client socket')
  equal(errors.length, 0, 'socket teardown does not surface an error')
}
async function malformedCheck(): Promise<void> {
  same(normaliseCcxtTrade(buyTrade, 'BTCUSDT'), expectedBuy, 'pure normaliser maps a valid trade')
  equal(normaliseCcxtTrade(buyTrade, 'ETHUSDT'), null, 'normaliser rejects an undeclared instrument')
  const malformed: unknown[] = [
    null, 'text', {},
    { ...buyTrade, timestamp: Number.NaN }, { ...buyTrade, timestamp: -1 }, { ...buyTrade, timestamp: 1.5 },
    { ...buyTrade, price: 0 }, { ...buyTrade, price: 'abc' }, { ...buyTrade, amount: -0.1 },
    { ...buyTrade, side: 'BUY' }, { ...buyTrade, side: undefined },
    { ...buyTrade, id: '' }, { ...buyTrade, id: 1.5 }, { ...buyTrade, symbol: 'ETH/USDT:USDT' },
  ]
  const fake = fakeExchange([{ type: 'trades', trades: [...malformed, buyTrade] }])
  const delivered: Trade[] = []
  const errors: unknown[] = []
  const gotValid = deferred<void>()
  const subscription = createBinanceUsdmTradesConnector(fakeOptions(fake.client)).subscribeTrades('BTCUSDT', {
    onTrade(trade) { delivered.push(trade); gotValid.resolve() },
    onError(error) { errors.push(error) },
  })
  await gotValid.promise
  equal(delivered.length, 1, 'malformed trades are dropped and only the valid trade is delivered')
  same(delivered[0], expectedBuy, 'surviving valid trade is normalised')
  equal(errors.length, 0, 'malformed trades are ignored without onError')
  subscription.unsubscribe()
  await tick()
}
async function errorReconnectCheck(): Promise<void> {
  const boom = new Error('socket failed')
  const failed = fakeExchange([{ type: 'error', error: boom }])
  const recovered = fakeExchange([{ type: 'trades', trades: [buyTrade] }])
  const errors: unknown[] = []
  const received: Trade[] = []
  const gotTrade = deferred<void>()
  let factoryCalls = 0
  const subscription = createBinanceUsdmTradesConnector({
    createExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? failed.client : recovered.client) },
    reconnectDelayMs: () => 0,
  }).subscribeTrades('BTCUSDT', {
    onTrade(trade) { received.push(trade); gotTrade.resolve() },
    onError(error) { errors.push(error); throw new Error('onError listener failure must not break reconnect') },
  })
  await gotTrade.promise
  equal(errors.length, 1, 'transport error reported once through onError')
  equal(errors[0], boom, 'original CCXT error is passed to onError')
  equal(factoryCalls, 2, 'connector recreates the CCXT exchange after an error')
  equal(failed.closeCalls, 1, 'failed client is closed before reconnecting')
  equal(recovered.symbols[0], 'BTC/USDT:USDT', 'reconnected client watches the same symbol')
  same(received[0], expectedBuy, 'trades resume after reconnect')
  subscription.unsubscribe()
  await tick()
  same(recovered.unwatchSymbols, ['BTC/USDT:USDT'], 'unsubscribe releases the reconnected client')
  equal(recovered.closeCalls, 1, 'reconnected client socket is closed')
  equal(errors.length, 1, 'unsubscribe after reconnect adds no error')
}
async function unsubscribeCheck(): Promise<void> {
  const watchStarted = deferred<void>()
  const delivered: Trade[] = []
  const errors: unknown[] = []
  let resolveWatch: ((trades: readonly unknown[]) => void) | undefined
  let unwatchCalls = 0
  let closeCalls = 0
  const client: BinanceUsdmExchange = {
    watchTrades() {
      return new Promise<readonly unknown[]>((resolve) => { resolveWatch = resolve; watchStarted.resolve() })
    },
    unWatchTrades() { unwatchCalls += 1; return Promise.resolve() },
    fetchOHLCV() { return Promise.resolve([]) },
    watchOHLCV() { return Promise.resolve([]) },
    close() { closeCalls += 1; return Promise.resolve() },
  }
  const subscription = createBinanceUsdmTradesConnector(fakeOptions(client)).subscribeTrades('BTCUSDT', {
    onTrade(trade) { delivered.push(trade) },
    onError(error) { errors.push(error) },
  })
  await watchStarted.promise
  subscription.unsubscribe()
  subscription.unsubscribe()
  subscription.unsubscribe()
  await tick()
  equal(unwatchCalls, 1, 'idempotent unsubscribe sends one CCXT unWatchTrades')
  equal(closeCalls, 1, 'idempotent unsubscribe closes the CCXT socket once')
  resolveWatch?.([buyTrade])
  await tick()
  equal(delivered.length, 0, 'late trades after unsubscribe are not delivered')
  equal(errors.length, 0, 'unsubscribe path produces no errors or uncaught rejections')
}
async function listenerFailureCheck(): Promise<void> {
  const fake = fakeExchange([
    { type: 'trades', trades: [buyTrade] },
    { type: 'trades', trades: [sellTrade] },
  ])
  const errors: unknown[] = []
  const delivered: Trade[] = []
  const gotSecond = deferred<void>()
  const listenerError = new Error('listener failed')
  const subscription = createBinanceUsdmTradesConnector(fakeOptions(fake.client)).subscribeTrades('BTCUSDT', {
    onTrade(trade) {
      delivered.push(trade)
      if (delivered.length === 1) throw listenerError
      gotSecond.resolve()
    },
    onError(error) { errors.push(error) },
  })
  await gotSecond.promise
  equal(delivered.length, 2, 'stream continues after an onTrade listener throws')
  equal(errors.length, 1, 'listener exception reported through onError')
  equal(errors[0], listenerError, 'listener exception is passed through')
  subscription.unsubscribe()
  await tick()
}
const candleDurations: readonly [Timeframe, number][] = [
  ['1m', 60_000], ['5m', 300_000], ['15m', 900_000], ['30m', 1_800_000], ['1h', 3_600_000],
  ['2h', 7_200_000], ['4h', 14_400_000], ['1d', 86_400_000], ['1w', 604_800_000],
]
const candleOpenTime = 1_700_000_000_000
const candleRow = [candleOpenTime, 42000.1, 42010.5, 41995.2, 42005.7, 12.345]
const expectedCandle = (timeframe: Timeframe, duration: number, at = candleOpenTime, close = 42005.7, volume = 12.345): Candle => ({
  openTime: at, closeTime: at + duration - 1, venue: 'binance-usdm', symbol: 'BTCUSDT', timeframe,
  open: 42000.1, high: 42010.5, low: 41995.2, close, volume,
})

type CandleStep =
  | { type: 'candles'; rows: readonly unknown[] }
  | { type: 'candlesError'; error: unknown }
  | { type: 'pending' }

function fakeCandleExchange(steps: readonly CandleStep[] = []) {
  const requests: string[] = []
  const unwatchRequests: string[] = []
  const pending: Array<{ resolve: (rows: readonly unknown[]) => void }> = []
  let watchCalls = 0
  let closeCalls = 0
  const client: BinanceUsdmExchange = {
    watchTrades() { return Promise.resolve([]) },
    fetchOHLCV() { return Promise.resolve([]) },
    watchOHLCV(symbol: string, timeframe: string) {
      requests.push(`${symbol}:${timeframe}`)
      const step = watchCalls < steps.length ? steps[watchCalls] : undefined
      watchCalls += 1
      if (step?.type === 'candles') return Promise.resolve(step.rows)
      if (step?.type === 'candlesError') return Promise.reject(step.error)
      return new Promise<readonly unknown[]>((resolve) => { pending.push({ resolve }) })
    },
    unWatchOHLCV(symbol: string, timeframe?: string) { unwatchRequests.push(`${symbol}:${timeframe}`); return Promise.resolve() },
    close() {
      closeCalls += 1
      for (const item of pending.splice(0)) item.resolve([candleRow])
      return Promise.resolve()
    },
  }
  return { client, requests, unwatchRequests, get closeCalls() { return closeCalls } }
}

async function candleTimeframesCheck(): Promise<void> {
  same(candleDurations.map(([tf]) => tf), [...TIMEFRAMES], 'test table covers the nine approved timeframes in order')
  let created = false
  const connector = createBinanceUsdmConnector({ createExchange: () => { created = true; return Promise.reject(new Error('unexpected')) } })
  equal(created, false, 'creating the candle connector does not start CCXT')
  let syncRejects = 0
  try { connector.subscribeCandles!('ETHUSDT', '1m', { onCandle() {} }) } catch { syncRejects += 1 }
  try { connector.subscribeCandles!('BTCUSDT', '3m' as Timeframe, { onCandle() {} }) } catch { syncRejects += 1 }
  equal(syncRejects, 2, 'subscribeCandles rejects an undeclared instrument and unsupported timeframe')
  let asyncRejects = 0
  for (const args of [['ETHUSDT', '1m'], ['BTCUSDT', '3m']] as const) {
    try { await connector.fetchCandleHistory!(args[0], args[1] as Timeframe) } catch { asyncRejects += 1 }
  }
  equal(asyncRejects, 2, 'fetchCandleHistory rejects an undeclared instrument and unsupported timeframe')
  equal(created, false, 'rejected candle requests do not create a CCXT client')
  for (const [timeframe, duration] of candleDurations) {
    same(normaliseCcxtCandle(candleRow, 'BTCUSDT', timeframe), expectedCandle(timeframe, duration), `OHLCV normalises to a Candle for ${timeframe}`)
  }
  const malformed: unknown[] = [
    null, 'text', {}, [], [candleOpenTime], [-1, 1, 2, 1, 2, 1], [1.5, 1, 2, 1, 2, 1], [Number.NaN, 1, 2, 1, 2, 1],
    [candleOpenTime, 0, 2, 1, 2, 1], [candleOpenTime, 'abc', 2, 1, 2, 1], [candleOpenTime, 1, 2, 1, 2, -1], [candleOpenTime, 1, 2, 1, 2, Number.NaN],
    [candleOpenTime, 3, 2, 1, 2, 1], [candleOpenTime, 1, 2, 3, 2, 1], [candleOpenTime, 1, 2, 1, 3, 1], [candleOpenTime, 1, 1, 1, 1, ''],
  ]
  for (const raw of malformed) equal(normaliseCcxtCandle(raw, 'BTCUSDT', '1m'), null, 'malformed CCXT OHLCV row is dropped')
  equal(normaliseCcxtCandle(candleRow, 'ETHUSDT', '1m'), null, 'normaliser rejects an undeclared instrument')
  same(normaliseCcxtCandle([candleOpenTime, '42000.1', '42010.5', '41995.2', '42005.7', '0'], 'BTCUSDT', '1m'), expectedCandle('1m', 60_000, candleOpenTime, 42005.7, 0), 'numeric strings and zero volume normalise')
}

async function candleHistoryCheck(): Promise<void> {
  let closes = 0
  const historyRequests: string[] = []
  const historyRows: readonly unknown[] = [
    [candleOpenTime + 60_000, 42000.1, 42010.5, 41995.2, 42006.5, 8.25], null, candleRow,
    [candleOpenTime, 42000.1, 42010.5, 41995.2, 42007.5, 20],
  ]
  const historyClient: BinanceUsdmExchange = {
    watchTrades() { return Promise.resolve([]) },
    fetchOHLCV(symbol: string, timeframe: string) { historyRequests.push(`${symbol}:${timeframe}`); return Promise.resolve(historyRows) },
    watchOHLCV() { return Promise.resolve([]) },
    close() { closes += 1; return Promise.resolve() },
  }
  const connector = createBinanceUsdmConnector({ createExchange: () => Promise.resolve(historyClient) })
  for (const [timeframe, duration] of candleDurations) {
    same(
      await connector.fetchCandleHistory!('BTCUSDT', timeframe),
      [expectedCandle(timeframe, duration, candleOpenTime, 42007.5, 20), expectedCandle(timeframe, duration, candleOpenTime + 60_000, 42006.5, 8.25)],
      `fetchCandleHistory normalises, sorts and dedupes ${timeframe}`,
    )
  }
  same(historyRequests, candleDurations.map(([tf]) => `BTC/USDT:USDT:${tf}`), 'fetchOHLCV uses the USD-M BTCUSDT perpetual symbol for all nine timeframes')
  equal(closes, 9, 'each history client is closed after the fetch')
  const fetchError = new Error('history failed')
  let failedCloses = 0
  let rejects = 0
  const failingClient: BinanceUsdmExchange = {
    watchTrades() { return Promise.resolve([]) },
    fetchOHLCV() { return Promise.reject(fetchError) },
    watchOHLCV() { return Promise.resolve([]) },
    close() { failedCloses += 1; return Promise.resolve() },
  }
  try { await createBinanceUsdmConnector({ createExchange: () => Promise.resolve(failingClient) }).fetchCandleHistory!('BTCUSDT', '1m') } catch (error) { equal(error, fetchError, 'fetchOHLCV rejection propagates'); rejects += 1 }
  equal(rejects, 1, 'failed history rejects')
  equal(failedCloses, 1, 'failed history closes the client')
  const badShapeClient: BinanceUsdmExchange = { ...failingClient, fetchOHLCV() { return Promise.resolve('not-an-array' as unknown as readonly unknown[]) } }
  try { await createBinanceUsdmConnector({ createExchange: () => Promise.resolve(badShapeClient) }).fetchCandleHistory!('BTCUSDT', '1m') } catch { rejects += 1 }
  equal(rejects, 2, 'non-array fetchOHLCV response rejects history')
}

async function candleOlderPageCheck(): Promise<void> {
  const boundary = candleOpenTime + 2 * 60_000
  const calls: Array<{ symbol: string; timeframe: string; since: number | undefined; limit: number | undefined }> = []
  let closes = 0, creates = 0
  const olderRows: readonly unknown[] = [
    [candleOpenTime, 42000.1, 42010.5, 41995.2, 42001, 5], null,
    [candleOpenTime + 60_000, 42000.1, 42010.5, 41995.2, 42002, 6],
    [candleOpenTime + 60_000, 42000.1, 42010.5, 41995.2, 42009, 7],
    [boundary, 42000.1, 42010.5, 41995.2, 42003, 8],
    [boundary + 60_000, 42000.1, 42010.5, 41995.2, 42004, 9],
  ]
  const client: BinanceUsdmExchange = {
    watchTrades() { return Promise.resolve([]) },
    fetchOHLCV(symbol, timeframe, since, limit) { calls.push({ symbol, timeframe, since, limit }); return Promise.resolve(olderRows) },
    watchOHLCV() { return Promise.resolve([]) },
    close() { closes += 1; return Promise.resolve() },
  }
  const connector = createBinanceUsdmConnector({ createExchange: () => { creates += 1; return Promise.resolve(client) } })
  equal(creates, 0, 'creating the connector does not import or create CCXT before an older-page fetch')
  same(
    await connector.fetchCandleHistory!('BTCUSDT', '1m', { before: boundary, limit: 2 }),
    [expectedCandle('1m', 60_000, candleOpenTime, 42001, 5), expectedCandle('1m', 60_000, candleOpenTime + 60_000, 42009, 7)],
    'older page normalises, sorts and dedupes candles strictly older than the boundary',
  )
  same(calls[0], { symbol: 'BTC/USDT:USDT', timeframe: '1m', since: candleOpenTime, limit: 2 }, 'older page uses CCXT fetchOHLCV since = before - limit * interval and the page limit')
  await connector.fetchCandleHistory!('BTCUSDT', '1m', { before: 10, limit: 5 })
  equal(calls[1].since, 0, 'older page since clamps at epoch zero')
  equal(`${creates}/${closes}`, '2/2', 'each older-page fetch lazily creates one exchange and closes it after fetching')
  const lazy = createBinanceUsdmConnector({ createExchange: () => { creates += 1; return Promise.reject(new Error('unexpected')) } })
  let invalidRejects = 0
  for (const older of [{ before: -1, limit: 1 }, { before: 1.5, limit: 1 }, { before: boundary, limit: 0 }, { before: boundary, limit: 2.5 }]) {
    try { await lazy.fetchCandleHistory!('BTCUSDT', '1m', older) } catch { invalidRejects += 1 }
  }
  equal(`${invalidRejects}/${creates}`, '4/2', 'invalid older-page requests reject without creating a CCXT client')
}

async function candleStreamCheck(): Promise<void> {
  const nextRow = [candleOpenTime + 60_000, 42000.1, 42010.5, 41995.2, 42006.5, 8.25]
  const fake = fakeCandleExchange([{ type: 'candles', rows: [candleRow, null, nextRow] }, { type: 'pending' }])
  const delivered: Candle[] = []
  const errors: unknown[] = []
  const gotBoth = deferred<void>()
  const subscription = createBinanceUsdmConnector(fakeOptions(fake.client)).subscribeCandles!('BTCUSDT', '1m', {
    onCandle(candle) { delivered.push(candle); if (delivered.length === 2) gotBoth.resolve() },
    onError(error) { errors.push(error) },
  })
  await gotBoth.promise
  equal(fake.requests[0], 'BTC/USDT:USDT:1m', 'watchOHLCV uses the USD-M BTCUSDT perpetual symbol and timeframe')
  same(delivered, [expectedCandle('1m', 60_000), expectedCandle('1m', 60_000, candleOpenTime + 60_000, 42006.5, 8.25)], 'OHLCV rows normalise in arrival order; malformed rows are dropped')
  equal(errors.length, 0, 'normal kline stream produces no errors')
  subscription.unsubscribe()
  subscription.unsubscribe()
  await tick()
  same(fake.unwatchRequests, ['BTC/USDT:USDT:1m'], 'idempotent unsubscribe sends one CCXT unWatchOHLCV')
  equal(fake.closeCalls, 1, 'idempotent unsubscribe closes the CCXT socket once')
  equal(delivered.length, 2, 'late candle updates after unsubscribe are not delivered')
  equal(errors.length, 0, 'kline teardown produces no errors or uncaught rejections')
}

async function candleErrorReconnectCheck(): Promise<void> {
  const boom = new Error('kline socket failed')
  const listenerError = new Error('candle listener failed')
  const failed = fakeCandleExchange([{ type: 'candlesError', error: boom }])
  const recovered = fakeCandleExchange([
    { type: 'candles', rows: [candleRow] },
    { type: 'candles', rows: [[candleOpenTime + 60_000, 42000.1, 42010.5, 41995.2, 42006.5, 8.25]] },
  ])
  const errors: unknown[] = []
  const received: Candle[] = []
  const finished = deferred<void>()
  let factoryCalls = 0
  const subscription = createBinanceUsdmConnector({
    createExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? failed.client : recovered.client) },
    reconnectDelayMs: () => 0,
  }).subscribeCandles!('BTCUSDT', '1m', {
    onCandle(candle) {
      received.push(candle)
      if (received.length === 1) throw listenerError
      finished.resolve()
    },
    onError(error) { errors.push(error); throw new Error('onError listener failure must not break reconnect') },
  })
  await finished.promise
  same(errors, [boom, listenerError], 'transport and listener errors are isolated and reported through onError')
  equal(factoryCalls, 2, 'connector recreates the CCXT exchange after a kline error')
  equal(failed.closeCalls, 1, 'failed candle client is closed before reconnecting')
  equal(recovered.requests[0], 'BTC/USDT:USDT:1m', 'reconnected client watches the same symbol and timeframe')
  same(received, [expectedCandle('1m', 60_000), expectedCandle('1m', 60_000, candleOpenTime + 60_000, 42006.5, 8.25)], 'candles resume after reconnect and listener failure')
  subscription.unsubscribe()
  await tick()
  same(recovered.unwatchRequests, ['BTC/USDT:USDT:1m'], 'unsubscribe releases the reconnected kline stream')
  equal(recovered.closeCalls, 1, 'reconnected client socket is closed')
  equal(errors.length, 2, 'unsubscribe after reconnect adds no error')
  equal(received.length, 2, 'late candle updates after reconnect unsubscribe are not delivered')
}

type DerivativeStep =
  | { type: 'openInterest'; raw: unknown }
  | { type: 'funding'; raw: unknown }
  | { type: 'error'; error: unknown }
  | { type: 'pending' }

function fakeDerivativeExchange(steps: readonly DerivativeStep[] = []) {
  const calls: string[] = []
  const pending: Array<(raw: unknown) => void> = []
  let fetchCalls = 0
  let closeCalls = 0
  const next = (): Promise<unknown> => {
    const step = steps[fetchCalls]
    fetchCalls += 1
    if (step?.type === 'openInterest' || step?.type === 'funding') return Promise.resolve(step.raw)
    if (step?.type === 'error') return Promise.reject(step.error)
    return new Promise<unknown>((resolve) => { pending.push(resolve) })
  }
  const client: BinanceUsdmExchange = {
    watchTrades() { return Promise.resolve([]) },
    fetchOHLCV() { return Promise.resolve([]) },
    watchOHLCV() { return Promise.resolve([]) },
    fetchOpenInterest(symbol: string) { calls.push(`openInterest:${symbol}`); return next() },
    fetchFundingRate(symbol: string) { calls.push(`fundingRate:${symbol}`); return next() },
    close() {
      closeCalls += 1
      for (const resolve of pending.splice(0)) resolve(undefined)
      return Promise.resolve()
    },
  }
  return { client, calls, pending, get fetchCalls() { return fetchCalls }, get closeCalls() { return closeCalls } }
}

const derivativeTimestamp = 1_700_000_000_000
const openInterestRaw = { symbol: 'BTC/USDT:USDT', timestamp: derivativeTimestamp, openInterestAmount: 10_659.509, openInterestValue: 446_765_321.5 }
const expectedOpenInterest: OpenInterest = { timestamp: derivativeTimestamp, venue: 'binance-usdm', symbol: 'BTCUSDT', openInterestAmount: 10_659.509, openInterestValue: 446_765_321.5 }
const openInterestRawNext = { ...openInterestRaw, timestamp: derivativeTimestamp + 30_000, openInterestAmount: '10700', openInterestValue: '446765321.5' }
const expectedOpenInterestNext: OpenInterest = { timestamp: derivativeTimestamp + 30_000, venue: 'binance-usdm', symbol: 'BTCUSDT', openInterestAmount: 10_700, openInterestValue: 446_765_321.5 }
const fundingRaw = { symbol: 'BTC/USDT:USDT', timestamp: derivativeTimestamp, fundingRate: 0.0001, fundingTimestamp: derivativeTimestamp + 28_800_000 }
const expectedFunding: FundingRate = { timestamp: derivativeTimestamp, venue: 'binance-usdm', symbol: 'BTCUSDT', fundingRate: 0.0001, nextFundingTime: derivativeTimestamp + 28_800_000 }
const fundingRawNext = { ...fundingRaw, timestamp: derivativeTimestamp + 30_000, fundingRate: '-0.00025', fundingTimestamp: derivativeTimestamp + 30_000 + 28_800_000 }
const expectedFundingNext: FundingRate = { timestamp: derivativeTimestamp + 30_000, venue: 'binance-usdm', symbol: 'BTCUSDT', fundingRate: -0.00025, nextFundingTime: derivativeTimestamp + 30_000 + 28_800_000 }

async function derivativeMetadataCheck(): Promise<void> {
  let created = false
  const connector = createBinanceUsdmConnector({ createExchange: () => { created = true; return Promise.reject(new Error('unexpected')) } })
  check(connector.extendedAvailableData === BINANCE_USDM_EXTENDED_AVAILABLE_DATA, 'extendedAvailableData exposes the declared derivative capabilities')
  check(connector.liquidationAvailableData === BINANCE_USDM_LIQUIDATIONS_DATA, 'liquidationAvailableData exposes the declared Liquidations capability')
  same(connector.extendedAvailableData, [
    { dataType: 'trades', instruments: ['BTCUSDT'] }, { dataType: 'candles', instruments: ['BTCUSDT'] },
    { dataType: 'orderBook', instruments: ['BTCUSDT'] },
    { dataType: 'openInterest', instruments: ['BTCUSDT'] }, { dataType: 'fundingRate', instruments: ['BTCUSDT'] },
    { dataType: 'liquidations', instruments: ['BTCUSDT'] },
  ], 'extended capabilities declare BTCUSDT trades, candles, orderBook, openInterest, fundingRate and liquidations')
  same(connector.liquidationAvailableData, [{ dataType: 'liquidations', instruments: ['BTCUSDT'] }], 'Liquidations capability declares BTCUSDT')
  check(connector.availableData === BINANCE_USDM_AVAILABLE_DATA, 'base availableData stays trades and candles')
  let rejected = 0
  try { connector.subscribeOpenInterest('ETHUSDT', { onOpenInterest() {} }) } catch { rejected += 1 }
  try { connector.subscribeFundingRate('ETHUSDT', { onFundingRate() {} }) } catch { rejected += 1 }
  try { connector.subscribeLiquidations('ETHUSDT', { onLiquidation() {} }) } catch { rejected += 1 }
  equal(rejected, 3, 'Open Interest, Funding Rate and Liquidations reject an undeclared instrument synchronously')
  equal(created, false, 'creating the connector and rejecting instruments does not start CCXT')
}

async function derivativeNormalisationCheck(): Promise<void> {
  same(normaliseCcxtOpenInterest(openInterestRaw, 'BTCUSDT'), expectedOpenInterest, 'CCXT open interest snapshot maps to the OpenInterest contract')
  same(normaliseCcxtOpenInterest({ ...openInterestRaw, openInterestValue: undefined }, 'BTCUSDT'), {
    timestamp: derivativeTimestamp, venue: 'binance-usdm', symbol: 'BTCUSDT', openInterestAmount: 10_659.509,
  }, 'optional openInterestValue is omitted when absent')
  same(normaliseCcxtOpenInterest(openInterestRawNext, 'BTCUSDT'), expectedOpenInterestNext, 'numeric strings normalise for open interest amount and value')
  const malformedOpenInterest: unknown[] = [
    null, 'text', {}, { ...openInterestRaw, symbol: 'ETH/USDT:USDT' }, { ...openInterestRaw, timestamp: -1 },
    { ...openInterestRaw, timestamp: 1.5 }, { ...openInterestRaw, openInterestAmount: -1 }, { ...openInterestRaw, openInterestAmount: '' },
    { ...openInterestRaw, openInterestValue: -1 }, { ...openInterestRaw, openInterestValue: 'abc' },
  ]
  for (const raw of malformedOpenInterest) equal(normaliseCcxtOpenInterest(raw, 'BTCUSDT'), null, 'malformed or undeclared open interest is dropped')
  equal(normaliseCcxtOpenInterest(openInterestRaw, 'ETHUSDT'), null, 'open interest normaliser rejects an undeclared instrument')
  same(normaliseCcxtFundingRate(fundingRaw, 'BTCUSDT'), expectedFunding, 'CCXT funding rate snapshot maps to the FundingRate contract')
  same(normaliseCcxtFundingRate({ ...fundingRaw, nextFundingTimestamp: derivativeTimestamp + 30_000_000 }, 'BTCUSDT'), { ...expectedFunding, nextFundingTime: derivativeTimestamp + 30_000_000 }, 'nextFundingTimestamp wins when present')
  same(normaliseCcxtFundingRate({ ...fundingRaw, fundingTimestamp: undefined, fundingRate: '-0.00025' }, 'BTCUSDT'), { timestamp: derivativeTimestamp, venue: 'binance-usdm', symbol: 'BTCUSDT', fundingRate: -0.00025 }, 'optional nextFundingTime is omitted and negative rates normalise')
  const malformedFunding: unknown[] = [
    null, 'text', {}, { ...fundingRaw, symbol: 'ETH/USDT:USDT' }, { ...fundingRaw, timestamp: -1 }, { ...fundingRaw, timestamp: 1.5 },
    { ...fundingRaw, fundingRate: '' }, { ...fundingRaw, fundingRate: 'abc' }, { ...fundingRaw, fundingRate: undefined }, { ...fundingRaw, fundingRate: null },
    { ...fundingRaw, fundingTimestamp: -1 }, { ...fundingRaw, fundingTimestamp: 1.5 }, { ...fundingRaw, nextFundingTimestamp: 'abc' },
  ]
  for (const raw of malformedFunding) equal(normaliseCcxtFundingRate(raw, 'BTCUSDT'), null, 'malformed or undeclared funding rate is dropped')
  equal(normaliseCcxtFundingRate(fundingRaw, 'ETHUSDT'), null, 'funding rate normaliser rejects an undeclared instrument')
}

async function openInterestSharingCheck(): Promise<void> {
  const fake = fakeDerivativeExchange([{ type: 'openInterest', raw: openInterestRaw }])
  let factoryCalls = 0
  const connector = createBinanceUsdmConnector({
    createExchange: () => { factoryCalls += 1; return Promise.resolve(fake.client) },
    reconnectDelayMs: () => 0,
    pollIntervalMs: () => 0,
  })
  const first: OpenInterest[] = []
  const second: OpenInterest[] = []
  const subscriptionA = connector.subscribeOpenInterest('BTCUSDT', { onOpenInterest(observation) { first.push(observation) } })
  const subscriptionB = connector.subscribeOpenInterest('BTCUSDT', { onOpenInterest(observation) { second.push(observation) } })
  await tick()
  equal(factoryCalls, 1, 'shared open-interest subscription reuses one CCXT exchange')
  equal(fake.calls[0], 'openInterest:BTC/USDT:USDT', 'fetchOpenInterest uses the USD-M BTCUSDT perpetual symbol')
  same(first, [expectedOpenInterest], 'first open-interest consumer receives the normalised observation')
  same(second, [expectedOpenInterest], 'second open-interest consumer shares the same upstream observation')
  equal(fake.pending.length, 1, 'shared open-interest upstream waits for the next poll snapshot')
  subscriptionA.unsubscribe()
  subscriptionA.unsubscribe()
  equal(fake.closeCalls, 0, 'releasing one open-interest consumer keeps the shared upstream active')
  fake.pending.shift()!(openInterestRawNext)
  await tick()
  same(first, [expectedOpenInterest], 'released open-interest consumer receives no further observations')
  same(second, [expectedOpenInterest, expectedOpenInterestNext], 'remaining open-interest consumer keeps receiving shared observations')
  subscriptionB.unsubscribe()
  subscriptionB.unsubscribe()
  await tick()
  equal(fake.closeCalls, 1, 'last open-interest unsubscribe closes the shared CCXT client once')
  equal(factoryCalls, 1, 'shared open-interest stream never recreates the exchange')
}

async function fundingRateStreamCheck(): Promise<void> {
  const boom = new Error('funding snapshot failed')
  const failed = fakeDerivativeExchange([{ type: 'error', error: boom }])
  const recovered = fakeDerivativeExchange([{ type: 'funding', raw: fundingRaw }])
  const errors: unknown[] = []
  const first: FundingRate[] = []
  const second: FundingRate[] = []
  let factoryCalls = 0
  const connector = createBinanceUsdmConnector({
    createExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? failed.client : recovered.client) },
    reconnectDelayMs: () => 0,
    pollIntervalMs: () => 0,
  })
  const subscriptionA = connector.subscribeFundingRate('BTCUSDT', {
    onFundingRate(observation) { first.push(observation) },
    onError(error) { errors.push(error); throw new Error('onError listener failure must not break reconnect') },
  })
  await tick()
  equal(factoryCalls, 2, 'funding error recreates the CCXT exchange before reconnecting')
  equal(failed.closeCalls, 1, 'failed funding client is closed before reconnect')
  same(errors, [boom], 'funding transport error reported once through onError')
  equal(recovered.calls[0], 'fundingRate:BTC/USDT:USDT', 'fetchFundingRate uses the USD-M BTCUSDT perpetual symbol')
  same(first, [expectedFunding], 'funding rate resumes after reconnect and normalises to the contract')
  const subscriptionB = connector.subscribeFundingRate('BTCUSDT', { onFundingRate(observation) { second.push(observation) } })
  equal(factoryCalls, 2, 'second funding consumer shares the active upstream')
  equal(recovered.pending.length, 1, 'shared funding upstream waits for the next poll snapshot')
  recovered.pending.shift()!(fundingRawNext)
  await tick()
  same(first, [expectedFunding, expectedFundingNext], 'first funding consumer receives the shared update')
  same(second, [expectedFundingNext], 'second funding consumer shares the upstream stream')
  subscriptionA.unsubscribe()
  equal(recovered.closeCalls, 0, 'releasing one funding consumer keeps the shared upstream active')
  subscriptionB.unsubscribe()
  subscriptionB.unsubscribe()
  await tick()
  equal(recovered.closeCalls, 1, 'last funding unsubscribe closes the shared CCXT client once')
  equal(factoryCalls, 2, 'shared funding stream never recreates the recovered exchange')
}

type OrderBookStep = { type: 'book'; raw: unknown } | { type: 'error'; error: unknown } | { type: 'pending' }
const orderBookRaw = { symbol: 'BTC/USDT:USDT', timestamp: derivativeTimestamp, bids: [[42000.5, 1.25], ['42000', '2']], asks: [[42001, 0.5], [42002, 3]] }
const expectedOrderBook: OrderBook = { timestamp: derivativeTimestamp, venue: 'binance-usdm', symbol: 'BTCUSDT', bids: [{ price: 42000.5, quantity: 1.25 }, { price: 42000, quantity: 2 }], asks: [{ price: 42001, quantity: 0.5 }, { price: 42002, quantity: 3 }] }
const orderBookRawNext = { ...orderBookRaw, timestamp: derivativeTimestamp + 100, bids: [[42001, 1]], asks: [] }
const expectedOrderBookNext: OrderBook = { ...expectedOrderBook, timestamp: derivativeTimestamp + 100, bids: [{ price: 42001, quantity: 1 }], asks: [] }
function fakeOrderBookExchange(steps: readonly OrderBookStep[] = []) {
  const requested: string[] = [], unwatched: string[] = [], pending: Array<(raw: unknown) => void> = []
  let watchCalls = 0, closeCalls = 0
  const client: BinanceUsdmExchange = {
    watchTrades() { return Promise.resolve([]) }, fetchOHLCV() { return Promise.resolve([]) }, watchOHLCV() { return Promise.resolve([]) },
    watchOrderBook(symbol: string) {
      requested.push(symbol)
      const step = steps[watchCalls++]
      if (step?.type === 'book') return Promise.resolve(step.raw)
      if (step?.type === 'error') return Promise.reject(step.error)
      return new Promise<unknown>((resolve) => { pending.push(resolve) })
    },
    unWatchOrderBook(symbol: string) { unwatched.push(symbol); return Promise.resolve() },
    close() { closeCalls += 1; for (const resolve of pending.splice(0)) resolve(orderBookRaw); return Promise.resolve() },
  }
  return { client, requested, unwatched, get closeCalls() { return closeCalls } }
}
async function orderBookNormalisationCheck(): Promise<void> {
  same(normaliseCcxtOrderBook(orderBookRaw, 'BTCUSDT'), expectedOrderBook, 'CCXT order book snapshot maps to the OrderBook contract')
  same(normaliseCcxtOrderBook(orderBookRawNext, 'BTCUSDT'), expectedOrderBookNext, 'empty book sides and numeric strings normalise')
  equal(normaliseCcxtOrderBook(orderBookRaw, 'ETHUSDT'), null, 'order book normaliser rejects an undeclared instrument')
  const malformed: unknown[] = [
    null, 'text', {}, { ...orderBookRaw, symbol: 'ETH/USDT:USDT' }, { ...orderBookRaw, timestamp: -1 }, { ...orderBookRaw, timestamp: 1.5 },
    { ...orderBookRaw, bids: 'none' }, { ...orderBookRaw, asks: undefined }, { ...orderBookRaw, bids: [[42000]] }, { ...orderBookRaw, bids: [['abc', 1]] },
    { ...orderBookRaw, asks: [[42000, 0]] }, { ...orderBookRaw, asks: [[42000, 1], null] }, { ...orderBookRaw, bids: [[-42000, 1]] },
  ]
  for (const raw of malformed) equal(normaliseCcxtOrderBook(raw, 'BTCUSDT'), null, 'malformed order book snapshots are dropped')
}
async function orderBookStreamCheck(): Promise<void> {
  const fake = fakeOrderBookExchange([{ type: 'book', raw: null }, { type: 'book', raw: orderBookRaw }, { type: 'book', raw: orderBookRawNext }])
  const delivered: OrderBook[] = [], gotBoth = deferred<void>()
  const connector = createBinanceUsdmConnector(fakeOptions(fake.client))
  let rejected = 0
  try { connector.subscribeOrderBook!('ETHUSDT', { onOrderBook() {} }) } catch { rejected += 1 }
  equal(rejected, 1, 'subscribeOrderBook rejects an undeclared instrument synchronously')
  const subscription = connector.subscribeOrderBook!('BTCUSDT', {
    onOrderBook(orderBook) { delivered.push(orderBook); if (delivered.length === 2) gotBoth.resolve() },
  })
  await gotBoth.promise
  equal(fake.requested[0], 'BTC/USDT:USDT', 'watchOrderBook uses the USD-M BTCUSDT perpetual symbol')
  same(delivered, [expectedOrderBook, expectedOrderBookNext], 'valid order book snapshots normalise in arrival order and malformed books are dropped')
  subscription.unsubscribe(); subscription.unsubscribe()
  await tick()
  same(fake.unwatched, ['BTC/USDT:USDT'], 'idempotent order book unsubscribe sends one CCXT unWatchOrderBook')
  equal(fake.closeCalls, 1, 'order book unsubscribe closes the CCXT socket once')
  equal(delivered.length, 2, 'late order book updates after unsubscribe are not delivered')
}
async function orderBookErrorReconnectCheck(): Promise<void> {
  const boom = new Error('order book socket failed'), failed = fakeOrderBookExchange([{ type: 'error', error: boom }])
  const recovered = fakeOrderBookExchange([{ type: 'book', raw: orderBookRaw }])
  const errors: unknown[] = [], received: OrderBook[] = [], gotBook = deferred<void>()
  let factoryCalls = 0
  const subscription = createBinanceUsdmConnector({
    createExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? failed.client : recovered.client) },
    reconnectDelayMs: () => 0,
  }).subscribeOrderBook!('BTCUSDT', {
    onOrderBook(orderBook) { received.push(orderBook); gotBook.resolve() },
    onError(error) { errors.push(error); throw new Error('onError listener failure must not break reconnect') },
  })
  await gotBook.promise
  equal(`${factoryCalls}/${failed.closeCalls}`, '2/1', 'order book error closes the failed client and recreates the exchange')
  same(errors, [boom], 'order book transport error reported once through onError')
  equal(recovered.requested[0], 'BTC/USDT:USDT', 'reconnected client watches the same order book symbol')
  same(received, [expectedOrderBook], 'order books resume after reconnect')
  subscription.unsubscribe()
  await tick()
  same(recovered.unwatched, ['BTC/USDT:USDT'], 'unsubscribe releases the reconnected order book stream')
  equal(recovered.closeCalls, 1, 'reconnected order book client socket is closed once')
}

type LiquidationStep = { type: 'liquidations'; raws: readonly unknown[] } | { type: 'liquidationsError'; error: unknown } | { type: 'pending' }
const liquidationRaw = {
  info: { s: 'BTCUSDT', S: 'SELL', ap: '42000.5', l: '0.25', T: derivativeTimestamp }, symbol: 'BTC/USDT:USDT', contracts: 0.25, contractSize: 1, price: 42000.5, side: 'sell', baseValue: 0.25, quoteValue: 10500.125, timestamp: derivativeTimestamp, datetime: '2023-11-14T22:13:20.000Z',
}
const expectedLiquidation: Liquidation = { timestamp: derivativeTimestamp, venue: 'binance-usdm', symbol: 'BTCUSDT', side: 'long', price: 42000.5, quantity: 0.25, notional: 10500.125 }
const liquidationRawNext = { ...liquidationRaw, timestamp: derivativeTimestamp + 100, side: 'buy', price: '41900', baseValue: '1', quoteValue: '41900' }
const expectedLiquidationNext: Liquidation = { ...expectedLiquidation, timestamp: derivativeTimestamp + 100, side: 'short', price: 41900, quantity: 1, notional: 41900 }
function fakeLiquidationExchange(steps: readonly LiquidationStep[] = []) {
  const requested: string[] = [], unwatched: string[] = [], pending: Array<(raws: readonly unknown[]) => void> = []; let watchCalls = 0, closeCalls = 0
  const client: BinanceUsdmExchange = {
    watchTrades() { return Promise.resolve([]) }, fetchOHLCV() { return Promise.resolve([]) }, watchOHLCV() { return Promise.resolve([]) },
    watchLiquidations(symbol: string) {
      requested.push(symbol); const step = steps[watchCalls++]
      if (step?.type === 'liquidations') return Promise.resolve(step.raws)
      if (step?.type === 'liquidationsError') return Promise.reject(step.error)
      return new Promise<readonly unknown[]>((resolve) => { pending.push(resolve) })
    },
    unWatchLiquidations(symbol: string) { unwatched.push(symbol); return Promise.resolve() },
    close() { closeCalls += 1; for (const resolve of pending.splice(0)) resolve([liquidationRaw]); return Promise.resolve() },
  }
  return { client, requested, unwatched, get closeCalls() { return closeCalls } }
}
async function liquidationNormalisationCheck(): Promise<void> {
  same(normaliseCcxtLiquidation(liquidationRaw, 'BTCUSDT'), expectedLiquidation, 'CCXT liquidation maps to the Liquidations contract with liquidated position side')
  same(normaliseCcxtLiquidation({ ...liquidationRaw, quoteValue: undefined }, 'BTCUSDT'), expectedLiquidation, 'missing quoteValue derives notional from price and base quantity')
  same(normaliseCcxtLiquidation(liquidationRawNext, 'BTCUSDT'), expectedLiquidationNext, 'buy forced orders map to short liquidations and numeric strings normalise')
  equal(normaliseCcxtLiquidation(liquidationRaw, 'ETHUSDT'), null, 'liquidation normaliser rejects an undeclared instrument')
  const malformed: unknown[] = [
    null, 'text', {}, { ...liquidationRaw, symbol: 'ETH/USDT:USDT' }, { ...liquidationRaw, timestamp: -1 }, { ...liquidationRaw, timestamp: 1.5 }, { ...liquidationRaw, side: 'SELL' }, { ...liquidationRaw, side: undefined }, { ...liquidationRaw, price: 0 }, { ...liquidationRaw, price: 'abc' },
    { ...liquidationRaw, baseValue: -1 }, { ...liquidationRaw, baseValue: '' }, { ...liquidationRaw, quoteValue: 0 }, { ...liquidationRaw, quoteValue: 'abc' },
  ]
  for (const raw of malformed) equal(normaliseCcxtLiquidation(raw, 'BTCUSDT'), null, 'malformed liquidations are dropped')
}
async function liquidationStreamCheck(): Promise<void> {
  const fake = fakeLiquidationExchange([{ type: 'liquidations', raws: [null, 'bad', liquidationRaw, liquidationRawNext] }, { type: 'pending' }])
  const delivered: Liquidation[] = [], gotBoth = deferred<void>(), connector = createBinanceUsdmConnector(fakeOptions(fake.client)); let rejected = 0
  try { connector.subscribeLiquidations('ETHUSDT', { onLiquidation() {} }) } catch { rejected += 1 }; equal(rejected, 1, 'subscribeLiquidations rejects an undeclared instrument synchronously')
  const subscription = connector.subscribeLiquidations('BTCUSDT', { onLiquidation(liquidation) { delivered.push(liquidation); if (delivered.length === 2) gotBoth.resolve() } })
  await gotBoth.promise
  equal(fake.requested[0], 'BTC/USDT:USDT', 'watchLiquidations uses the USD-M BTCUSDT perpetual symbol')
  same(delivered, [expectedLiquidation, expectedLiquidationNext], 'valid liquidations normalise in arrival order and malformed events are dropped')
  subscription.unsubscribe(); subscription.unsubscribe()
  await tick()
  same(fake.unwatched, ['BTC/USDT:USDT'], 'idempotent liquidation unsubscribe sends one CCXT unWatchLiquidations when available')
  equal(fake.closeCalls, 1, 'liquidation unsubscribe closes the CCXT socket once')
  same(delivered, [expectedLiquidation, expectedLiquidationNext], 'late liquidation updates after unsubscribe are not delivered')
}
async function liquidationErrorReconnectCheck(): Promise<void> {
  const boom = new Error('liquidation socket failed'), failed = fakeLiquidationExchange([{ type: 'liquidationsError', error: boom }])
  const recovered = fakeLiquidationExchange([{ type: 'liquidations', raws: [liquidationRaw] }, { type: 'pending' }])
  const errors: unknown[] = [], received: Liquidation[] = [], gotLiquidation = deferred<void>()
  let factoryCalls = 0
  const subscription = createBinanceUsdmConnector({
    createExchange: () => { factoryCalls += 1; return Promise.resolve(factoryCalls === 1 ? failed.client : recovered.client) }, reconnectDelayMs: () => 0,
  }).subscribeLiquidations('BTCUSDT', { onLiquidation(liquidation) { received.push(liquidation); gotLiquidation.resolve() }, onError(error) { errors.push(error); throw new Error('onError listener failure must not break reconnect') } })
  await gotLiquidation.promise
  equal(`${factoryCalls}/${failed.closeCalls}`, '2/1', 'liquidation error closes the failed client and recreates the exchange')
  same(errors, [boom], 'liquidation transport error reported once through onError')
  equal(recovered.requested[0], 'BTC/USDT:USDT', 'reconnected client watches the same liquidation symbol')
  same(received, [expectedLiquidation], 'liquidations resume after reconnect')
  subscription.unsubscribe()
  await tick()
  same(recovered.unwatched, ['BTC/USDT:USDT'], 'unsubscribe releases the reconnected liquidation stream')
  equal(recovered.closeCalls, 1, 'reconnected liquidation client socket is closed once')
}
async function liquidationFallbackDecisionCheck(): Promise<void> {
  const errors: unknown[] = [], reported = deferred<void>()
  const unsupported: BinanceUsdmExchange = { watchTrades() { return Promise.resolve([]) }, fetchOHLCV() { return Promise.resolve([]) }, watchOHLCV() { return Promise.resolve([]) }, close() { return Promise.resolve() } }
  const subscription = createBinanceUsdmConnector({ createExchange: () => Promise.resolve(unsupported), reconnectDelayMs: () => 60_000 }).subscribeLiquidations('BTCUSDT', { onLiquidation() {}, onError(error) { errors.push(error); reported.resolve() } })
  await reported.promise
  equal(errors.length, 1, 'missing CCXT watchLiquidations is reported once')
  equal(messageOf(errors[0]), 'CCXT watchLiquidations is unavailable for binance-usdm; native forceOrder fallback required.', 'unsupported CCXT liquidations capability names the documented native fallback')
  subscription.unsubscribe(); await tick()
}
async function main(): Promise<void> {
  await metadataCheck()
  await normalisationCheck()
  await malformedCheck()
  await errorReconnectCheck()
  await unsubscribeCheck()
  await listenerFailureCheck()
  await candleTimeframesCheck()
  await candleHistoryCheck()
  await candleOlderPageCheck()
  await candleStreamCheck()
  await candleErrorReconnectCheck()
  await derivativeMetadataCheck()
  await derivativeNormalisationCheck()
  await openInterestSharingCheck()
  await fundingRateStreamCheck()
  await orderBookNormalisationCheck()
  await orderBookStreamCheck()
  await orderBookErrorReconnectCheck()
  await liquidationNormalisationCheck()
  await liquidationStreamCheck()
  await liquidationErrorReconnectCheck()
  await liquidationFallbackDecisionCheck()
  console.log(`PASS: binance connector checks (${checks} assertions)`)
}

await main()
