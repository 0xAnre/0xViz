import type {
  AnalysisPoint,
  Indicator,
  IndicatorCalculation,
  IndicatorInput,
  IndicatorOutput,
  IndicatorParameterDefinition,
  IndicatorParameters,
  IndicatorValue,
  ModuleIdentity,
  Trade,
} from '../../contracts/index.ts'

/** Stable identity for the CVD indicator; matches the planned static registry metadata record. */
export const CVD_IDENTITY: ModuleIdentity = {
  id: 'cvd', displayName: 'CVD', version: '0.1.0', author: '0xViz',
}

/** Declared input: the shared Trades stream; timestamp is the point time, price is unused. */
const CVD_INPUTS: readonly IndicatorInput[] = [
  { key: 'trades', source: 'data', dataType: 'trades', fields: ['quantity', 'side'] },
]

/** User-adjustable parameters: trades before startTime (UTC ms, inclusive) are ignored. */
export const CVD_PARAMETERS: readonly IndicatorParameterDefinition[] = [
  { key: 'startTime', label: 'Start Time (UTC ms)', type: 'number', defaultValue: 0, min: 0 },
]

const CVD_INPUT_KEY = 'trades'
const CVD_SERIES_KEY = 'value'

/**
 * CVD (Cumulative Volume Delta) indicator module. Browser-side formula, no chart or engine imports.
 *
 * Definition: each accepted trade contributes +quantity when its side is 'buy' (buyer-initiated,
 * taker buy) and -quantity when its side is 'sell' (seller-initiated, taker sell). The series is
 * the cumulative sum of those deltas. Trades sharing a timestamp are aggregated into one point;
 * points stay strictly ascending by time, so an out-of-order arrival is inserted at its time and
 * every later point's cumulative value shifts by that trade's delta.
 *
 * Parameters: startTime (UTC milliseconds, inclusive, default 0 = from stream start). Trades with
 * timestamp < startTime are ignored and the cumulative baseline starts at zero from the filter.
 *
 * Initialization: initialize(history) seeds from history.trades with the same rules and returns the
 * seeded series (empty history returns zero points). update('trades', trade) then advances one trade
 * at a time. Calculation state is independent per createCalculation call so the shared indicator
 * engine reuses one calculation per matching module, inputs, parameters and data selection.
 *
 * Missing/malformed sides rule: a value is accepted only when side is exactly 'buy' or 'sell',
 * quantity is a finite positive number, and timestamp is a finite safe integer >= 0. Any other
 * value (missing side, unknown/case-variant side, missing or invalid quantity or timestamp) is
 * ignored: it contributes no delta, creates no point and leaves the cumulative value unchanged.
 *
 * Output: one 'value' line series for a separate pane. Validation reference is the deterministic
 * trade fixture in cvd.test.ts with tolerance |actual - expected| <= 1e-9 + 1e-9 * |expected|.
 */
export const cvdIndicator: Indicator = {
  identity: CVD_IDENTITY,
  inputs: CVD_INPUTS,
  parameters: CVD_PARAMETERS,
  outputs: [{ key: CVD_SERIES_KEY, label: 'CVD', kind: 'line' }],
  placement: 'pane',
  createCalculation(parameters: IndicatorParameters): IndicatorCalculation {
    const startTime = resolveStartTime(parameters)
    const points: AnalysisPoint[] = []
    const output = (): IndicatorOutput => ({ series: [{ key: CVD_SERIES_KEY, points }] })
    return {
      initialize(history) {
        points.length = 0
        for (const trade of history[CVD_INPUT_KEY] ?? []) applyTrade(points, trade, startTime)
        return output()
      },
      update(inputKey, value) {
        if (inputKey !== CVD_INPUT_KEY) throw new Error(`CVD consumes only the "${CVD_INPUT_KEY}" input.`)
        applyTrade(points, value, startTime)
        return output()
      },
    }
  },
}

function resolveStartTime(parameters: IndicatorParameters): number {
  const value = parameters.startTime
  if (value === undefined) return 0
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error('CVD parameter "startTime" must be a non-negative finite number.')
  }
  return value
}

/** Runtime guard mirroring the Trades contract; refuses values with missing or malformed side/size/time. */
function isValidTrade(value: IndicatorValue): value is Trade {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as unknown as Partial<Trade>
  return (candidate.side === 'buy' || candidate.side === 'sell')
    && typeof candidate.quantity === 'number' && Number.isFinite(candidate.quantity) && candidate.quantity > 0
    && typeof candidate.timestamp === 'number' && Number.isSafeInteger(candidate.timestamp) && candidate.timestamp >= 0
}

/** Adds one accepted trade's signed quantity to the sorted cumulative series. */
function applyTrade(points: AnalysisPoint[], value: IndicatorValue, startTime: number): void {
  if (!isValidTrade(value) || value.timestamp < startTime) return
  const delta = value.side === 'buy' ? value.quantity : -value.quantity
  let low = 0
  let high = points.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (points[middle].time < value.timestamp) low = middle + 1
    else high = middle
  }
  const index = low
  if (index < points.length && points[index].time === value.timestamp) {
    points[index] = { time: value.timestamp, value: points[index].value + delta }
  } else {
    const previous = index > 0 ? points[index - 1].value : 0
    points.splice(index, 0, { time: value.timestamp, value: previous + delta })
  }
  for (let cursor = index + 1; cursor < points.length; cursor += 1) {
    points[cursor] = { time: points[cursor].time, value: points[cursor].value + delta }
  }
}
