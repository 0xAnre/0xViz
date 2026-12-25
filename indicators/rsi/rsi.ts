import type {
  AnalysisPoint, Candle, Indicator, IndicatorCalculation, IndicatorInput, IndicatorOutput, IndicatorParameterDefinition, IndicatorParameters, IndicatorValue,
} from '../../contracts/index.ts'

/** Module ID, defaults and bounds; identity mirrors the static registry metadata. */
export const RSI_ID = 'rsi'
export const RSI_DEFAULT_PERIOD = 14
export const RSI_DEFAULT_UPPER = 70
export const RSI_DEFAULT_LOWER = 30
export const RSI_NEUTRAL = 50
const MIN_PERIOD = 2, MAX_PERIOD = 200, MIN_LEVEL = 0, MAX_LEVEL = 100
const INPUTS: readonly IndicatorInput[] = [{ key: 'candles', source: 'data', dataType: 'candles', fields: ['close'] }]
const PARAMETERS: readonly IndicatorParameterDefinition[] = [
  { key: 'period', label: 'Period', type: 'number', defaultValue: RSI_DEFAULT_PERIOD, min: MIN_PERIOD, max: MAX_PERIOD },
  { key: 'upper', label: 'Upper threshold', type: 'number', defaultValue: RSI_DEFAULT_UPPER, min: MIN_LEVEL, max: MAX_LEVEL },
  { key: 'lower', label: 'Lower threshold', type: 'number', defaultValue: RSI_DEFAULT_LOWER, min: MIN_LEVEL, max: MAX_LEVEL },
]
const OUTPUTS = [{ key: 'value', label: 'RSI', kind: 'line' }] as const
const isCandle = (value: IndicatorValue): value is Candle => 'openTime' in value

/**
 * Wilder RSI over candle closes with adjustable upper/lower thresholds: the first value at index
 * `period` is seeded with the simple average gain/loss over the first `period` changes, later
 * values use Wilder smoothing, and a window with no movement reports neutral 50 (TA-Lib 0.8.4).
 */
function createCalculation(parameters: IndicatorParameters): IndicatorCalculation {
  const requestedPeriod = parameters.period ?? RSI_DEFAULT_PERIOD
  const upper = parameters.upper ?? RSI_DEFAULT_UPPER
  const lower = parameters.lower ?? RSI_DEFAULT_LOWER
  if (typeof requestedPeriod !== 'number' || !Number.isInteger(requestedPeriod) || requestedPeriod < MIN_PERIOD || requestedPeriod > MAX_PERIOD) {
    throw new Error(`RSI period must be an integer between ${MIN_PERIOD} and ${MAX_PERIOD}.`)
  }
  const period = requestedPeriod
  if (typeof upper !== 'number' || typeof lower !== 'number' || !Number.isFinite(upper) || !Number.isFinite(lower)
    || upper < MIN_LEVEL || lower < MIN_LEVEL || upper > MAX_LEVEL || lower > MAX_LEVEL || upper <= lower) {
    throw new Error(`RSI thresholds must satisfy ${MIN_LEVEL} <= lower < upper <= ${MAX_LEVEL}.`)
  }
  const times: number[] = [], closes: number[] = [], values: Array<number | null> = []
  const averageGains: number[] = [], averageLosses: number[] = []
  function recompute(from: number): void {
    values.length = from; averageGains.length = from; averageLosses.length = from
    for (let i = from; i < closes.length; i += 1) {
      if (i < period) { values.push(null); averageGains.push(0); averageLosses.push(0); continue }
      let averageGain: number, averageLoss: number
      if (i === period) {
        let gains = 0, losses = 0
        for (let j = 1; j <= period; j += 1) {
          const change = closes[j] - closes[j - 1]
          if (change > 0) gains += change
          else losses -= change
        }
        averageGain = gains / period; averageLoss = losses / period
      } else {
        const change = closes[i] - closes[i - 1]
        averageGain = ((averageGains[i - 1] ?? 0) * (period - 1) + (change > 0 ? change : 0)) / period
        averageLoss = ((averageLosses[i - 1] ?? 0) * (period - 1) + (change < 0 ? -change : 0)) / period
      }
      averageGains.push(averageGain); averageLosses.push(averageLoss)
      const total = averageGain + averageLoss
      values.push(total === 0 ? RSI_NEUTRAL : (100 * averageGain) / total)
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
      times.length = 0; closes.length = 0; values.length = 0; averageGains.length = 0; averageLosses.length = 0
      for (const candle of candles) {
        if (times.at(-1) === candle.openTime) closes[closes.length - 1] = candle.close
        else { times.push(candle.openTime); closes.push(candle.close) }
      }
      recompute(0)
      return output()
    },
    update(inputKey, value) {
      if (inputKey !== 'candles' || !isCandle(value)) throw new Error('RSI consumes the declared candles input.')
      upsert(value.openTime, value.close)
      return output()
    },
  }
}

/** Browser-side RSI indicator: candle close input, one line in its own pane, adjustable thresholds. */
export const rsiIndicator: Indicator = {
  identity: { id: RSI_ID, displayName: 'RSI', version: '0.1.0', author: '0xViz' },
  inputs: INPUTS, parameters: PARAMETERS, outputs: OUTPUTS, placement: 'pane', createCalculation,
}
export default rsiIndicator
