import type {
  AnalysisPoint, AnalysisSeriesDescriptor, Candle, Indicator, IndicatorCalculation, IndicatorInput,
  IndicatorOutput, IndicatorParameterDefinition, IndicatorParameters, IndicatorValue, ModuleIdentity,
} from '../../contracts/index.ts'
/** Stable identity for the Rolling VWAP Distance indicator module. */
export const ROLLING_VWAP_DISTANCE_IDENTITY: ModuleIdentity = { id: 'rolling-vwap-distance', displayName: 'Rolling VWAP Distance', version: '0.1.0', author: '0xViz' }
/** Consumes candle close plus the upstream Rolling VWAP output series. */
export const ROLLING_VWAP_DISTANCE_INPUTS: readonly IndicatorInput[] = [{ key: 'candles', source: 'data', dataType: 'candles', fields: ['close'] }, { key: 'vwap', source: 'indicator', moduleId: 'rolling-vwap', fields: ['value'] }]
/** No own calculation parameters: the Rolling VWAP period is configured on the upstream `vwap` binding. */
export const ROLLING_VWAP_DISTANCE_PARAMETERS: readonly IndicatorParameterDefinition[] = []
/** Single pane line series with percentage distance from Rolling VWAP. */
export const ROLLING_VWAP_DISTANCE_OUTPUTS: readonly AnalysisSeriesDescriptor[] = [{ key: 'value', label: 'Rolling VWAP Distance', kind: 'line' }]
function expectCandle(value: IndicatorValue): Candle { if (!('openTime' in value) || !('close' in value)) throw new Error('Rolling VWAP Distance candles input consumes Candle values.'); return value }
function expectPoint(value: IndicatorValue): AnalysisPoint { if (!('time' in value) || !('value' in value)) throw new Error('Rolling VWAP Distance vwap input consumes AnalysisPoint values.'); return value }
/**
 * Formula: 100 * (close - Rolling VWAP) / Rolling VWAP at matching candle times. Initialize aligns candle closes and
 * upstream Rolling VWAP history; update accepts either input in any order. Emits sorted points only where a close and
 * a non-zero finite Rolling VWAP exist. Consumes shared Rolling VWAP output instead of recomputing it.
 */
export function createRollingVwapDistanceCalculation(_parameters: IndicatorParameters): IndicatorCalculation {
  const closes = new Map<number, number>(), vwapByTime = new Map<number, number>(), points: AnalysisPoint[] = []
  const output = (): IndicatorOutput => ({ series: [{ key: 'value', points: [...points] }] })
  function pointAt(time: number): AnalysisPoint | null {
    const close = closes.get(time), vwap = vwapByTime.get(time)
    const value = close === undefined || vwap === undefined || vwap === 0 ? Number.NaN : ((close - vwap) / vwap) * 100
    return Number.isFinite(value) ? { time, value } : null
  }
  function upsert(time: number): void {
    let low = 0, high = points.length
    while (low < high) { const middle = (low + high) >>> 1; if (points[middle].time < time) low = middle + 1; else high = middle }
    const point = pointAt(time), exists = points[low]?.time === time
    if (point && exists) points[low] = point
    else if (point) points.splice(low, 0, point)
    else if (exists) points.splice(low, 1)
  }
  return {
    initialize(history) {
      closes.clear(); vwapByTime.clear(); points.length = 0
      for (const value of history.candles ?? []) { const candle = expectCandle(value); closes.set(candle.openTime, candle.close) }
      for (const value of history.vwap ?? []) { const point = expectPoint(value); vwapByTime.set(point.time, point.value) }
      for (const time of [...closes.keys()].sort((left, right) => left - right)) upsert(time)
      return output()
    },
    update(inputKey, value) {
      if (inputKey === 'candles') { const candle = expectCandle(value); closes.set(candle.openTime, candle.close); upsert(candle.openTime) }
      else if (inputKey === 'vwap') { const point = expectPoint(value); vwapByTime.set(point.time, point.value); upsert(point.time) }
      else throw new Error(`Rolling VWAP Distance has no input "${inputKey}".`)
      return output()
    },
  }
}
/** Rolling VWAP Distance pane indicator implementing the Indicator Contract. */
export const rollingVwapDistanceIndicator: Indicator = { identity: ROLLING_VWAP_DISTANCE_IDENTITY, inputs: ROLLING_VWAP_DISTANCE_INPUTS, parameters: ROLLING_VWAP_DISTANCE_PARAMETERS, outputs: ROLLING_VWAP_DISTANCE_OUTPUTS, placement: 'pane', createCalculation: createRollingVwapDistanceCalculation }
