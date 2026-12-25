// Deterministic Open Interest contract checks: normalised shape, units and JSON serialization. No network or UI.
import type { OpenInterest } from './index.ts'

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

// One normalised open-interest observation carries time, source/instrument identity and amounts.
const observation: OpenInterest = {
  timestamp: 1_700_000_000_000,
  venue: 'binance-usdm',
  symbol: 'BTCUSDT',
  openInterestAmount: 10_659.509,
  openInterestValue: 446_765_321.5,
}
same(
  Object.keys(observation),
  ['timestamp', 'venue', 'symbol', 'openInterestAmount', 'openInterestValue'],
  'OpenInterest fields cover observation time, source/instrument identity, base amount and quote value',
)
same(JSON.parse(JSON.stringify(observation)), observation, 'OpenInterest serializes as plain JSON without loss')
check(Number.isInteger(observation.timestamp) && observation.timestamp > 0, 'timestamp is UTC milliseconds')
check(observation.openInterestAmount >= 0, 'open interest amount is a non-negative base-asset quantity')
check(observation.openInterestValue !== undefined && observation.openInterestValue >= 0, 'open interest value is a non-negative quote-currency notional')

// Sources that do not supply a quote-currency value omit the optional field.
const amountOnly: OpenInterest = {
  timestamp: 1_700_000_060_000,
  venue: 'binance-usdm',
  symbol: 'BTCUSDT',
  openInterestAmount: 10_700,
}
same(
  Object.keys(amountOnly),
  ['timestamp', 'venue', 'symbol', 'openInterestAmount'],
  'optional openInterestValue is omitted when the source does not supply it',
)
same(JSON.parse(JSON.stringify(amountOnly)), amountOnly, 'minimal OpenInterest serializes as plain JSON without loss')

console.log(`PASS: open interest contract checks (${checks} assertions)`)
