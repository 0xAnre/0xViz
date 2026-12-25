import type {
  AnalysisPoint, AnalysisSeriesDescriptor, Candle, Indicator, IndicatorCalculation, IndicatorInput,
  IndicatorOutput, IndicatorParameterDefinition, IndicatorParameters, IndicatorValue, ModuleIdentity,
} from '../../contracts/index.ts'
/** Stable identity for the Rolling VWAP indicator module. */
export const ROLLING_VWAP_IDENTITY: ModuleIdentity = { id: 'rolling-vwap', displayName: 'Rolling VWAP', version: '0.1.0', author: '0xViz' }
/** Raw Candles input: volume-weighted typical price over a moving window. */
export const ROLLING_VWAP_INPUTS: readonly IndicatorInput[] = [{ key: 'candles', source: 'data', dataType: 'candles', fields: ['high', 'low', 'close', 'volume'] }]
/** One user-adjustable rolling window length in candles. */
export const ROLLING_VWAP_PARAMETERS: readonly IndicatorParameterDefinition[] = [{ key: 'period', label: 'Period', type: 'number', defaultValue: 20, min: 1, max: 1000 }]
/** Single overlay line series with the rolling VWAP value. */
export const ROLLING_VWAP_OUTPUTS: readonly AnalysisSeriesDescriptor[] = [{ key: 'value', label: 'Rolling VWAP', kind: 'line' }]
const typicalPrice = (candle: Candle): number => (candle.high + candle.low + candle.close) / 3
function expectCandle(value: IndicatorValue): Candle { if (!('openTime' in value) || !('high' in value) || !('low' in value) || !('close' in value) || !('volume' in value)) throw new Error('Rolling VWAP consumes Candle input values.'); return value }
function periodOf(parameters: IndicatorParameters): number { const period = parameters.period ?? 20; if (typeof period !== 'number' || !Number.isInteger(period) || period < 1 || period > 1000) throw new Error('Rolling VWAP period must be an integer between 1 and 1000.'); return period }
/**
 * Formula: HLC3 = (high + low + close) / 3; value = sum(HLC3 * volume) / sum(volume) over trailing `period` candles
 * (default 20). Initialize seeds ascending history; update appends or revises one candle. No point is emitted before
 * the window holds `period` candles or while total volume is zero; revising an older candle recomputes points in time order.
 */
export function createRollingVwapCalculation(parameters: IndicatorParameters): IndicatorCalculation {
  const period = periodOf(parameters), candles: Candle[] = [], points: AnalysisPoint[] = []
  let pvSum = 0, volumeSum = 0
  const output = (): IndicatorOutput => ({ series: [{ key: 'value', points: [...points] }] })
  function append(candle: Candle): void {
    candles.push(candle); pvSum += typicalPrice(candle) * candle.volume; volumeSum += candle.volume
    if (candles.length > period) { const dropped = candles[candles.length - 1 - period]; pvSum -= typicalPrice(dropped) * dropped.volume; volumeSum -= dropped.volume }
    if (candles.length >= period && volumeSum > 0) points.push({ time: candle.openTime, value: pvSum / volumeSum })
  }
  function replaceLast(candle: Candle): void {
    const previous = candles[candles.length - 1]
    pvSum += typicalPrice(candle) * candle.volume - typicalPrice(previous) * previous.volume
    volumeSum += candle.volume - previous.volume
    candles[candles.length - 1] = candle
    if (candles.length < period) return
    const last = points.at(-1)
    if (volumeSum > 0) { const point = { time: candle.openTime, value: pvSum / volumeSum }; if (last?.time === candle.openTime) points[points.length - 1] = point; else points.push(point) }
    else if (last?.time === candle.openTime) points.pop()
  }
  function rebuild(): void {
    points.length = 0; pvSum = 0; volumeSum = 0
    for (let index = 0; index < candles.length; index += 1) {
      const candle = candles[index], dropped = index >= period ? candles[index - period] : undefined
      pvSum += typicalPrice(candle) * candle.volume; volumeSum += candle.volume
      if (dropped) { pvSum -= typicalPrice(dropped) * dropped.volume; volumeSum -= dropped.volume }
      if (index >= period - 1 && volumeSum > 0) points.push({ time: candle.openTime, value: pvSum / volumeSum })
    }
  }
  return {
    initialize(history) {
      candles.length = 0; points.length = 0; pvSum = 0; volumeSum = 0
      const historyCandles = (history.candles ?? []).map(expectCandle).sort((left, right) => left.openTime - right.openTime)
      for (const candle of historyCandles) append(candle)
      return output()
    },
    update(inputKey, value) {
      if (inputKey !== 'candles') throw new Error(`Rolling VWAP has no input "${inputKey}".`)
      const candle = expectCandle(value), last = candles.at(-1)
      if (!last || candle.openTime > last.openTime) append(candle)
      else if (last.openTime === candle.openTime) { if (last.high !== candle.high || last.low !== candle.low || last.close !== candle.close || last.volume !== candle.volume) replaceLast(candle) }
      else {
        const existing = candles.findIndex((item) => item.openTime === candle.openTime)
        if (existing >= 0) candles[existing] = candle
        else { const index = candles.findIndex((item) => item.openTime > candle.openTime); candles.splice(index < 0 ? candles.length : index, 0, candle) }
        rebuild()
      }
      return output()
    },
  }
}
/** Rolling VWAP overlay indicator implementing the Indicator Contract. */
export const rollingVwapIndicator: Indicator = { identity: ROLLING_VWAP_IDENTITY, inputs: ROLLING_VWAP_INPUTS, parameters: ROLLING_VWAP_PARAMETERS, outputs: ROLLING_VWAP_OUTPUTS, placement: 'overlay', createCalculation: createRollingVwapCalculation }
