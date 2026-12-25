// Deterministic Indicator Contract checks: inputs, parameters, calculation hooks, output and placement.
import type {
  AnalysisPoint, Candle, Indicator, IndicatorCalculation, IndicatorInput, IndicatorOutput,
  IndicatorParameterDefinition,
} from './index.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)

const inputs: readonly IndicatorInput[] = [
  { key: 'candles', source: 'data', dataType: 'candles', fields: ['close'] },
  { key: 'vwap', source: 'indicator', moduleId: 'rolling-vwap', fields: ['value'] },
]
const parameters: readonly IndicatorParameterDefinition[] = [
  { key: 'period', label: 'Period', type: 'number', defaultValue: 100, min: 1, max: 1000 },
  { key: 'bands', label: 'Bands', type: 'boolean', defaultValue: false },
  { key: 'seed', label: 'Seed', type: 'select', defaultValue: 'mean', options: ['mean', 'first'] },
]
const candle = (openTime: number, close: number): Candle => ({
  openTime, closeTime: openTime + 59_999, venue: 'binance-usdm', symbol: 'BTCUSDT', timeframe: '1m', open: close, high: close, low: close, close, volume: 1,
})
const createCalculation = (): IndicatorCalculation => {
  let output: IndicatorOutput = { series: [{ key: 'value', points: [] }] }
  return {
    initialize(history) {
      const historyCandles = (history.candles ?? []) as readonly Candle[]
      output = { series: [{ key: 'value', points: historyCandles.map((item) => ({ time: item.openTime, value: item.close })) }] }
      return output
    },
    update(inputKey, value) {
      if (inputKey !== 'candles' || !('close' in value)) throw new Error('FAIL: calculation consumes the declared candles input')
      checks += 1
      const point: AnalysisPoint = { time: value.openTime, value: value.close }
      output = { series: [{ key: 'value', points: [...output.series[0].points, point] }] }
      return output
    },
  }
}
const identity = { id: 'ema', displayName: 'EMA', version: '0.1.0', author: '0xViz' }
const ema: Indicator = {
  identity, inputs, parameters, outputs: [{ key: 'value', label: 'EMA', kind: 'line' }], placement: 'overlay',
  createCalculation() { return createCalculation() },
}
same(ema.identity, identity, 'indicator exposes its module identity')
same(ema.inputs, inputs, 'indicator declares raw-data and upstream-indicator inputs')
same(ema.parameters, parameters, 'indicator declares parameter defaults and UI domain')
same(ema.outputs, [{ key: 'value', label: 'EMA', kind: 'line' }], 'indicator declares its named output series')
equal(ema.placement, 'overlay', 'EMA default chart placement is the price-pane overlay')
const panePlacement: Indicator['placement'] = 'pane'
equal(panePlacement, 'pane', 'pane placement is available for separate-scale indicators')
same(JSON.parse(JSON.stringify({ inputs, parameters, outputs: ema.outputs })), { inputs, parameters, outputs: ema.outputs }, 'indicator declarations serialize as plain JSON without loss')

const calculation = ema.createCalculation({ period: 2 })
const first = candle(1_700_000_000_000, 42_000)
const second = candle(1_700_000_060_000, 42_010)
same(calculation.initialize({ candles: [first] }), { series: [{ key: 'value', points: [{ time: 1_700_000_000_000, value: 42_000 }] }] }, 'initialize seeds output from available history')
same(
  calculation.update('candles', second),
  { series: [{ key: 'value', points: [{ time: 1_700_000_000_000, value: 42_000 }, { time: 1_700_000_060_000, value: 42_010 }] }] },
  'update appends one timestamped output point',
)

console.log(`PASS: indicator contract checks (${checks} assertions)`)
