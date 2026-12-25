/** Deterministic EMA checks: contract declarations, TA-Lib 0.8.4 reference validation, warm-up, edge inputs and shared engine reuse. */
import type {
  Candle, CandleSeriesEngine, CandleSeriesListener, CandleSeriesRequest, CandleSeriesSubscription, IndicatorOutput, IndicatorParameters, NumericTolerance, ReferenceDataset, ValidationRecord,
} from '../../contracts/index.ts'
import { createIndicatorEngine, type IndicatorListener, type IndicatorRequest } from '../../engine/index.ts'
import emaIndicator, { EMA_DEFAULT_PERIOD, EMA_ID } from './ema.ts'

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
/** TA-Lib 0.8.4 EMA(timeperiod=13) over CLOSES, starting at index 12 (first valid candle). */
const EMA_REFERENCE = [
  42084.61538461538, 42085.38461538462, 42093.18681318682, 42105.58869701727, 42121.93316887195, 42131.65700189024, 42148.56314447735, 42157.339838123444,
  42157.71986124867, 42160.902738213146, 42166.48806132555, 42162.70405256476, 42153.7463307698, 42150.35399780268, 42153.16056954516, 42161.28048818156,
  42165.383275584194, 42174.61423621502, 42189.66934532716, 42196.85943885185, 42197.30809044444, 42191.97836323809, 42191.69573991837, 42197.167777072886,
  42206.143808919616, 42208.12326478824, 42204.10565553278, 42203.519133313814,
]
const candle = (index: number, close: number): Candle => ({
  openTime: T0 + index * MINUTE, closeTime: T0 + index * MINUTE + MINUTE - 1, venue: 'fixture', symbol: 'BTCUSDT', timeframe: '1m', open: close, high: close, low: close, close, volume: 1,
})
const FIXTURE = CLOSES.map((close, index) => candle(index, close))
const pointsOf = (output: IndicatorOutput) => output.series[0].points

// Contract declarations and rendering metadata.
same(emaIndicator.identity, { id: 'ema', displayName: 'EMA', version: '0.1.0', author: '0xViz' }, 'EMA identity mirrors registry metadata'); equal(emaIndicator.identity.id, EMA_ID, 'identity uses the ema module ID')
same(emaIndicator.inputs, [{ key: 'candles', source: 'data', dataType: 'candles', fields: ['close'] }], 'input consumes candle closes')
same(emaIndicator.parameters, [{ key: 'period', label: 'Period', type: 'number', defaultValue: 13, min: 1, max: 1000 }], 'period parameter declares default 13 and UI domain'); equal(EMA_DEFAULT_PERIOD, 13, 'default EMA period is 13')
same(emaIndicator.outputs, [{ key: 'value', label: 'EMA', kind: 'line' }], 'output declares one EMA line series'); equal(emaIndicator.placement, 'overlay', 'EMA placement is the candle price-pane overlay')

// Reference validation against TA-Lib 0.8.4 over the deterministic fixture.
const reference: ReferenceDataset = { id: 'deterministic-40-candle-close-fixture', reference: 'TA-Lib 0.8.4', sampleCount: CLOSES.length, field: 'close' }
const tolerance: NumericTolerance = { absolute: 1e-6, relative: 1e-9 }
const historyOutput = emaIndicator.createCalculation({ period: 13 }).initialize({ candles: FIXTURE })
const points = pointsOf(historyOutput)
equal(points.length, EMA_REFERENCE.length, 'reference comparison covers every post-warm-up EMA point'); equal(points[0].time, T0 + 12 * MINUTE, 'first valid EMA candle is index period - 1')
let maxAbsoluteError = 0, withinTolerance = true
for (let i = 0; i < EMA_REFERENCE.length; i += 1) {
  const expected = EMA_REFERENCE[i], error = Math.abs(points[i].value - expected)
  if (error > maxAbsoluteError) maxAbsoluteError = error
  if (error > tolerance.absolute + tolerance.relative * Math.abs(expected)) withinTolerance = false
  equal(points[i].time, T0 + (12 + i) * MINUTE, `EMA point ${i} carries its candle openTime`)
}
check(withinTolerance, `EMA matches TA-Lib 0.8.4 within recorded tolerance (max error ${maxAbsoluteError})`)
const record: ValidationRecord = { moduleId: 'ema', version: '0.1.0', parameters: { period: 13 }, dataset: reference, tolerance, firstValidIndex: 12, comparedCount: EMA_REFERENCE.length, maxAbsoluteError, passed: withinTolerance }
equal(record.passed, true, 'validation record passes'); equal(record.firstValidIndex + record.comparedCount, reference.sampleCount, 'validation record covers the post-warm-up suffix')

// Warm-up, edge inputs and streaming equals history initialization.
same(pointsOf(emaIndicator.createCalculation({ period: 100 }).initialize({ candles: FIXTURE })), [], 'period longer than history yields no points')
same(pointsOf(emaIndicator.createCalculation({ period: 13 }).initialize({ candles: [] })), [], 'empty history yields an empty series'); same(pointsOf(emaIndicator.createCalculation({ period: 13 }).initialize({})), [], 'missing candles history yields an empty series')
same(pointsOf(emaIndicator.createCalculation({ period: 1 }).initialize({ candles: FIXTURE.slice(0, 3) })).map((point) => point.value), CLOSES.slice(0, 3), 'period 1 EMA equals each close from the first candle')
const streamed = emaIndicator.createCalculation({ period: 13 })
equal(pointsOf(streamed.initialize({ candles: [] })).length, 0, 'empty initialize starts with no points')
let lastOutput = streamed.update('candles', FIXTURE[0])
for (let i = 1; i < FIXTURE.length; i += 1) lastOutput = streamed.update('candles', FIXTURE[i])
same(lastOutput, historyOutput, 'candle-by-candle updates equal history initialization')
const replacement = { ...FIXTURE[FIXTURE.length - 1], close: 42500 }
const replaced = streamed.update('candles', replacement)
const afterLast = pointsOf(replaced).at(-1)!
equal(pointsOf(replaced).length, points.length, 'replacing the latest candle does not append a duplicate point'); equal(afterLast.time, FIXTURE[FIXTURE.length - 1].openTime, 'replacement keeps the candle openTime')
check(afterLast.value !== points.at(-1)!.value, 'replacement recomputes the EMA from the changed close')
same(replaced, emaIndicator.createCalculation({ period: 13 }).initialize({ candles: [...FIXTURE.slice(0, -1), replacement] }), 'replacing the latest candle equals seeded recomputation')
const earlier = { ...FIXTURE[20], close: 42100 }
same(streamed.update('candles', earlier), emaIndicator.createCalculation({ period: 13 }).initialize({ candles: FIXTURE.map((item, i) => i === 20 ? earlier : i === FIXTURE.length - 1 ? replacement : item) }), 'replacing an earlier candle recomputes the sorted suffix')
for (const period of [0, -1, 1.5, 1001, Number.NaN]) {
  let threw = false
  try { emaIndicator.createCalculation({ period }) } catch { threw = true }
  check(threw, `invalid EMA period ${period} is rejected`)
}
let threwKey = false, threwValue = false
try { streamed.update('trades', FIXTURE[0]) } catch { threwKey = true }
try { streamed.update('candles', { time: 1, value: 2 }) } catch { threwValue = true }
check(threwKey, 'EMA rejects an undeclared input key'); check(threwValue, 'EMA rejects a non-candle input value')

// Shared calculation reuse through the #27 indicator engine.
const dataListeners: CandleSeriesListener[] = []
const candlesEngine: CandleSeriesEngine = { subscribeCandles(_request: CandleSeriesRequest, listener: CandleSeriesListener): CandleSeriesSubscription { dataListeners.push(listener); return { unsubscribe() {} } } }
const engine = createIndicatorEngine([emaIndicator], { candles: candlesEngine, trades: { subscribeTrades: () => ({ unsubscribe() {} }) } })
const request = (parameters?: IndicatorParameters): IndicatorRequest => ({
  moduleId: EMA_ID, ...(parameters ? { parameters } : {}),
  inputs: { candles: { source: 'data', selection: { connectorId: 'fixture', dataType: 'candles', instrument: 'BTCUSDT' }, timeframe: '1m' } },
})
const listen = (): { outputs: IndicatorOutput[]; listener: IndicatorListener } => { const outputs: IndicatorOutput[] = []; return { outputs, listener: { onOutput: (output) => { outputs.push(output) } } } }
const first = listen(), second = listen(), other = listen()
engine.subscribeIndicator(request({ period: 13 }), first.listener); engine.subscribeIndicator(request(), second.listener); engine.subscribeIndicator(request({ period: 5 }), other.listener)
equal(dataListeners.length, 2, 'identical EMA requests share one calculation; a different period adds one')
for (const listener of dataListeners) listener.onCandles(FIXTURE)
same(pointsOf(first.outputs.at(-1)!), points, 'engine shared calculation output matches the reference-validated series')
check(first.outputs.at(-1) === second.outputs.at(-1), 'identical requests receive one shared result object'); check(first.outputs.at(-1) !== other.outputs.at(-1), 'differing periods use distinct calculations')
equal(pointsOf(other.outputs.at(-1)!).length, FIXTURE.length - 4, 'period 5 calculation has its own warm-up length')
for (const listener of dataListeners) listener.onCandles([...FIXTURE.slice(0, -1), replacement])
equal(`${first.outputs.length}/${second.outputs.length}/${other.outputs.length}`, '2/2/2', 'each subscriber receives the live candle update once')
same(pointsOf(first.outputs.at(-1)!).at(-1), { time: replacement.openTime, value: afterLast.value }, 'shared update publishes the recomputed latest EMA point')

console.log(`PASS: EMA checks (${checks} assertions; TA-Lib 0.8.4 EMA(13) max |error| ${maxAbsoluteError.toExponential(2)})`)
