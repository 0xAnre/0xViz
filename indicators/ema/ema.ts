import type {
  AnalysisPoint, Candle, Indicator, IndicatorCalculation, IndicatorInput, IndicatorOutput, IndicatorParameterDefinition, IndicatorParameters, IndicatorValue,
} from '../../contracts/index.ts'

/** Module ID and defaults; identity mirrors the static registry metadata. */
export const EMA_ID = 'ema'
export const EMA_DEFAULT_PERIOD = 13
const MIN_PERIOD = 1, MAX_PERIOD = 1000
const INPUTS: readonly IndicatorInput[] = [{ key: 'candles', source: 'data', dataType: 'candles', fields: ['close'] }]
const PARAMETERS: readonly IndicatorParameterDefinition[] = [
  { key: 'period', label: 'Period', type: 'number', defaultValue: EMA_DEFAULT_PERIOD, min: MIN_PERIOD, max: MAX_PERIOD },
]
const OUTPUTS = [{ key: 'value', label: 'EMA', kind: 'line' }] as const
const isCandle = (value: IndicatorValue): value is Candle => 'openTime' in value

/**
 * Standard EMA over candle closes: multiplier 2 / (period + 1), seeded with the simple mean of the
 * first `period` closes; first valid point at index period - 1. Candles stay sorted by openTime, so
 * replacing the latest or an earlier candle recomputes only the affected suffix.
 */
function createCalculation(parameters: IndicatorParameters): IndicatorCalculation {
  const requested = parameters.period ?? EMA_DEFAULT_PERIOD
  if (typeof requested !== 'number' || !Number.isInteger(requested) || requested < MIN_PERIOD || requested > MAX_PERIOD) {
    throw new Error(`EMA period must be an integer between ${MIN_PERIOD} and ${MAX_PERIOD}.`)
  }
  const period = requested, alpha = 2 / (period + 1)
  const times: number[] = [], closes: number[] = [], values: Array<number | null> = []
  function recompute(from: number): void {
    values.length = from
    for (let i = from; i < closes.length; i += 1) {
      if (i < period - 1) { values.push(null); continue }
      if (i > period - 1) { values.push(closes[i] * alpha + (values[i - 1] as number) * (1 - alpha)); continue }
      let sum = 0
      for (let j = 0; j < period; j += 1) sum += closes[j]
      values.push(sum / period)
    }
  }
  function upsert(time: number, close: number): void {
    const existing = times.indexOf(time)
    if (existing >= 0) { closes[existing] = close; recompute(existing); return }
    let index = times.length
    while (index > 0 && times[index - 1] > time) index -= 1
    times.splice(index, 0, time); closes.splice(index, 0, close)
    recompute(index)
  }
  function output(): IndicatorOutput {
    const points: AnalysisPoint[] = []
    for (let i = 0; i < times.length; i += 1) if (values[i] !== null) points.push({ time: times[i], value: values[i] as number })
    return { series: [{ key: 'value', points }] }
  }
  return {
    initialize(history) {
      const candles = (history.candles ?? []).filter(isCandle).sort((left, right) => left.openTime - right.openTime)
      times.length = 0; closes.length = 0; values.length = 0
      for (const candle of candles) {
        if (times.at(-1) === candle.openTime) closes[closes.length - 1] = candle.close
        else { times.push(candle.openTime); closes.push(candle.close) }
      }
      recompute(0)
      return output()
    },
    update(inputKey, value) {
      if (inputKey !== 'candles' || !isCandle(value)) throw new Error('EMA consumes the declared candles input.')
      upsert(value.openTime, value.close)
      return output()
    },
  }
}

/** Browser-side EMA indicator: candle close input, one line overlay on the price pane. */
export const emaIndicator: Indicator = {
  identity: { id: EMA_ID, displayName: 'EMA', version: '0.1.0', author: '0xViz' },
  inputs: INPUTS, parameters: PARAMETERS, outputs: OUTPUTS, placement: 'overlay', createCalculation,
}
export default emaIndicator
