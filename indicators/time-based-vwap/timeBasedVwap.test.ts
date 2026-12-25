/** Deterministic Time-Based VWAP checks: reference fixture D/W/M/Q/Y, resets, warm-up, revisions and shared engine reuse. */
import type {
  Candle, CandleSeriesEngine, CandleSeriesListener, CandleSeriesRequest, CandleSeriesSubscription,
  IndicatorOutput, NumericTolerance,
} from '../../contracts/index.ts'
import { createIndicatorEngine, type IndicatorRequest } from '../../engine/index.ts'
import { VWAP_REFERENCE_FIXTURE as fixture } from './referenceFixture.ts'
import { timeBasedVwap, VWAP_ANCHORS, type VwapAnchor } from './timeBasedVwap.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
const within = (actual: number, expected: number, tolerance: NumericTolerance, message: string): number => {
  const error = Math.abs(actual - expected)
  check(error <= tolerance.absolute + tolerance.relative * Math.abs(expected), `${message} (|${actual} - ${expected}| = ${error})`)
  return error
}
const HOUR = 3_600_000, DAY = 86_400_000
type FixtureCandle = (typeof fixture.candles)[number]
const toCandle = (item: FixtureCandle): Candle => ({ openTime: item.openTime, closeTime: item.openTime + HOUR, venue: 'fixture', symbol: 'BTCUSDT', timeframe: '1h', open: item.close, high: item.high, low: item.low, close: item.close, volume: item.volume })
const candles = fixture.candles.map(toCandle)
const makeCandle = (openTime: number, price: number, volume: number): Candle => ({ openTime, closeTime: openTime + HOUR, venue: 'fixture', symbol: 'BTCUSDT', timeframe: '1h', open: price, high: price, low: price, close: price, volume })
const typical = (index: number): number => (candles[index].high + candles[index].low + candles[index].close) / 3
const tolerance: NumericTolerance = fixture.tolerance

// Indicator contract metadata and defaults.
same(timeBasedVwap.identity, { id: 'time-based-vwap', displayName: 'Time-Based VWAP', version: '0.1.0', author: '0xViz' }, 'exposes module identity')
equal(timeBasedVwap.placement, 'overlay', 'placement is the candle price-pane overlay')
same(timeBasedVwap.inputs, [{ key: 'candles', source: 'data', dataType: 'candles', fields: ['openTime', 'high', 'low', 'close', 'volume'] }], 'declares candle OHLC/volume input')
same(timeBasedVwap.parameters, [
  { key: 'anchor', label: 'Anchor Period', type: 'select', defaultValue: 'D', options: ['D', 'W', 'M', 'Q', 'Y'] },
  { key: 'bandMultiplier', label: 'Band Standard Deviation Multiplier', type: 'number', defaultValue: 1, min: 0 },
], 'declares anchor and band multiplier defaults')
same(timeBasedVwap.outputs.map((series) => series.key), ['vwap', 'upper', 'lower'], 'declares VWAP and band series')

// Reference validation: every anchor and output series against the recorded fixture and tolerance.
const outputs = {} as Record<VwapAnchor, IndicatorOutput>
let maxError = 0, compared = 0
for (const anchor of VWAP_ANCHORS) {
  const output = timeBasedVwap.createCalculation({ anchor, bandMultiplier: 1 }).initialize({ candles })
  outputs[anchor] = output
  same(output.series.map((series) => series.key), ['vwap', 'upper', 'lower'], `${anchor}: series keys`)
  equal(output.series[0].points.length, fixture.candles.length, `${anchor}: first valid index ${fixture.firstValidIndex} emits every fixture candle`)
  for (const field of ['vwap', 'upper', 'lower'] as const) {
    const points = output.series.find((series) => series.key === field)!.points, expected = fixture.expected[anchor][field]
    for (let index = 0; index < points.length; index += 1) {
      equal(points[index].time, fixture.candles[index].openTime, `${anchor} ${field}[${index}]: time is candle openTime`)
      maxError = Math.max(maxError, within(points[index].value, expected[index], tolerance, `${anchor} ${field}[${index}] matches reference`))
      compared += 1
    }
  }
}
equal(compared, fixture.candles.length * 3 * VWAP_ANCHORS.length, 'reference comparison covers every anchor, series and candle')
check(maxError <= tolerance.absolute + tolerance.relative * 50_000, `recorded max absolute error ${maxError.toExponential(3)} is within tolerance`)

// UTC calendar boundaries reset cumulative volume, VWAP and bands per anchor.
for (const anchor of VWAP_ANCHORS) {
  for (let field = 0; field < 3; field += 1) within(outputs[anchor].series[field].points[2].value, typical(2), tolerance, `${anchor}: output ${field} resets at the 2024-01-01 boundary`)
}
for (const anchor of ['D', 'W', 'M', 'Q'] as const) within(outputs[anchor].series[0].points[7].value, typical(7), tolerance, `${anchor}: resets at the 2024-04-01 boundary`)
check(Math.abs(outputs.Y.series[0].points[7].value - typical(7)) > 1, 'Y: continues accumulating across a quarter boundary')
for (const anchor of ['D', 'M', 'Q', 'Y'] as const) within(outputs[anchor].series[0].points[9].value, typical(9), tolerance, `${anchor}: resets at the 2025-01-01 boundary`)
check(Math.abs(outputs.W.series[0].points[9].value - typical(9)) > 1, 'W: continues accumulating across the year boundary within one Monday-Sunday week')

// Streaming accumulate, in-place last-candle revision, earlier out-of-order revision and next-period reset.
{
  const calc = timeBasedVwap.createCalculation({ anchor: 'D', bandMultiplier: 1 })
  const initial = calc.initialize({ candles: candles.slice(0, 2) })
  within(initial.series[0].points[1].value, 42083.33333333, tolerance, 'same-day stream accumulates VWAP across candles')
  const revised = calc.update('candles', { ...candles[1], high: 42600, close: 42500 })
  equal(revised.series[0].points.length, 2, 'revising the last candle replaces its point without appending')
  within(revised.series[0].points[1].value, 42250, tolerance, 'revision recomputes the weighted mean in place')
  const upperWidth = revised.series[1].points[1].value - revised.series[0].points[1].value
  const lowerWidth = revised.series[0].points[1].value - revised.series[2].points[1].value
  within(upperWidth, lowerWidth, tolerance, 'revision recalculates symmetric bands from the updated variance')
  const nextDay = calc.update('candles', makeCandle(1704153600000, 43000, 4))
  equal(nextDay.series[0].points.length, 3, 'a new UTC day appends a point')
  within(nextDay.series[0].points[2].value, 43000, tolerance, 'a new period resets VWAP to the new period')
  const older = calc.update('candles', makeCandle(candles[0].openTime, 42050, 10))
  equal(older.series[0].points.length, 3, 'an out-of-order earlier revision rebuilds sorted points')
  equal(older.series[0].points[0].time, candles[0].openTime, 'rebuilt points stay ordered by candle openTime')
}

// Warm-up and zero-volume edge inputs: no point until cumulative period volume is positive.
{
  const calc = timeBasedVwap.createCalculation({ anchor: 'D' })
  for (const series of calc.initialize({ candles: [] }).series) equal(series.points.length, 0, 'empty history emits no points')
  const t0 = 1704067200000
  equal(calc.update('candles', makeCandle(t0, 100, 0)).series[0].points.length, 0, 'zero cumulative period volume emits no point')
  const valid = calc.update('candles', makeCandle(t0 + HOUR, 110, 5))
  equal(valid.series[0].points.length, 1, 'first valid point appears at first positive period volume')
  equal(valid.series[0].points[0].time, t0 + HOUR, 'first valid timestamp is the positive-volume candle openTime')
  within(valid.series[0].points[0].value, 110, tolerance, 'zero-volume prefix contributes no weight')
  const flat = calc.update('candles', makeCandle(t0 + 2 * HOUR, 130, 0))
  equal(flat.series[0].points.length, 2, 'zero-volume candle in a positive-volume period emits the current VWAP')
  within(flat.series[0].points[1].value, 110, tolerance, 'zero-volume candle leaves VWAP unchanged')
  equal(calc.update('candles', makeCandle(t0 + DAY, 120, 0)).series[0].points.length, 2, 'zero-volume candle after period reset emits no point')
  const resetValid = calc.update('candles', makeCandle(t0 + DAY + HOUR, 120, 2))
  equal(resetValid.series[0].points.length, 3, 'positive volume after reset starts new-period output')
  within(resetValid.series[0].points[2].value, 120, tolerance, 'new period discards prior cumulative VWAP')
}

// Band multiplier, default parameters and rejected malformed inputs.
{
  const doubled = timeBasedVwap.createCalculation({ anchor: 'D', bandMultiplier: 2 }).initialize({ candles })
  for (const index of [1, 3, 10]) {
    const width = outputs.D.series[1].points[index].value - outputs.D.series[0].points[index].value
    within(doubled.series[1].points[index].value - doubled.series[0].points[index].value, 2 * width, tolerance, `multiplier 2 doubles upper width at ${index}`)
    within(doubled.series[0].points[index].value - doubled.series[2].points[index].value, 2 * width, tolerance, `multiplier 2 doubles lower width at ${index}`)
  }
  same(timeBasedVwap.createCalculation({}).initialize({ candles }).series[0].points, outputs.D.series[0].points, 'omitted parameters default to anchor D and multiplier 1')
  const calc = timeBasedVwap.createCalculation({ anchor: 'D' })
  const rejects = (action: () => unknown, message: string): void => { let threw = false; try { action() } catch { threw = true } check(threw, message) }
  rejects(() => calc.update('trades', candles[0]), 'wrong input key is rejected')
  rejects(() => calc.update('candles', { time: 0, value: 0 }), 'non-candle value is rejected')
  rejects(() => calc.update('candles', makeCandle(1704067200000, 100, -1)), 'negative volume is rejected')
  rejects(() => calc.update('candles', makeCandle(1704067200000, Number.NaN, 1)), 'non-finite candle price is rejected')
  rejects(() => timeBasedVwap.createCalculation({ anchor: 'H' }), 'unsupported anchor option is rejected')
  rejects(() => timeBasedVwap.createCalculation({ bandMultiplier: -1 }), 'negative band multiplier is rejected')
}

// Shared calculation reuse through the indicator engine with a fake candle series engine.
{
  class FakeCandles implements CandleSeriesEngine {
    listeners: CandleSeriesListener[] = []
    subscribeCandles(_request: CandleSeriesRequest, listener: CandleSeriesListener): CandleSeriesSubscription {
      this.listeners.push(listener)
      return { unsubscribe() {} }
    }
    emit(next: readonly Candle[]): void { for (const listener of this.listeners) listener.onCandles(next) }
  }
  const fake = new FakeCandles()
  const engine = createIndicatorEngine([timeBasedVwap], { trades: { subscribeTrades: () => ({ unsubscribe() {} }) }, candles: fake })
  const selection = { connectorId: 'fixture', dataType: 'candles' as const, instrument: 'BTCUSDT' }
  const collect = () => { const received: IndicatorOutput[] = []; return { received, listener: { onOutput: (output: IndicatorOutput) => { received.push(output) } } } }
  const request = (anchor: VwapAnchor): IndicatorRequest => ({ moduleId: 'time-based-vwap', parameters: { anchor, bandMultiplier: 1 }, inputs: { candles: { source: 'data', selection, timeframe: '1h' } } })
  const first = collect(), second = collect(), weekly = collect()
  const subscriptions = [engine.subscribeIndicator(request('D'), first.listener), engine.subscribeIndicator(request('D'), second.listener), engine.subscribeIndicator(request('W'), weekly.listener)]
  equal(fake.listeners.length, 2, 'shared engine opens one candle subscription per distinct calculation')
  fake.emit(candles)
  check(first.received.length === 1 && second.received.length === 1 && weekly.received.length === 1, 'every subscriber receives the initialized output')
  check(first.received[0] === second.received[0] && first.received[0] !== weekly.received[0], 'identical requests share one calculation result; a different anchor gets a distinct calculation')
  check(first.received[0].series[0].points[5].value !== weekly.received[0].series[0].points[5].value, 'different anchors keep distinct VWAP results')
  fake.emit([...candles, makeCandle(1736121600000 + HOUR, 46000, 3)])
  equal(`${first.received.length}/${second.received.length}/${weekly.received.length}`, '2/2/2', 'each shared calculation publishes one update to all its subscribers')
  for (const subscription of subscriptions) subscription.unsubscribe()
}

console.log(`PASS: time-based VWAP checks (${checks} assertions; reference max absolute error ${maxError.toExponential(3)})`)
