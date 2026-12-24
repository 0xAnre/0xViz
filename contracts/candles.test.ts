// Deterministic Candles contract checks: approved timeframes and normalised candle shape. No network or UI.
import type { Candle, DataCapability, DataSelection } from './index.ts'
import { TIMEFRAMES } from './index.ts'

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

// Approved nine timeframes in ascending duration order, with no duplicates.
same(
  TIMEFRAMES,
  ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w'],
  'TIMEFRAMES lists the nine approved timeframes in order',
)
equal(TIMEFRAMES.length, 9, 'TIMEFRAMES holds exactly nine timeframes')
equal(new Set(TIMEFRAMES).size, 9, 'TIMEFRAMES has no duplicates')

// A normalised Binance USD-M BTCUSDT perpetual candle carries identity, interval times and OHLCV.
const candle: Candle = {
  openTime: 1_700_000_000_000,
  closeTime: 1_700_000_059_999,
  venue: 'binance-usdm',
  symbol: 'BTCUSDT',
  timeframe: '1m',
  open: 42000.1,
  high: 42010.5,
  low: 41995.2,
  close: 42005.7,
  volume: 12.345,
}
same(
  Object.keys(candle),
  ['openTime', 'closeTime', 'venue', 'symbol', 'timeframe', 'open', 'high', 'low', 'close', 'volume'],
  'Candle fields cover OHLCV, open/close time, timeframe and source/instrument identity',
)
same(JSON.parse(JSON.stringify(candle)), candle, 'Candle serializes as plain JSON without loss')
check(typeof candle.openTime === 'number' && candle.openTime < candle.closeTime, 'open time precedes close time')
check(candle.low <= candle.open && candle.open <= candle.high, 'open price lies within low and high')
check(candle.low <= candle.close && candle.close <= candle.high, 'close price lies within low and high')
check(candle.volume >= 0, 'volume is non-negative')

// Candles is a declared data type usable by capabilities and selections.
const capability: DataCapability = { dataType: 'candles', instruments: ['BTCUSDT'] }
same(capability, { dataType: 'candles', instruments: ['BTCUSDT'] }, 'candles capability uses the shared capability shape')
const selection: DataSelection = { connectorId: 'binance-usdm', dataType: 'candles', instrument: 'BTCUSDT' }
same(
  selection,
  { connectorId: 'binance-usdm', dataType: 'candles', instrument: 'BTCUSDT' },
  'candles selection uses the shared data selection shape',
)

console.log(`PASS: candles contract checks (${checks} assertions)`)
