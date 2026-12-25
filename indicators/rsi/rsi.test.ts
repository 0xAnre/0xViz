/** Deterministic RSI checks: contract declarations, TA-Lib 0.8.4 reference validation, thresholds, warm-up, edge inputs and shared engine reuse. */
import type {
  Candle, CandleSeriesEngine, CandleSeriesListener, CandleSeriesRequest, CandleSeriesSubscription, IndicatorOutput, IndicatorParameters, NumericTolerance, ReferenceDataset, ValidationRecord,
} from '../../contracts/index.ts'
import { createIndicatorEngine, type IndicatorListener, type IndicatorRequest } from '../../engine/index.ts'
import rsiIndicator, { RSI_DEFAULT_LOWER, RSI_DEFAULT_PERIOD, RSI_DEFAULT_UPPER, RSI_ID } from './rsi.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)

const T0 = 1_700_000_000_000, MINUTE = 60_000
/** Deterministic 40-candle close fixture; reference values are generated outside the browser bundle. */
const CLOSES = [
  42000, 42050, 42025, 42075, 42100, 42080, 42040, 42060, 42120, 42150, 42130, 42170, 42100, 42090, 42140, 42180, 42220, 42190, 42250, 42210,
  42160, 42180, 42200, 42140, 42100, 42130, 42170, 42210, 42190, 42230, 42280, 42240, 42200, 42160, 42190, 42230, 42260, 42220, 42180, 42200,
]
/** TA-Lib 0.8.4 RSI(timeperiod=14) over CLOSES, starting at index 14 (first valid candle). */
const RSI_REFERENCE = [
  63.72549019607844, 66.55076495132127, 69.13927549106702, 65.071997713224, 68.99986875814467, 63.8451518103131, 58.01119675216411, 59.60137713248185,
  61.18445846262649, 54.30882086154196, 50.25430889390714, 53.083361651533366, 56.625333810293256, 59.886642821516624, 57.55638485937866, 60.83845967938244,
  64.53064966205191, 59.682810416119814, 55.21567381923362, 51.09697670808304, 53.87586844654342, 57.35541929369944, 59.804581167990214, 55.24844087757129,
  51.05932487769679, 52.97908991533519,
]
const candle = (index: number, close: number): Candle => ({
  openTime: T0 + index * MINUTE, closeTime: T0 + index * MINUTE + MINUTE - 1, venue: 'fixture', symbol: 'BTCUSDT', timeframe: '1m', open: close, high: close, low: close, close, volume: 1,
})
const FIXTURE = CLOSES.map((close, index) => candle(index, close))
const pointsOf = (output: IndicatorOutput) => output.series[0].points
const seriesOf = (closes: readonly number[], period = 14): IndicatorOutput => rsiIndicator.createCalculation({ period }).initialize({ candles: closes.map((close, index) => candle(index, close)) })

// Contract declarations and rendering metadata.
same(rsiIndicator.identity, { id: 'rsi', displayName: 'RSI', version: '0.1.0', author: '0xViz' }, 'RSI identity mirrors registry metadata'); equal(rsiIndicator.identity.id, RSI_ID, 'identity uses the rsi module ID')
same(rsiIndicator.inputs, [{ key: 'candles', source: 'data', dataType: 'candles', fields: ['close'] }], 'input consumes candle closes')
same(rsiIndicator.parameters, [
  { key: 'period', label: 'Period', type: 'number', defaultValue: 14, min: 2, max: 200 },
  { key: 'upper', label: 'Upper threshold', type: 'number', defaultValue: 70, min: 0, max: 100 },
  { key: 'lower', label: 'Lower threshold', type: 'number', defaultValue: 30, min: 0, max: 100 },
], 'period and adjustable upper/lower thresholds declare defaults and UI domains')
same(rsiIndicator.outputs, [{ key: 'value', label: 'RSI', kind: 'line' }], 'output declares one RSI line series'); equal(rsiIndicator.placement, 'pane', 'RSI placement is a separate pane with its own scale')
equal(`${RSI_DEFAULT_PERIOD}/${RSI_DEFAULT_UPPER}/${RSI_DEFAULT_LOWER}`, '14/70/30', 'default period and thresholds are 14/70/30')

// Reference validation against TA-Lib 0.8.4 over the deterministic fixture.
const reference: ReferenceDataset = { id: 'deterministic-40-candle-close-fixture', reference: 'TA-Lib 0.8.4', sampleCount: CLOSES.length, field: 'close' }
const tolerance: NumericTolerance = { absolute: 1e-6, relative: 1e-9 }
const historyOutput = rsiIndicator.createCalculation({ period: 14 }).initialize({ candles: FIXTURE })
const points = pointsOf(historyOutput)
equal(points.length, RSI_REFERENCE.length, 'reference comparison covers every post-warm-up RSI point'); equal(points[0].time, T0 + 14 * MINUTE, 'first valid RSI candle is index period')
let maxAbsoluteError = 0, withinTolerance = true
for (let i = 0; i < RSI_REFERENCE.length; i += 1) {
  const expected = RSI_REFERENCE[i], error = Math.abs(points[i].value - expected)
  if (error > maxAbsoluteError) maxAbsoluteError = error
  if (error > tolerance.absolute + tolerance.relative * Math.abs(expected)) withinTolerance = false
  equal(points[i].time, T0 + (14 + i) * MINUTE, `RSI point ${i} carries its candle openTime`)
}
check(withinTolerance, `RSI matches TA-Lib 0.8.4 within recorded tolerance (max error ${maxAbsoluteError})`)
const record: ValidationRecord = { moduleId: 'rsi', version: '0.1.0', parameters: { period: 14, upper: 70, lower: 30 }, dataset: reference, tolerance, firstValidIndex: 14, comparedCount: RSI_REFERENCE.length, maxAbsoluteError, passed: withinTolerance }
equal(record.passed, true, 'validation record passes'); equal(record.firstValidIndex + record.comparedCount, reference.sampleCount, 'validation record covers the post-warm-up suffix')

// Adjustable thresholds, warm-up and edge inputs.
same(pointsOf(rsiIndicator.createCalculation({ period: 14, upper: 80, lower: 20 }).initialize({ candles: FIXTURE })), points, 'adjusted thresholds keep the same RSI series values')
same(pointsOf(rsiIndicator.createCalculation({ period: 40 }).initialize({ candles: FIXTURE })), [], 'period equal to history length yields no points')
same(pointsOf(rsiIndicator.createCalculation({ period: 14 }).initialize({ candles: [] })), [], 'empty history yields an empty series'); same(pointsOf(rsiIndicator.createCalculation({ period: 14 }).initialize({})), [], 'missing candles history yields an empty series')
same(pointsOf(seriesOf(Array.from({ length: 8 }, () => 100), 5)).map((point) => point.value), [50, 50, 50], 'flat window reports neutral 50 (TA-Lib 0.8.4 convention)')
same(pointsOf(seriesOf(Array.from({ length: 8 }, (_, i) => 100 + i), 5)).map((point) => point.value), [100, 100, 100], 'all gains report RSI 100'); same(pointsOf(seriesOf(Array.from({ length: 8 }, (_, i) => 100 - i), 5)).map((point) => point.value), [0, 0, 0], 'all losses report RSI 0')
const streamed = rsiIndicator.createCalculation({ period: 14 })
equal(pointsOf(streamed.initialize({ candles: [] })).length, 0, 'empty initialize starts with no points')
let lastOutput = streamed.update('candles', FIXTURE[0])
for (let i = 1; i < FIXTURE.length; i += 1) lastOutput = streamed.update('candles', FIXTURE[i])
same(lastOutput, historyOutput, 'candle-by-candle updates equal history initialization')
const replacement = { ...FIXTURE[FIXTURE.length - 1], close: 42300 }
const replaced = streamed.update('candles', replacement)
equal(pointsOf(replaced).length, points.length, 'replacing the latest candle does not append a duplicate point')
check(pointsOf(replaced).at(-1)!.value !== points.at(-1)!.value, 'replacement recomputes the RSI from the changed close')
same(replaced, rsiIndicator.createCalculation({ period: 14 }).initialize({ candles: [...FIXTURE.slice(0, -1), replacement] }), 'replacing the latest candle equals seeded recomputation')
const earlier = { ...FIXTURE[20], close: 42000 }
same(streamed.update('candles', earlier), rsiIndicator.createCalculation({ period: 14 }).initialize({ candles: FIXTURE.map((item, i) => i === 20 ? earlier : i === FIXTURE.length - 1 ? replacement : item) }), 'replacing an earlier candle recomputes the sorted suffix')
for (const period of [1, 2.5, 201, Number.NaN]) {
  let threw = false
  try { rsiIndicator.createCalculation({ period }) } catch { threw = true }
  check(threw, `invalid RSI period ${period} is rejected`)
}
for (const [upper, lower] of [[70, 70], [30, 70], [101, 30], [70, -1]]) {
  let threw = false
  try { rsiIndicator.createCalculation({ upper, lower }) } catch { threw = true }
  check(threw, `invalid RSI thresholds ${upper}/${lower} are rejected`)
}
let threwKey = false, threwValue = false
try { streamed.update('trades', FIXTURE[0]) } catch { threwKey = true }
try { streamed.update('candles', { time: 1, value: 2 }) } catch { threwValue = true }
check(threwKey, 'RSI rejects an undeclared input key'); check(threwValue, 'RSI rejects a non-candle input value')

// Shared calculation reuse through the #27 indicator engine.
const dataListeners: CandleSeriesListener[] = []
const candlesEngine: CandleSeriesEngine = { subscribeCandles(_request: CandleSeriesRequest, listener: CandleSeriesListener): CandleSeriesSubscription { dataListeners.push(listener); return { unsubscribe() {} } } }
const engine = createIndicatorEngine([rsiIndicator], { candles: candlesEngine, trades: { subscribeTrades: () => ({ unsubscribe() {} }) } })
const request = (parameters?: IndicatorParameters): IndicatorRequest => ({
  moduleId: RSI_ID, ...(parameters ? { parameters } : {}),
  inputs: { candles: { source: 'data', selection: { connectorId: 'fixture', dataType: 'candles', instrument: 'BTCUSDT' }, timeframe: '1m' } },
})
const listen = (): { outputs: IndicatorOutput[]; listener: IndicatorListener } => { const outputs: IndicatorOutput[] = []; return { outputs, listener: { onOutput: (output) => { outputs.push(output) } } } }
const first = listen(), second = listen(), third = listen(), other = listen()
engine.subscribeIndicator(request({ period: 14, upper: 80, lower: 20 }), first.listener); engine.subscribeIndicator(request({ period: 14, upper: 80, lower: 20 }), second.listener)
engine.subscribeIndicator(request(), third.listener); engine.subscribeIndicator(request({ period: 5 }), other.listener)
equal(dataListeners.length, 3, 'identical RSI requests share one calculation; differing thresholds or period add calculations')
for (const listener of dataListeners) listener.onCandles(FIXTURE)
same(pointsOf(first.outputs.at(-1)!), points, 'engine shared calculation output matches the reference-validated series')
check(first.outputs.at(-1) === second.outputs.at(-1), 'identical custom-threshold requests receive one shared result object')
check(first.outputs.at(-1) !== third.outputs.at(-1), 'differing thresholds use distinct calculations'); check(first.outputs.at(-1) !== other.outputs.at(-1), 'differing periods use distinct calculations')
equal(pointsOf(other.outputs.at(-1)!).length, FIXTURE.length - 5, 'period 5 calculation has its own warm-up length')
for (const listener of dataListeners) listener.onCandles([...FIXTURE.slice(0, -1), replacement])
equal(`${first.outputs.length}/${second.outputs.length}/${third.outputs.length}/${other.outputs.length}`, '2/2/2/2', 'each subscriber receives the live candle update once')
same(pointsOf(first.outputs.at(-1)!).at(-1), { time: replacement.openTime, value: pointsOf(replaced).at(-1)!.value }, 'shared update publishes the recomputed latest RSI point')

console.log(`PASS: RSI checks (${checks} assertions; TA-Lib 0.8.4 RSI(14) max |error| ${maxAbsoluteError.toExponential(2)})`)
