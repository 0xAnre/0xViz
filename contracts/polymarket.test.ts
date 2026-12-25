// Deterministic Polymarket metadata contract checks: market/instrument shape, order and JSON serialization. No network or UI.
import type { PolymarketInstrument, PolymarketMarket } from './index.ts'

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

// One outcome token carries its selection handle, venue-native token ID and human label.
const yes: PolymarketInstrument = {
  symbol: 'WILL_TRUMP_VISIT_CHINA_BY_OCTOBER_31:YES',
  tokenId: '45601394554497090173642354630373884477724604907691447337031201817815960365378',
  label: 'Yes',
}
const no: PolymarketInstrument = {
  symbol: 'WILL_TRUMP_VISIT_CHINA_BY_OCTOBER_31:NO',
  tokenId: '102652665954921241745169157447280060113772926009745753029489061659654862632571',
  label: 'No',
}
same(
  Object.keys(yes),
  ['symbol', 'tokenId', 'label'],
  'PolymarketInstrument fields cover selection symbol, token ID and label',
)
check(yes.tokenId !== no.tokenId && yes.symbol !== no.symbol, 'distinct outcomes have distinct instruments')

// One market carries identity, display question, outcome instruments in order and lifecycle state.
const market: PolymarketMarket = {
  conditionId: '0x3d69cc559693ee46ba58da16e43c4e75b8da67b99c2e9a9d2f72bb0222d0f137',
  slug: 'will-trump-visit-china-by-october-31',
  question: 'Will Trump visit China by October 31?',
  outcomes: [yes, no],
  active: true,
  resolved: false,
  endTime: 1_761_868_800_000,
}
same(
  Object.keys(market),
  ['conditionId', 'slug', 'question', 'outcomes', 'active', 'resolved', 'endTime'],
  'PolymarketMarket fields cover identity, question, outcomes and lifecycle state',
)
same(market.outcomes.map((outcome) => outcome.label), ['Yes', 'No'], 'market outcomes keep source outcome order')
same(market.outcomes.map((outcome) => outcome.tokenId), [yes.tokenId, no.tokenId], 'market outcomes keep source token IDs')
same(JSON.parse(JSON.stringify(market)), market, 'PolymarketMarket serializes as plain JSON without loss')
check(Number.isInteger(market.endTime) && (market.endTime ?? 0) > 0, 'endTime is UTC milliseconds')

// Closed markets may omit the optional end time and carry resolved state.
const resolvedMarket: PolymarketMarket = {
  conditionId: '0x2dd49c70f01a5e7c687a9820d606ff0d85fb50199735928d52d98b3a57586969',
  slug: 'closed-market',
  question: 'Will the example market resolve?',
  outcomes: [{ symbol: 'CLOSED_MARKET:YES', tokenId: '1', label: 'Yes' }],
  active: false,
  resolved: true,
}
same(
  Object.keys(resolvedMarket),
  ['conditionId', 'slug', 'question', 'outcomes', 'active', 'resolved'],
  'optional endTime is omitted when the source does not supply it',
)
same(JSON.parse(JSON.stringify(resolvedMarket)), resolvedMarket, 'minimal PolymarketMarket serializes as plain JSON without loss')

console.log(`PASS: polymarket metadata contract checks (${checks} assertions)`)
