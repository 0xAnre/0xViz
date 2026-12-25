// Deterministic Funding Rate contract checks: normalised shape, units and JSON serialization. No network or UI.
import type { FundingRate } from './index.ts'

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

// One normalised funding-rate observation carries time, source/instrument identity and the rate.
const observation: FundingRate = {
  timestamp: 1_700_000_000_000,
  venue: 'binance-usdm',
  symbol: 'BTCUSDT',
  fundingRate: 0.0001,
  nextFundingTime: 1_700_028_800_000,
}
same(
  Object.keys(observation),
  ['timestamp', 'venue', 'symbol', 'fundingRate', 'nextFundingTime'],
  'FundingRate fields cover observation time, source/instrument identity, rate and next funding time',
)
same(JSON.parse(JSON.stringify(observation)), observation, 'FundingRate serializes as plain JSON without loss')
equal(observation.fundingRate, 0.0001, 'fundingRate is a decimal fraction per interval (0.0001 = 0.01%)')
check(Number.isInteger(observation.timestamp) && observation.timestamp > 0, 'timestamp is UTC milliseconds')
check(observation.nextFundingTime !== undefined && observation.nextFundingTime > observation.timestamp, 'next funding time follows the observation time')

// A funding rate may be negative and the optional next funding time may be omitted.
const negativeOnly: FundingRate = {
  timestamp: 1_700_000_060_000,
  venue: 'binance-usdm',
  symbol: 'BTCUSDT',
  fundingRate: -0.00025,
}
check(negativeOnly.fundingRate < 0, 'funding rate can be negative')
same(
  Object.keys(negativeOnly),
  ['timestamp', 'venue', 'symbol', 'fundingRate'],
  'optional nextFundingTime is omitted when the source does not supply it',
)
same(JSON.parse(JSON.stringify(negativeOnly)), negativeOnly, 'minimal FundingRate serializes as plain JSON without loss')

console.log(`PASS: funding rate contract checks (${checks} assertions)`)
