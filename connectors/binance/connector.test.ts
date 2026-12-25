// Deterministic Binance USD-M Trades and Candles connector checks with a mocked CCXT client; no network or CCXT import.
import type { Candle, Timeframe, Trade } from '../../contracts/index.ts'
import { TIMEFRAMES } from '../../contracts/index.ts'
import type { BinanceUsdmExchange } from './connector.ts'
import {
  BINANCE_USDM_AVAILABLE_DATA,
  BINANCE_USDM_IDENTITY,
  createBinanceUsdmConnector,
  createBinanceUsdmTradesConnector,
  normaliseCcxtCandle,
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

async function main(): Promise<void> {
  await metadataCheck()
  await normalisationCheck()
  await malformedCheck()
  await errorReconnectCheck()
  await unsubscribeCheck()
  await listenerFailureCheck()
  await candleTimeframesCheck()
  await candleHistoryCheck()
  await candleStreamCheck()
  await candleErrorReconnectCheck()
  console.log(`PASS: binance connector checks (${checks} assertions)`)
}

await main()
