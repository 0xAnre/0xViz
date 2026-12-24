// Deterministic Binance USD-M Trades connector checks with a mocked CCXT client; no network or CCXT import.
import type { Trade } from '../../contracts/index.ts'
import type { BinanceUsdmExchange } from './connector.ts'
import {
  BINANCE_USDM_AVAILABLE_DATA,
  BINANCE_USDM_IDENTITY,
  createBinanceUsdmTradesConnector,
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
  same(connector.availableData, [{ dataType: 'trades', instruments: ['BTCUSDT'] }], 'availableData declares BTCUSDT trades')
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
async function main(): Promise<void> {
  await metadataCheck()
  await normalisationCheck()
  await malformedCheck()
  await errorReconnectCheck()
  await unsubscribeCheck()
  await listenerFailureCheck()
  console.log(`PASS: binance connector checks (${checks} assertions)`)
}

await main()
