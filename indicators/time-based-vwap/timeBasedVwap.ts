import type {
  AnalysisPoint, AnalysisSeriesDescriptor, Candle, ChartPlacement, Indicator, IndicatorCalculation,
  IndicatorInput, IndicatorOutput, IndicatorParameterDefinition, IndicatorParameters, IndicatorValue, ModuleIdentity,
} from '../../contracts/index.ts'

/** Approved UTC calendar anchor periods: day, week (Monday-Sunday), month, quarter, year. */
export type VwapAnchor = 'D' | 'W' | 'M' | 'Q' | 'Y'
/** Approved anchor options in display order. */
export const VWAP_ANCHORS: readonly VwapAnchor[] = ['D', 'W', 'M', 'Q', 'Y']
/** Stable identity; mirrors the static registry metadata record for the indicator. */
export const TIME_BASED_VWAP_IDENTITY: ModuleIdentity = {
  id: 'time-based-vwap', displayName: 'Time-Based VWAP', version: '0.1.0', author: '0xViz',
}

const DAY_MS = 86_400_000
const INPUTS: readonly IndicatorInput[] = [
  { key: 'candles', source: 'data', dataType: 'candles', fields: ['openTime', 'high', 'low', 'close', 'volume'] },
]
const PARAMETERS: readonly IndicatorParameterDefinition[] = [
  { key: 'anchor', label: 'Anchor Period', type: 'select', defaultValue: 'D', options: VWAP_ANCHORS },
  { key: 'bandMultiplier', label: 'Band Standard Deviation Multiplier', type: 'number', defaultValue: 1, min: 0 },
]
const OUTPUTS: readonly AnalysisSeriesDescriptor[] = [
  { key: 'vwap', label: 'Time-Based VWAP', kind: 'line' },
  { key: 'upper', label: 'VWAP Upper Band', kind: 'line' },
  { key: 'lower', label: 'VWAP Lower Band', kind: 'line' },
]
const PLACEMENT: ChartPlacement = 'overlay'

function resolveAnchor(parameters: IndicatorParameters): VwapAnchor {
  const value = parameters.anchor ?? 'D'
  if (typeof value !== 'string' || !VWAP_ANCHORS.includes(value as VwapAnchor)) throw new Error(`Time-Based VWAP anchor must be one of ${VWAP_ANCHORS.join(', ')}.`)
  return value as VwapAnchor
}

function resolveMultiplier(parameters: IndicatorParameters): number {
  const value = parameters.bandMultiplier ?? 1
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error('Time-Based VWAP bandMultiplier must be a non-negative finite number.')
  return value
}

/** UTC calendar period identifier; a change forces a cumulative VWAP/band reset. */
function periodKey(openTime: number, anchor: VwapAnchor): string {
  const date = new Date(openTime)
  const year = date.getUTCFullYear(), month = date.getUTCMonth()
  if (anchor === 'D') return `D${year}-${month}-${date.getUTCDate()}`
  if (anchor === 'W') return `W${Math.floor(openTime / DAY_MS) * DAY_MS - ((date.getUTCDay() + 6) % 7) * DAY_MS}`
  if (anchor === 'M') return `M${year}-${month}`
  if (anchor === 'Q') return `Q${year}-${Math.floor(month / 3)}`
  return `Y${year}`
}

function asCandle(value: IndicatorValue): Candle {
  if (!('openTime' in value)) throw new Error('Time-Based VWAP consumes Candles.')
  const { openTime, high, low, close, volume } = value
  if (![openTime, high, low, close, volume].every(Number.isFinite)) throw new Error('Time-Based VWAP requires finite candle timestamps, prices and volume.')
  if (volume < 0) throw new Error('Time-Based VWAP requires non-negative candle volume.')
  return value
}

function typicalPrice(candle: Candle): number { return (candle.high + candle.low + candle.close) / 3 }

/** Creates an independent Time-Based VWAP calculation for one parameter set. */
function createCalculation(parameters: IndicatorParameters): IndicatorCalculation {
  const anchor = resolveAnchor(parameters), multiplier = resolveMultiplier(parameters)
  const candles: Candle[] = []
  const vwapPoints: AnalysisPoint[] = [], upperPoints: AnalysisPoint[] = [], lowerPoints: AnalysisPoint[] = []
  let activePeriod: string | undefined
  let sumWeight = 0, mean = 0, m2 = 0
  let beforeLast = { sumWeight: 0, mean: 0, m2: 0 }

  /** Weighted Welford add: sumWeight, mean and volume-weighted population M2. */
  function addWeight(candle: Candle): void {
    const weight = candle.volume
    if (weight === 0) return
    const price = typicalPrice(candle), newWeight = sumWeight + weight, delta = price - mean
    mean += (weight / newWeight) * delta
    m2 += weight * delta * (price - mean)
    sumWeight = newWeight
  }

  function emit(candle: Candle): void {
    if (sumWeight === 0) return
    const band = Math.sqrt(Math.max(0, m2 / sumWeight)) * multiplier
    vwapPoints.push({ time: candle.openTime, value: mean })
    upperPoints.push({ time: candle.openTime, value: mean + band })
    lowerPoints.push({ time: candle.openTime, value: mean - band })
  }

  function append(candle: Candle): void {
    const key = periodKey(candle.openTime, anchor)
    if (key !== activePeriod) { activePeriod = key; sumWeight = 0; mean = 0; m2 = 0 }
    beforeLast = { sumWeight, mean, m2 }
    addWeight(candle)
    candles.push(candle)
    emit(candle)
  }

  function rebuild(next: readonly Candle[]): void {
    candles.length = 0; vwapPoints.length = 0; upperPoints.length = 0; lowerPoints.length = 0
    activePeriod = undefined; sumWeight = 0; mean = 0; m2 = 0
    for (const candle of next) append(candle)
  }

  function snapshot(): IndicatorOutput {
    return { series: [{ key: 'vwap', points: vwapPoints }, { key: 'upper', points: upperPoints }, { key: 'lower', points: lowerPoints }] }
  }

  return {
    initialize(history) {
      const byTime = new Map<number, Candle>()
      for (const item of history.candles ?? []) { const candle = asCandle(item); byTime.set(candle.openTime, candle) }
      rebuild([...byTime.values()].sort((left, right) => left.openTime - right.openTime))
      return snapshot()
    },
    update(inputKey, value) {
      if (inputKey !== 'candles') throw new Error(`Time-Based VWAP has no input "${inputKey}".`)
      const candle = asCandle(value), last = candles.at(-1)
      if (!last) append(candle)
      else if (candle.openTime === last.openTime) {
        if (vwapPoints.at(-1)?.time === last.openTime) { vwapPoints.pop(); upperPoints.pop(); lowerPoints.pop() }
        sumWeight = beforeLast.sumWeight; mean = beforeLast.mean; m2 = beforeLast.m2
        candles[candles.length - 1] = candle
        addWeight(candle)
        emit(candle)
      } else if (candle.openTime > last.openTime) append(candle)
      else rebuild(candles.filter((item) => item.openTime !== candle.openTime).concat(candle).sort((left, right) => left.openTime - right.openTime))
      return snapshot()
    },
  }
}

/** Time-Based VWAP overlay with volume-weighted standard-deviation bands. */
export const timeBasedVwap: Indicator = {
  identity: TIME_BASED_VWAP_IDENTITY, inputs: INPUTS, parameters: PARAMETERS, outputs: OUTPUTS,
  placement: PLACEMENT, createCalculation,
}
