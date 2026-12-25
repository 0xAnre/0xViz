// Deterministic Rolling VWAP Distance checks with composed Rolling VWAP; run with `node indicators/rolling-vwap-distance/rollingVwapDistance.test.ts`.
import type { AnalysisPoint, Candle, CandleSeriesEngine, CandleSeriesListener, CandleSeriesRequest, CandleSeriesSubscription, Indicator, IndicatorOutput, NumericTolerance, ReferenceDataset, ValidationRecord } from '../../contracts/index.ts'
import { createIndicatorEngine, type IndicatorDataEngines } from '../../engine/index.ts'
import { REFERENCE_CANDLES, REFERENCE_PERIOD, referenceRollingVwap, referenceRollingVwapDistance } from '../rolling-vwap/referenceOracle.ts'
import { rollingVwapIndicator } from '../rolling-vwap/rollingVwap.ts'
import { createRollingVwapDistanceCalculation, ROLLING_VWAP_DISTANCE_IDENTITY, ROLLING_VWAP_DISTANCE_INPUTS, ROLLING_VWAP_DISTANCE_OUTPUTS, ROLLING_VWAP_DISTANCE_PARAMETERS, rollingVwapDistanceIndicator } from './rollingVwapDistance.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
const TOLERANCE: NumericTolerance = { absolute: 1e-9, relative: 1e-12 }
const within = (actual: number, expected: number): boolean => Math.abs(actual - expected) <= TOLERANCE.absolute + TOLERANCE.relative * Math.abs(expected)
const throws = (action: () => unknown, message: string): void => { let threw = false; try { action() } catch { threw = true } check(threw, message) }
function checkPoints(actual: readonly AnalysisPoint[], expected: readonly AnalysisPoint[], message: string): void {
  same(actual.map((point) => point.time), expected.map((point) => point.time), message)
  for (const [index, point] of actual.entries()) check(within(point.value, expected[index].value), `${message}: value ${index}`)
}
class FakeCandles implements CandleSeriesEngine {
  readonly listeners = new Set<CandleSeriesListener>()
  calls = 0
  subscribeCandles(_request: CandleSeriesRequest, listener: CandleSeriesListener): CandleSeriesSubscription {
    this.calls += 1; this.listeners.add(listener); return { unsubscribe: () => { this.listeners.delete(listener) } }
  }
  emit(candles: readonly Candle[]): void { for (const listener of [...this.listeners]) listener.onCandles(candles) }
}
const noTrades: IndicatorDataEngines['trades'] = { subscribeTrades: () => ({ unsubscribe() {} }) }

equal(rollingVwapDistanceIndicator.identity.id, 'rolling-vwap-distance', 'module identity uses the rolling VWAP distance ID')
equal(rollingVwapDistanceIndicator.placement, 'pane', 'Rolling VWAP Distance default placement is a separate pane')
same(ROLLING_VWAP_DISTANCE_INPUTS, [
  { key: 'candles', source: 'data', dataType: 'candles', fields: ['close'] },
  { key: 'vwap', source: 'indicator', moduleId: 'rolling-vwap', fields: ['value'] },
], 'declares candle close plus the upstream rolling-vwap value output')
same(ROLLING_VWAP_DISTANCE_PARAMETERS, [], 'distance has no own parameters; period lives on the upstream binding')
same(ROLLING_VWAP_DISTANCE_OUTPUTS, [{ key: 'value', label: 'Rolling VWAP Distance', kind: 'line' }], 'declares one value line output series')

// Reference validation: upstream period 5 Rolling VWAP over the 12-candle fixture; 8 distance points compared.
const vwapPoints: AnalysisPoint[] = REFERENCE_CANDLES.slice(REFERENCE_PERIOD - 1).map((item, offset) => ({
  time: item.openTime, value: referenceRollingVwap(REFERENCE_CANDLES, REFERENCE_PERIOD, offset + REFERENCE_PERIOD - 1),
}))
const calculation = createRollingVwapDistanceCalculation({})
const points = calculation.initialize({ candles: REFERENCE_CANDLES, vwap: vwapPoints }).series[0].points
const expected: AnalysisPoint[] = REFERENCE_CANDLES.slice(REFERENCE_PERIOD - 1).map((item, offset) => ({
  time: item.openTime, value: referenceRollingVwapDistance(REFERENCE_CANDLES, REFERENCE_PERIOD, offset + REFERENCE_PERIOD - 1),
}))
const RECORDED_DISTANCE = [0.012979774513432, 0.064047179478146, 0.031465119706304, 0.057283428159944, 0.019808105105974, 0.036008856232208, 0.058570749330383, 0.016930502667380]
check(expected.every((point, index) => within(point.value, RECORDED_DISTANCE[index])), 'exact-rational oracle matches recorded Python Decimal distance values')
checkPoints(points, expected, 'distance points align with candle times and match the exact-rational reference')
let maxAbsoluteError = 0
for (const [index, point] of points.entries()) maxAbsoluteError = Math.max(maxAbsoluteError, Math.abs(point.value - expected[index].value))
const passed = points.every((point, index) => within(point.value, expected[index].value))
const dataset: ReferenceDataset = {
  id: 'rolling-vwap-distance-fixture-12-candles-period-5', sampleCount: REFERENCE_CANDLES.length, field: 'value',
  reference: 'Exact-rational oracle (indicators/rolling-vwap/referenceOracle.ts, test-only) matching recorded Python Decimal values with upstream period 5',
}
const record: ValidationRecord = {
  moduleId: ROLLING_VWAP_DISTANCE_IDENTITY.id, version: ROLLING_VWAP_DISTANCE_IDENTITY.version, parameters: { period: REFERENCE_PERIOD },
  dataset, tolerance: TOLERANCE, firstValidIndex: REFERENCE_PERIOD - 1, comparedCount: expected.length, maxAbsoluteError, passed,
}
check(passed && record.firstValidIndex === 4 && record.comparedCount === 8 && record.maxAbsoluteError <= TOLERANCE.absolute, `Rolling VWAP Distance reference validation passes (max error ${record.maxAbsoluteError})`)

// Warm-up, missing inputs, zero VWAP and arbitrary input order.
const edge = createRollingVwapDistanceCalculation({})
same(edge.initialize({ candles: REFERENCE_CANDLES.slice(0, REFERENCE_PERIOD - 1) }).series[0].points, [], 'candles without upstream Rolling VWAP emit no points')
const firstTime = REFERENCE_CANDLES[1].openTime
same(edge.update('vwap', { time: firstTime, value: 0 }).series[0].points, [], 'zero Rolling VWAP emits no point')
const firstClose = REFERENCE_CANDLES[1].close
const validPoint = edge.update('vwap', { time: firstTime, value: 100 }).series[0].points
check(validPoint.length === 1 && validPoint[0].time === firstTime && within(validPoint[0].value, firstClose - 100), 'a later non-zero Rolling VWAP point computes percentage distance')
const movedClose = edge.update('candles', { ...REFERENCE_CANDLES[1], close: firstClose + 10 }).series[0].points
check(movedClose.length === 1 && within(movedClose[0].value, firstClose + 10 - 100), 'revising the candle close updates the existing distance point')
const ordered = createRollingVwapDistanceCalculation({})
ordered.initialize({ candles: [], vwap: [] })
same(ordered.update('vwap', { time: firstTime, value: 100 }).series[0].points, [], 'upstream VWAP before its candle emits no point')
const afterClose = ordered.update('candles', { ...REFERENCE_CANDLES[1], close: 110 }).series[0].points
check(afterClose.length === 1 && within(afterClose[0].value, 10), 'a candle arriving after its VWAP completes the distance point')
throws(() => edge.update('trades', REFERENCE_CANDLES[0]), 'unknown input key is rejected')
throws(() => edge.update('vwap', REFERENCE_CANDLES[0]), 'non-AnalysisPoint vwap input is rejected')

// Composition: distance consumes the shared Rolling VWAP calculation instead of recomputing it.
{
  let vwapCreated = 0, distanceCreated = 0
  const vwapModule: Indicator = { ...rollingVwapIndicator, createCalculation(parameters) { vwapCreated += 1; return rollingVwapIndicator.createCalculation(parameters) } }
  const distanceModule: Indicator = { ...rollingVwapDistanceIndicator, createCalculation(parameters) { distanceCreated += 1; return rollingVwapDistanceIndicator.createCalculation(parameters) } }
  const candles = new FakeCandles(), engine = createIndicatorEngine([vwapModule, distanceModule], { trades: noTrades, candles })
  const selection = { connectorId: 'reference-fixture', dataType: 'candles' as const, instrument: 'BTCUSDT' }
  const data = { source: 'data' as const, selection, timeframe: '1m' as const }
  const composedOutput: IndicatorOutput[] = [], directOutput: IndicatorOutput[] = []
  const composedSub = engine.subscribeIndicator({
    moduleId: 'rolling-vwap-distance',
    inputs: { candles: data, vwap: { source: 'indicator', parameters: { period: REFERENCE_PERIOD }, inputs: { candles: data } } },
  }, { onOutput: (output) => composedOutput.push(output) })
  const directSub = engine.subscribeIndicator({
    moduleId: 'rolling-vwap', parameters: { period: REFERENCE_PERIOD }, inputs: { candles: data },
  }, { onOutput: (output) => directOutput.push(output) })
  equal(`${vwapCreated}/${distanceCreated}/${candles.calls}`, '1/1/2', 'composed and direct requests share one Rolling VWAP calculation and one candle input each')
  candles.emit(REFERENCE_CANDLES)
  checkPoints(directOutput.at(-1)?.series[0].points ?? [], vwapPoints, 'direct Rolling VWAP output matches the reference')
  checkPoints(composedOutput.at(-1)?.series[0].points ?? [], expected, 'composed distance output matches the reference')
  directSub.unsubscribe(); composedSub.unsubscribe()
  equal(candles.listeners.size, 0, 'releasing both subscriptions stops all candle listeners')
}
console.log(`PASS: rolling VWAP distance checks (${checks} assertions)`)
