// Deterministic Rolling VWAP checks with recorded reference fixture; run with `node indicators/rolling-vwap/rollingVwap.test.ts`.
import type { AnalysisPoint, Candle, CandleSeriesEngine, CandleSeriesListener, CandleSeriesRequest, CandleSeriesSubscription, Indicator, IndicatorOutput, NumericTolerance, ReferenceDataset, ValidationRecord } from '../../contracts/index.ts'
import { createIndicatorEngine, type IndicatorDataEngines, type IndicatorListener } from '../../engine/index.ts'
import { REFERENCE_CANDLES, REFERENCE_PERIOD, referenceRollingVwap } from './referenceOracle.ts'
import { createRollingVwapCalculation, ROLLING_VWAP_IDENTITY, ROLLING_VWAP_INPUTS, ROLLING_VWAP_OUTPUTS, ROLLING_VWAP_PARAMETERS, rollingVwapIndicator } from './rollingVwap.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
const TOLERANCE: NumericTolerance = { absolute: 1e-9, relative: 1e-12 }
const within = (actual: number, expected: number): boolean => Math.abs(actual - expected) <= TOLERANCE.absolute + TOLERANCE.relative * Math.abs(expected)
const throws = (action: () => unknown, message: string): void => { let threw = false; try { action() } catch { threw = true } check(threw, message) }
const candle = (time: number, high: number, low: number, close: number, volume: number): Candle => ({
  openTime: time, closeTime: time + 60_000, venue: 'fake', symbol: 'BTCUSDT', timeframe: '1m', open: close, high, low, close, volume,
})
class FakeCandles implements CandleSeriesEngine {
  readonly listeners = new Set<CandleSeriesListener>()
  calls = 0
  subscribeCandles(_request: CandleSeriesRequest, listener: CandleSeriesListener): CandleSeriesSubscription {
    this.calls += 1; this.listeners.add(listener); return { unsubscribe: () => { this.listeners.delete(listener) } }
  }
  emit(candles: readonly Candle[]): void { for (const listener of [...this.listeners]) listener.onCandles(candles) }
}
const noTrades: IndicatorDataEngines['trades'] = { subscribeTrades: () => ({ unsubscribe() {} }) }

equal(rollingVwapIndicator.identity.id, 'rolling-vwap', 'module identity uses the rolling VWAP ID')
equal(rollingVwapIndicator.placement, 'overlay', 'Rolling VWAP default placement is the price overlay')
same(ROLLING_VWAP_INPUTS, [{ key: 'candles', source: 'data', dataType: 'candles', fields: ['high', 'low', 'close', 'volume'] }], 'declares Candle inputs consumed by the formula')
same(ROLLING_VWAP_PARAMETERS, [{ key: 'period', label: 'Period', type: 'number', defaultValue: 20, min: 1, max: 1000 }], 'declares the period parameter with default 20 and domain')
same(ROLLING_VWAP_OUTPUTS, [{ key: 'value', label: 'Rolling VWAP', kind: 'line' }], 'declares one value line output series')
throws(() => createRollingVwapCalculation({ period: 0 }), 'period below minimum is rejected')
throws(() => createRollingVwapCalculation({ period: 1.5 }), 'non-integer period is rejected')
throws(() => createRollingVwapCalculation({ period: 1001 }), 'period above maximum is rejected')

// Reference validation: period 5 over the 12-candle fixture; first valid output at input index 4, 8 points compared.
const calculation = createRollingVwapCalculation({ period: REFERENCE_PERIOD })
const points = calculation.initialize({ candles: REFERENCE_CANDLES }).series[0].points
const expected: AnalysisPoint[] = REFERENCE_CANDLES.slice(REFERENCE_PERIOD - 1).map((item, offset) => ({
  time: item.openTime, value: referenceRollingVwap(REFERENCE_CANDLES, REFERENCE_PERIOD, offset + REFERENCE_PERIOD - 1),
}))
const RECORDED_VWAP = [42005.047839506172840, 42008.095, 42012.030864197530864, 42016.431547619047619, 42024.425757575757576, 42035.113636363636364, 42045.623563218390805, 42051.630447585394582]
check(expected.every((point, index) => within(point.value, RECORDED_VWAP[index])), 'exact-rational oracle matches recorded Python Decimal reference values')
same(points.map((point) => point.time), expected.map((point) => point.time), 'first valid point starts at index period - 1 and emits one point per later candle')
let maxAbsoluteError = 0
for (const [index, point] of points.entries()) maxAbsoluteError = Math.max(maxAbsoluteError, Math.abs(point.value - expected[index].value))
const passed = points.every((point, index) => within(point.value, expected[index].value))
const dataset: ReferenceDataset = { id: 'rolling-vwap-fixture-12-candles-period-5', reference: 'Exact-rational oracle (indicators/rolling-vwap/referenceOracle.ts, test-only) matching recorded Python Decimal values', sampleCount: REFERENCE_CANDLES.length, field: 'value' }
const record: ValidationRecord = {
  moduleId: ROLLING_VWAP_IDENTITY.id, version: ROLLING_VWAP_IDENTITY.version, parameters: { period: REFERENCE_PERIOD }, dataset, tolerance: TOLERANCE,
  firstValidIndex: REFERENCE_PERIOD - 1, comparedCount: expected.length, maxAbsoluteError, passed,
}
check(passed && record.firstValidIndex === 4 && record.comparedCount === 8 && record.maxAbsoluteError <= TOLERANCE.absolute, `Rolling VWAP reference validation passes (max error ${record.maxAbsoluteError})`)

// Warm-up and edge inputs: short history, unsorted history, zero volume and period 1.
same(createRollingVwapCalculation({ period: 5 }).initialize({ candles: REFERENCE_CANDLES.slice(0, 4) }).series[0].points, [], 'history shorter than period emits no point')
same(createRollingVwapCalculation({ period: 3 }).initialize({ candles: [REFERENCE_CANDLES[2], REFERENCE_CANDLES[0], REFERENCE_CANDLES[1]] }).series[0].points,
  [{ time: REFERENCE_CANDLES[2].openTime, value: referenceRollingVwap(REFERENCE_CANDLES, 3, 2) }], 'unsorted history initializes in ascending time order')
const base = REFERENCE_CANDLES[0].openTime, unit = createRollingVwapCalculation({ period: 1 })
same(unit.initialize({ candles: [candle(base, 10, 8, 9, 0)] }).series[0].points, [], 'zero-volume window emits no point')
same(unit.update('candles', candle(base + 60_000, 12, 10, 11, 2)).series[0].points, [{ time: base + 60_000, value: 11 }], 'period 1 emits HLC3 on the first positive-volume candle')
throws(() => unit.update('trades', REFERENCE_CANDLES[0]), 'unknown input key is rejected')
throws(() => unit.update('candles', { time: base, value: 1 }), 'non-Candle input value is rejected')

// Revisions: newest candle fast path and older candle recomputation against the oracle.
const revisedLast = REFERENCE_CANDLES.map((item, index) => index === REFERENCE_CANDLES.length - 1 ? { ...item, high: item.high + 16, close: item.close + 12 } : item)
const revision = createRollingVwapCalculation({ period: REFERENCE_PERIOD })
revision.initialize({ candles: REFERENCE_CANDLES })
const afterLast = revision.update('candles', revisedLast[revisedLast.length - 1])
check(within(afterLast.series[0].points.at(-1)?.value ?? Number.NaN, referenceRollingVwap(revisedLast, REFERENCE_PERIOD, revisedLast.length - 1)), 'revising newest candle updates the last window value')
const revisedEarlier = revisedLast.map((item, index) => index === 2 ? { ...item, high: item.high + 20, close: item.close - 5 } : item)
const afterEarlier = revision.update('candles', revisedEarlier[2])
same(afterEarlier.series[0].points.map((point) => point.time), expected.map((point) => point.time), 'revising an older candle keeps output times')
for (const [offset, point] of afterEarlier.series[0].points.entries()) check(within(point.value, referenceRollingVwap(revisedEarlier, REFERENCE_PERIOD, offset + REFERENCE_PERIOD - 1)), `revising an older candle updates output ${offset}`)

// Shared calculation reuse through the Indicator Engine: equivalent requests share one calculation and stream.
{
  let created = 0
  const counted: Indicator = { ...rollingVwapIndicator, createCalculation(parameters) { created += 1; return rollingVwapIndicator.createCalculation(parameters) } }
  const candles = new FakeCandles(), engine = createIndicatorEngine([counted], { trades: noTrades, candles })
  const selection = { connectorId: 'reference-fixture', dataType: 'candles' as const, instrument: 'BTCUSDT' }
  const request = (period?: number) => ({
    moduleId: 'rolling-vwap', ...(period === undefined ? {} : { parameters: { period } }),
    inputs: { candles: { source: 'data' as const, selection, timeframe: '1m' as const } },
  })
  const first: IndicatorOutput[] = [], second: IndicatorOutput[] = [], third: IndicatorOutput[] = []
  const listener = (bucket: IndicatorOutput[]): IndicatorListener => ({ onOutput: (output) => bucket.push(output) })
  const subA = engine.subscribeIndicator(request(REFERENCE_PERIOD), listener(first)), subB = engine.subscribeIndicator(request(REFERENCE_PERIOD), listener(second))
  equal(`${created}/${candles.calls}`, '1/1', 'identical Rolling VWAP requests share one calculation and one candle subscription')
  candles.emit(REFERENCE_CANDLES)
  check(first.at(-1) === second.at(-1), 'equivalent subscribers receive the same shared result')
  same(first.at(-1)?.series[0].points, points, 'shared engine result matches the direct calculation')
  const subC = engine.subscribeIndicator(request(3), listener(third))
  equal(`${created}/${candles.calls}/${third.length}`, '2/2/0', 'a different period creates a distinct calculation')
  candles.emit(REFERENCE_CANDLES)
  equal(third.at(-1)?.series[0].points.length, REFERENCE_CANDLES.length - 2, 'the distinct period uses its own warm-up window')
  subA.unsubscribe(); subB.unsubscribe(); subC.unsubscribe()
  equal(candles.listeners.size, 0, 'releasing last subscribers stops every candle listener')
}
console.log(`PASS: rolling VWAP checks (${checks} assertions)`)
