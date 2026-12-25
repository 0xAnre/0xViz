/** Deterministic CVD checks: contract, reference fixture, malformed sides and shared engine reuse. */
import type {
  AnalysisPoint, CandleSeriesEngine, Connector, DataCapability, NumericTolerance, IndicatorOutput,
  IndicatorParameters, ModuleIdentity, Trade, TradeSide, TradesListener, TradesSubscription, ValidationRecord,
} from '../../contracts/index.ts'
import { createIndicatorEngine, createTradesEngine, type IndicatorListener, type IndicatorRequest } from '../../engine/index.ts'
import { CVD_IDENTITY, cvdIndicator } from './cvd.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)

const tolerance: NumericTolerance = { absolute: 1e-9, relative: 1e-9 }
const within = (actual: number, expected: number): boolean =>
  Math.abs(actual - expected) <= tolerance.absolute + tolerance.relative * Math.abs(expected)
function comparePoints(actual: readonly AnalysisPoint[], expected: readonly AnalysisPoint[], message: string): number {
  equal(actual.length, expected.length, `${message}: point count`)
  let maxError = 0
  for (let index = 0; index < expected.length; index += 1) {
    equal(actual[index].time, expected[index].time, `${message}: time at point ${index}`)
    check(within(actual[index].value, expected[index].value), `${message}: value at point ${index} within tolerance`)
    maxError = Math.max(maxError, Math.abs(actual[index].value - expected[index].value))
  }
  return maxError
}

// Indicator Contract declarations: identity, inputs, parameters/defaults, output and separate pane.
same(cvdIndicator.identity, CVD_IDENTITY, 'indicator exposes its stable module identity')
same(CVD_IDENTITY, { id: 'cvd', displayName: 'CVD', version: '0.1.0', author: '0xViz' }, 'identity uses the registered CVD ID, version and author')
equal(cvdIndicator.placement, 'pane', 'CVD renders in a separate pane')
same(cvdIndicator.inputs, [{ key: 'trades', source: 'data', dataType: 'trades', fields: ['quantity', 'side'] }], 'input declares the Trades quantity and initiating side fields')
same(cvdIndicator.parameters, [{ key: 'startTime', label: 'Start Time (UTC ms)', type: 'number', defaultValue: 0, min: 0 }], 'parameter declares startTime default 0 with non-negative UTC ms domain')
same(cvdIndicator.outputs, [{ key: 'value', label: 'CVD', kind: 'line' }], 'output declares one cumulative value line series')

// Deterministic reference fixture: known initiating sides, hand-computed cumulative buyer minus seller volume.
const T0 = 1_700_000_000_000
const trade = (timestamp: number, quantity: number, side: TradeSide, tradeId: string): Trade =>
  ({ timestamp, venue: 'binance-usdm', symbol: 'BTCUSDT', price: 42_000, quantity, side, tradeId })
const fixture: readonly Trade[] = [
  trade(T0, 2.5, 'buy', '1'), // cumulative 2.5
  trade(T0 + 1_000, 0.75, 'sell', '2'), // 1.75
  trade(T0 + 2_000, 0.003, 'buy', '3'), // 1.753
  trade(T0 + 2_000, 0.002, 'sell', '4'), // same timestamp, aggregated 1.751
  trade(T0 + 3_000, 3.5, 'sell', '5'), // -1.749
  trade(T0 + 4_000, 0.25, 'buy', '6'), // -1.499
]
const expected: readonly AnalysisPoint[] = [
  { time: T0, value: 2.5 },
  { time: T0 + 1_000, value: 1.75 },
  { time: T0 + 2_000, value: 1.751 },
  { time: T0 + 3_000, value: -1.749 },
  { time: T0 + 4_000, value: -1.499 },
]
const seeded = cvdIndicator.createCalculation({ startTime: 0 })
const seededOutput = seeded.initialize({ trades: fixture })
const maxAbsoluteError = comparePoints(seededOutput.series[0].points, expected, 'reference fixture')
const maxExpectedMagnitude = Math.max(...expected.map((point) => Math.abs(point.value)))
const record: ValidationRecord = {
  moduleId: cvdIndicator.identity.id,
  version: cvdIndicator.identity.version,
  parameters: { startTime: 0 },
  dataset: {
    id: 'cvd-issue-32-fixture-6-trades', field: 'value', sampleCount: expected.length,
    reference: 'Issue #32 deterministic trade fixture (hand-computed cumulative buyer-minus-seller volume)',
  },
  tolerance,
  firstValidIndex: 0,
  comparedCount: seededOutput.series[0].points.length,
  maxAbsoluteError,
  passed: maxAbsoluteError <= tolerance.absolute + tolerance.relative * maxExpectedMagnitude,
}
check(record.passed, 'reference validation record passes within the documented tolerance')
equal(record.firstValidIndex + record.comparedCount, record.dataset.sampleCount, 'every reference output point after the empty warm-up is compared')

// Default parameters equal an explicit startTime 0, and live updates match initialize over the same fixture.
const live = cvdIndicator.createCalculation({})
let liveOutput = live.initialize({})
same(liveOutput, { series: [{ key: 'value', points: [] }] }, 'empty history initializes to zero points')
for (const [index, item] of fixture.entries()) {
  liveOutput = live.update('trades', item)
  if (index === 3) {
    same(liveOutput.series[0].points, [{ time: T0, value: 2.5 }, { time: T0 + 1_000, value: 1.75 }, { time: T0 + 2_000, value: 1.751 }], 'same-timestamp trades aggregate into one point')
  }
}
comparePoints(liveOutput.series[0].points, expected, 'live trade updates')
const defaulted = cvdIndicator.createCalculation({ startTime: 0 })
comparePoints(defaulted.initialize({ trades: fixture }).series[0].points, expected, 'explicit default parameter')

// startTime filter excludes earlier trades and resets the cumulative baseline from the filter.
const filtered = cvdIndicator.createCalculation({ startTime: T0 + 3_000 })
same(filtered.initialize({ trades: fixture }).series[0].points, [
  { time: T0 + 3_000, value: -3.5 },
  { time: T0 + 4_000, value: -3.25 },
], 'startTime ignores trades before the parameter and accumulates only accepted trades')

// Out-of-order trades stay sorted ascending and shift later cumulative values by their delta.
const unsorted = cvdIndicator.createCalculation({})
let unsortedOutput = unsorted.initialize({})
unsortedOutput = unsorted.update('trades', trade(T0 + 2_000, 1, 'buy', 'a'))
unsortedOutput = unsorted.update('trades', trade(T0, 2, 'buy', 'b'))
unsortedOutput = unsorted.update('trades', trade(T0 + 1_000, 0.5, 'sell', 'c'))
same(unsortedOutput.series[0].points, [
  { time: T0, value: 2 },
  { time: T0 + 1_000, value: 1.5 },
  { time: T0 + 2_000, value: 2.5 },
], 'out-of-order arrivals insert sorted and shift later cumulative values')

// Missing or malformed sides/invalid trades are ignored: no delta, no point, cumulative unchanged.
const malformed: readonly unknown[] = [
  { ...trade(T0 + 500, 1, 'buy', 'm1'), side: undefined },
  { ...trade(T0 + 500, 1, 'buy', 'm2'), side: 'BUY' },
  { ...trade(T0 + 500, 1, 'buy', 'm3'), side: 'unknown' },
  { timestamp: T0 + 500, venue: 'binance-usdm', symbol: 'BTCUSDT', price: 42_000, quantity: 1, tradeId: 'm4' },
  { ...trade(T0 + 500, 1, 'buy', 'm5'), quantity: 0 },
  { ...trade(T0 + 500, 1, 'buy', 'm6'), quantity: -1 },
  { ...trade(T0 + 500, 1, 'buy', 'm7'), quantity: Number.NaN },
  { ...trade(T0 + 500, 1, 'buy', 'm8'), timestamp: -1 },
]
const defensive = cvdIndicator.createCalculation({})
let defensiveOutput = defensive.initialize({})
defensiveOutput = defensive.update('trades', trade(T0, 2, 'buy', 'valid'))
for (const bad of malformed) defensiveOutput = defensive.update('trades', bad as Trade)
same(defensiveOutput.series[0].points, [{ time: T0, value: 2 }], 'malformed sides, quantities and timestamps contribute no delta or point')
same(defensive.initialize({ trades: [trade(T0, 2, 'buy', 'valid'), ...(malformed as Trade[])] }).series[0].points, [{ time: T0, value: 2 }], 'malformed history trades follow the same ignore rule')
let rejectedUnknownKey = false
try { defensive.update('candles', trade(T0, 2, 'buy', 'x')) } catch { rejectedUnknownKey = true }
check(rejectedUnknownKey, 'update rejects an undeclared input key')

// Shared calculation/stream reuse through the #27 indicator engine and shared Trades engine.
const identity = (id: string): ModuleIdentity => ({ id, displayName: id, version: '1.0.0', author: 'test' })
class FakeTradesConnector implements Connector {
  readonly identity = identity('fake-cvd')
  readonly availableData: readonly DataCapability[] = [{ dataType: 'trades', instruments: ['BTCUSDT'] }]
  readonly subscriptions: Array<{ listener: TradesListener; unsubscribes: number }> = []
  subscribeTrades(_instrument: string, listener: TradesListener): TradesSubscription {
    const record = { listener, unsubscribes: 0 }
    this.subscriptions.push(record)
    return { unsubscribe: () => { record.unsubscribes += 1 } }
  }
  emit(item: Trade): void { this.subscriptions[0].listener.onTrade(item) }
}
interface Consumer { outputs: IndicatorOutput[]; errors: unknown[]; listener: IndicatorListener }
const consumer = (): Consumer => {
  const outputs: IndicatorOutput[] = []
  const errors: unknown[] = []
  return { outputs, errors, listener: { onOutput: (output) => { outputs.push(output) }, onError: (error) => { errors.push(error) } } }
}
const connector = new FakeTradesConnector()
const noCandles: CandleSeriesEngine = { subscribeCandles: () => ({ unsubscribe() {} }) }
const engine = createIndicatorEngine([cvdIndicator], { trades: createTradesEngine([connector]), candles: noCandles })
const selection = { connectorId: 'fake-cvd', dataType: 'trades' as const, instrument: 'BTCUSDT' }
const request = (parameters?: IndicatorParameters): IndicatorRequest => ({
  moduleId: 'cvd',
  ...(parameters ? { parameters } : {}),
  inputs: { trades: { source: 'data', selection } },
})
const first = consumer(), second = consumer(), later = consumer()
const firstSub = engine.subscribeIndicator(request(), first.listener)
const secondSub = engine.subscribeIndicator(request({ startTime: 0 }), second.listener)
equal(connector.subscriptions.length, 1, 'default and explicit-default subscribers open one shared Trades stream')
check(first.outputs[0] === second.outputs[0], 'equivalent requests share one calculation result')
const laterSub = engine.subscribeIndicator(request({ startTime: T0 + 3_000 }), later.listener)
equal(connector.subscriptions.length, 1, 'different startTime parameters share the same Trades stream')
for (const item of fixture) connector.emit(item)
// Trades before later.startTime leave later's cumulative unchanged (still empty points, published per update).
comparePoints(first.outputs.at(-1)!.series[0].points, expected, 'engine subscriber receives the reference fixture series')
check(first.outputs.at(-1) === second.outputs.at(-1), 'equivalent subscribers share one result object per update')
comparePoints(later.outputs.at(-1)!.series[0].points, [
  { time: T0 + 3_000, value: -3.5 },
  { time: T0 + 4_000, value: -3.25 },
], 'startTime parameter creates a distinct calculation with its own filtered series')
connector.emit(malformed[1] as Trade)
comparePoints(first.outputs.at(-1)!.series[0].points, expected, 'malformed side emitted on the shared stream leaves the cumulative series unchanged')
firstSub.unsubscribe()
secondSub.unsubscribe()
equal(connector.subscriptions[0].unsubscribes, 0, 'remaining filtered calculation keeps the shared Trades stream open')
const beforeRelease = later.outputs.length
connector.emit(trade(T0 + 5_000, 1, 'buy', '7'))
equal(later.outputs.length, beforeRelease + 1, 'remaining subscriber still receives updates')
comparePoints(later.outputs.at(-1)!.series[0].points, [
  { time: T0 + 3_000, value: -3.5 },
  { time: T0 + 4_000, value: -3.25 },
  { time: T0 + 5_000, value: -2.25 },
], 'remaining calculation advances after shared release')
laterSub.unsubscribe()
equal(connector.subscriptions[0].unsubscribes, 1, 'releasing the last calculation stops the Trades stream once')
equal(first.errors.length + second.errors.length + later.errors.length, 0, 'no calculation or stream errors were reported')

console.log(`PASS: CVD indicator checks (${checks} assertions)`)
