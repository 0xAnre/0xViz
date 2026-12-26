/** Deterministic liquidation layer checks: aggregation, event marks, shared subscription/statuses, theme palette and boundaries. */
import type { Connector, DataCapability, Liquidation, LiquidationsListener, LiquidationsSubscription, ModuleIdentity } from '../../../contracts/index.ts'
import { TIMEFRAMES } from '../../../contracts/index.ts'
import { createLiquidationsEngine } from '../../../engine/index.ts'
import { TIMEFRAME_MS, aggregateLiquidations, toHistogramSeries } from './aggregation.ts'
import {
  DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS, LIQUIDATION_EVENT_MARK_MAX_SIZE, LIQUIDATION_EVENT_MARK_MIN_SIZE, LIQUIDATION_EVENT_MARKS_MAX_THRESHOLD_USD,
  LIQUIDATION_EVENT_MARKS_MIN_THRESHOLD_USD, applyLiquidationMarkers, liquidationEventMarkLogDecades, liquidationEventMarkSize, liquidationMarkerColor,
  liquidationMarkerShape, mapLiquidationEventMarks, sanitizeLiquidationEventMarksSettings, toSeriesMarkers, updateLiquidationMarkers, type LiquidationTheme,
} from './eventMarks.ts'
import {
  AGGREGATED_LIQUIDATIONS_ID, AGGREGATED_LIQUIDATIONS_NAME, LIQUIDATION_DESCRIPTORS, LIQUIDATION_EVENT_MARKS_ID, LIQUIDATION_EVENT_MARKS_NAME,
  createLiquidationLayers, liquidationAnalysisColors, type LiquidationLayersSnapshot,
} from './layers.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => eq(JSON.stringify(actual), JSON.stringify(expected), message)

class FixtureConnector implements Connector {
  readonly identity: ModuleIdentity; readonly availableData: readonly DataCapability[] = []; readonly liquidationAvailableData = [{ dataType: 'liquidations' as const, instruments: ['BTCUSDT'] }]; readonly subscriptions: Array<{ instrument: string; listener: LiquidationsListener; unsubscribes: number }> = []
  constructor(id = 'fixture-a') { this.identity = { id, displayName: 'Fixture', version: '0.1.0', author: 'test' } }
  subscribeTrades() { return { unsubscribe() {} } }
  subscribeLiquidations(instrument: string, listener: LiquidationsListener): LiquidationsSubscription { const record = { instrument, listener, unsubscribes: 0 }; this.subscriptions.push(record); return { unsubscribe: () => { record.unsubscribes += 1 } } }
  emit(index: number, event: Liquidation): void { this.subscriptions[index].listener.onLiquidation(event) }
  fail(index: number, error: unknown): void { this.subscriptions[index].listener.onError?.(error) }
}

// @ts-expect-error Node built-in types are outside the browser typecheck
const { readFileSync } = await import('node:fs')
const T0 = 1_700_000_040_000, MIN = 60_000
const liq = (timestamp: number, side: 'long' | 'short' = 'long', price = 42_000, notional = 1_000): Liquidation => ({ timestamp, venue: 'fixture', symbol: 'BTCUSDT', side, price, quantity: notional / price, notional })
const candleTimes = (count: number) => Array.from({ length: count }, (_, index) => ({ openTime: T0 + index * MIN }))

same(TIMEFRAMES.map((timeframe) => TIMEFRAME_MS[timeframe]), [60_000, 300_000, 900_000, 1_800_000, 3_600_000, 7_200_000, 14_400_000, 86_400_000, 604_800_000], 'every approved candle timeframe has a UTC millisecond interval')
const longA = liq(T0 + 1_000, 'long', 42_000, 1_000), shortA = liq(T0 + 50_000, 'short', 42_100, 400), longB = liq(T0 + MIN, 'long', 42_000, 250), shortB = liq(T0 + 2 * MIN - 1, 'short', 42_200, 100), before = liq(T0 - 1_000, 'long', 42_000, 50)
const agg = aggregateLiquidations([shortB, longA, before, shortA, longB], MIN)
same(agg, { buckets: [{ time: T0 - MIN, longNotional: 50, shortNotional: 0 }, { time: T0, longNotional: 1_000, shortNotional: 400 }, { time: T0 + MIN, longNotional: 250, shortNotional: 100 }], accepted: 5, skipped: 0 }, 'aggregation aligns events to candle intervals, sums per side and sorts deterministically')
same(toHistogramSeries(agg.buckets), [{ key: 'long', points: [{ time: T0 - MIN, value: -50 }, { time: T0, value: -1_000 }, { time: T0 + MIN, value: -250 }] }, { key: 'short', points: [{ time: T0, value: 400 }, { time: T0 + MIN, value: 100 }] }], 'histogram series render long notional below zero, short above zero and omit absent sides')
const malformed = [liq(T0 + 1, 'long', 42_000, 0), { ...liq(T0 + 2), side: 'sideways' }, { ...liq(T0 + 3), price: Number.NaN }, { ...liq(T0 + 4), timestamp: Infinity }, null] as unknown as Liquidation[]
same(aggregateLiquidations(malformed, MIN), { buckets: [], accepted: 0, skipped: 5 }, 'malformed events are skipped gracefully')
same(aggregateLiquidations([liq(T0)], 0), { buckets: [], accepted: 0, skipped: 1 }, 'invalid intervals skip events without throwing')
same(aggregateLiquidations([liq(T0)], MIN), { buckets: [{ time: T0, longNotional: 1_000, shortNotional: 0 }], accepted: 1, skipped: 0 }, 'exact interval boundary events enter that interval')
const WEEK = TIMEFRAME_MS['1w'], MONDAY = Date.UTC(2024, 0, 1), weeklyCandles = [MONDAY - WEEK, MONDAY, MONDAY + WEEK].map((openTime) => ({ openTime })), weeklyEvents = [MONDAY - 1, MONDAY, MONDAY + WEEK - 1, MONDAY + WEEK].map((timestamp) => liq(timestamp, 'long', 42_000, 100)), weeklyAgg = aggregateLiquidations(weeklyEvents, WEEK)
same(weeklyAgg, { buckets: [{ time: MONDAY - WEEK, longNotional: 100, shortNotional: 0 }, { time: MONDAY, longNotional: 200, shortNotional: 0 }, { time: MONDAY + WEEK, longNotional: 100, shortNotional: 0 }], accepted: 4, skipped: 0 }, 'weekly buckets open Monday 00:00 UTC across Sunday/Monday boundaries and sum per side')
same(weeklyAgg.buckets.map((bucket) => bucket.time), weeklyCandles.map((candle) => candle.openTime), 'weekly bucket timestamps equal weekly candle openTime values')
same(mapLiquidationEventMarks(weeklyEvents.map((event) => ({ ...event, notional: 100_000 })), weeklyCandles, WEEK).marks.map((mark) => mark.time), [MONDAY - WEEK, MONDAY, MONDAY, MONDAY + WEEK], 'weekly event marks and histogram buckets agree on the Monday-open containment grid')
for (const timeframe of TIMEFRAMES) { const intervalMs = TIMEFRAME_MS[timeframe], openTime = timeframe === '1w' ? MONDAY : Math.floor(T0 / intervalMs) * intervalMs; eq(aggregateLiquidations([liq(openTime + 1)], intervalMs).buckets[0].time, openTime, `${timeframe} aggregation bucket timestamp matches its candle openTime`) }

const candles = candleTimes(4)
const smallMarkSettings = { minNotionalUsd: 1_000 }
const marksInput = [liq(T0 + 2 * MIN + 45_000, 'long', 41_990, 1_000), liq(T0 + 10_000, 'short', 42_250, 1_000), liq(T0 + 2 * MIN + 30_000, 'short', 42_250, 1_000), liq(T0 + 4 * MIN - 1, 'long', 42_010, 1_000), liq(T0 - 1, 'long', 42_000, 1_000), liq(T0 + 4 * MIN, 'short', 42_100, 1_000)]
same(mapLiquidationEventMarks(marksInput, candles, MIN, smallMarkSettings), { marks: [{ time: T0, price: 42_250, side: 'short', notional: 1_000, size: 1 }, { time: T0 + 2 * MIN, price: 41_990, side: 'long', notional: 1_000, size: 1 }, { time: T0 + 2 * MIN, price: 42_250, side: 'short', notional: 1_000, size: 1 }, { time: T0 + 3 * MIN, price: 42_010, side: 'long', notional: 1_000, size: 1 }], matched: 4, skipped: 2, filtered: 0 }, 'events map to the containing candle open time and event price, sorted deterministically')
same(mapLiquidationEventMarks(marksInput, [], MIN), { marks: [], matched: 0, skipped: marksInput.length, filtered: 0 }, 'empty candle context skips marks gracefully')
same(mapLiquidationEventMarks(marksInput, candles, 0), { marks: [], matched: 0, skipped: marksInput.length, filtered: 0 }, 'invalid interval skips marks gracefully')
same(mapLiquidationEventMarks([liq(T0 + MIN + 1_000, 'long', 42_000, 1_000)], [candles[0], candles[2]], MIN, smallMarkSettings), { marks: [], matched: 0, skipped: 1, filtered: 0 }, 'events in missing candle intervals are skipped')

const theme: LiquidationTheme = { long: 'rgb(1, 2, 3)', short: 'rgb(4, 5, 6)' }
const mapped = mapLiquidationEventMarks([liq(T0 + 20_000, 'short', 42_300, 100_000), liq(T0 + 10_000, 'long', 42_100, 1_000_000)], candles, MIN).marks
same(toSeriesMarkers(mapped, theme), [{ time: Math.floor(T0 / 1000), position: 'atPriceMiddle', shape: 'arrowDown', color: 'rgb(1, 2, 3)', price: 42_100, size: 2.5 }, { time: Math.floor(T0 / 1000), position: 'atPriceMiddle', shape: 'arrowUp', color: 'rgb(4, 5, 6)', price: 42_300, size: 1 }], 'event marks use native price-anchored markers with semantic side tokens and the notional-derived size')
eq(liquidationMarkerShape('long'), 'arrowDown', 'long liquidation markers point down'); eq(liquidationMarkerShape('short'), 'arrowUp', 'short liquidation markers point up')
eq(liquidationMarkerColor('long', theme), 'rgb(1, 2, 3)', 'long marker uses long token'); eq(liquidationMarkerColor('short', theme), 'rgb(4, 5, 6)', 'short marker uses short token')

// 0xDeck Liquidation Event Marks defaults, sanitization, filter toggles and bounded notional size.
same(DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS, { minNotionalUsd: 100_000, showLong: true, showShort: true, labelThresholdUsd: 5_000_000 }, 'liquidations event marks keep the 0xDeck default filter, side toggles and label threshold')
same([undefined, null, 'nope', [], 7].map((value) => sanitizeLiquidationEventMarksSettings(value)), Array.from({ length: 5 }, () => DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS), 'missing or non-object saved settings fall back to the 0xDeck defaults')
same(sanitizeLiquidationEventMarksSettings({ minNotionalUsd: '250000.6', showLong: false, showShort: 'yes', labelThresholdUsd: 1e15 }), { minNotionalUsd: 250_001, showLong: false, showShort: true, labelThresholdUsd: LIQUIDATION_EVENT_MARKS_MAX_THRESHOLD_USD }, 'valid settings round and invalid side toggles keep their default')
same(sanitizeLiquidationEventMarksSettings({ minNotionalUsd: -5, showLong: true, showShort: false, labelThresholdUsd: Number.NaN }), { minNotionalUsd: LIQUIDATION_EVENT_MARKS_MIN_THRESHOLD_USD, showLong: true, showShort: false, labelThresholdUsd: 5_000_000 }, 'thresholds clamp into the accepted range and invalid numbers fall back per field')
const filterCandles = candleTimes(2), filterEvents = [liq(T0 + 1_000, 'long', 42_000, 99_999), liq(T0 + 2_000, 'short', 42_000, 100_000), liq(T0 + 3_000, 'long', 42_000, 1_000_000)]
same(mapLiquidationEventMarks(filterEvents, filterCandles, MIN), { marks: [{ time: T0, price: 42_000, side: 'long', notional: 1_000_000, size: 2.5 }, { time: T0, price: 42_000, side: 'short', notional: 100_000, size: 1 }], matched: 2, skipped: 0, filtered: 1 }, 'default settings draw live events at or above $100k and filter smaller notional without counting them as skipped')
same(mapLiquidationEventMarks(filterEvents, filterCandles, MIN, { showShort: false }).marks.map((mark) => [mark.side, mark.size]), [['long', 2.5]], 'hiding the short side keeps long markers only')
same(mapLiquidationEventMarks(filterEvents, filterCandles, MIN, { showLong: false, showShort: false }), { marks: [], matched: 0, skipped: 0, filtered: 3 }, 'disabling both sides filters every event without reporting skips')
same(mapLiquidationEventMarks(filterEvents, filterCandles, MIN, { minNotionalUsd: 5 }).marks.map((mark) => mark.notional), [99_999, 1_000_000, 100_000], 'out-of-range saved thresholds clamp up to the accepted floor instead of letting a sub-$1k anchor through')
eq(liquidationEventMarkSize(100_000, 100_000), 1, 'marker size anchors at the filter threshold')
eq(liquidationEventMarkSize(1_000_000, 100_000), 2.5, 'marker size reaches half the scale at ten times the threshold')
eq(liquidationEventMarkSize(10_000_000, 100_000), LIQUIDATION_EVENT_MARK_MAX_SIZE, 'marker size reaches the native cap at one hundred times the threshold')
eq(liquidationEventMarkSize(1e15, 1_000), LIQUIDATION_EVENT_MARK_MAX_SIZE, 'marker size stays capped far above the threshold')
eq(liquidationEventMarkSize(Number.NaN, 100_000), 1, 'non-finite notional anchors marker size at the minimum')
eq(liquidationEventMarkLogDecades(50_000, 100_000), 0, 'sub-threshold notional has no log decades')
check([1_000, 99_999, 100_000, 250_000, 1_000_000, 10_000_000, 1e12].every((notional) => { const size = liquidationEventMarkSize(notional, 100_000); return size >= LIQUIDATION_EVENT_MARK_MIN_SIZE && size <= LIQUIDATION_EVENT_MARK_MAX_SIZE }), 'marker size stays within native bounds for every notional')
check(liquidationEventMarkSize(250_000, 100_000) < liquidationEventMarkSize(1_000_000, 100_000) && liquidationEventMarkSize(1_000_000, 100_000) < liquidationEventMarkSize(2_000_000, 100_000), 'marker size grows monotonically with notional between the bounds')
let sent: unknown = null
updateLiquidationMarkers({ setMarkers(markers) { sent = markers } }, mapped, theme, false); same(sent, [], 'hidden event marks layer clears native markers')
updateLiquidationMarkers({ setMarkers(markers) { sent = markers } }, mapped, theme); same(sent, toSeriesMarkers(mapped, theme), 'visible event marks layer restores native markers')
let appliedSeries: unknown, appliedMarkers: unknown
const plugin = applyLiquidationMarkers({ createSeriesMarkers: (series: unknown, markers: unknown) => { appliedSeries = series; appliedMarkers = markers; return { setMarkers() {}, detach() {}, markers: () => [], getSeries: () => null } } } as never, 'price-series' as never, mapped, theme)
check(plugin !== null && appliedSeries === 'price-series' && JSON.stringify(appliedMarkers) === JSON.stringify(toSeriesMarkers(mapped, theme)), 'native marker plugin attaches to the candle price series')
same(liquidationAnalysisColors({ long: 'rgb(1, 2, 3)', short: 'rgb(4, 5, 6)', paneSeparator: 'rgba(1, 2, 3, 0.35)', paneSeparatorHover: 'rgba(4, 5, 6, 0.2)', lineWidth: 2 }), { series: ['rgb(1, 2, 3)', 'rgb(4, 5, 6)'], paneSeparator: 'rgba(1, 2, 3, 0.35)', paneSeparatorHover: 'rgba(4, 5, 6, 0.2)', lineWidth: 2 }, 'layer palette maps long/short series to semantic theme tokens')
const css = readFileSync(new URL('../../../app/app.css', import.meta.url), 'utf8')
for (const name of ['neutral', 'stone', 'mauve', 'taupe', 'olive', 'black', 'cream']) { const block = css.split(`[data-theme='${name}']`)[1]?.split('}')[0] ?? ''; check(block.includes('--long:') && block.includes('--short:'), `${name} theme defines semantic --long and --short tokens`) }

const connector = new FixtureConnector('fixture-a'), engine = createLiquidationsEngine([connector])
const controller = createLiquidationLayers({ engine, connectorId: 'fixture-a', instrument: 'BTCUSDT', intervalMs: MIN, candles })
const updates: LiquidationLayersSnapshot[] = []
const unsubscribe = controller.subscribe((snapshot) => { updates.push(snapshot) })
const initial = controller.snapshot()
same(initial.statuses.map((status) => status.id), [AGGREGATED_LIQUIDATIONS_ID, LIQUIDATION_EVENT_MARKS_ID], 'snapshot carries per-layer statuses')
same(initial.statuses.map((status) => [status.label, status.source.connectorId, status.source.dataType, status.source.instrument, status.status]), [[AGGREGATED_LIQUIDATIONS_NAME, 'fixture-a', 'liquidations', 'BTCUSDT', 'idle'], [LIQUIDATION_EVENT_MARKS_NAME, 'fixture-a', 'liquidations', 'BTCUSDT', 'idle']], 'each layer exposes its source and idle status')
eq(initial.aggregated.attachment.placement, 'pane', 'aggregated layer attaches to a native separate pane'); eq(initial.aggregated.attachment.paneOrder, 1, 'aggregated pane defaults below the price pane'); eq(initial.eventMarks.attachment.placement, 'overlay', 'event marks attach over the candle price pane')
same(initial.eventMarks.attachment.settings, { intervalMs: MIN, ...DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS }, 'event marks attachment persists the validated 0xDeck defaults alongside the interval')
same(initial.aggregated.descriptors, LIQUIDATION_DESCRIPTORS, 'aggregated layer declares long/short histogram descriptors')
controller.start(); same(controller.snapshot().statuses.map((status) => status.status), ['loading', 'loading'], 'starting the shared stream reports loading per layer'); eq(connector.subscriptions.length, 1, 'both layers share one upstream liquidations subscription')
const firstEvents = [liq(T0 + 10_000, 'long', 42_100, 1_000_000), liq(T0 + 20_000, 'short', 42_300, 100_000), liq(T0 + 2 * MIN + 30_000, 'short', 42_200, 10_000_000)]
for (const event of firstEvents) connector.emit(0, event)
const live = controller.snapshot()
same(live.statuses.map((status) => status.status), ['live', 'live'], 'one shared event stream updates both layers to live')
same(live.aggregated.series.map((series) => [series.key, series.points.map((point) => point.value)]), [['long', [-1_000_000]], ['short', [100_000, 10_000_000]]], 'both layers derive histogram values from the same processed events')
same(live.eventMarks.marks.map((mark) => [mark.time, mark.price, mark.side]), [[T0, 42_100, 'long'], [T0, 42_300, 'short'], [T0 + 2 * MIN, 42_200, 'short']], 'event marks derive from the same buffered events')
same([live.statuses[0].eventCount, live.statuses[0].pointCount, live.statuses[1].pointCount, live.statuses[1].skippedCount], [3, 3, 3, 0], 'per-layer status counts reflect their own output')
check(updates.length >= 4 && connector.subscriptions.length === 1, 'one subscription feeds snapshots for both layers')
connector.emit(0, { ...liq(T0 + 3 * MIN), notional: 0 }); same([controller.snapshot().statuses[0].skippedCount, controller.snapshot().statuses[1].skippedCount], [1, 1], 'malformed stream events increment skipped counts per layer')
controller.setCandles([]); const missing = controller.snapshot()
eq(missing.statuses[1].status, 'unavailable', 'missing candles surface unavailable on event marks only'); eq(missing.statuses[0].status, 'live', 'histogram pane stays live without candles'); check((missing.statuses[1].message ?? '').includes('No candles loaded'), 'missing candle data explains the layer state'); eq(missing.eventMarks.marks.length, 0, 'missing candles clear marks gracefully')
controller.setCandles(candles); same([controller.snapshot().statuses[1].status, controller.snapshot().eventMarks.marks.length], ['live', 3], 'restoring candles remaps event marks')
controller.setIntervalMs(2 * MIN); same(controller.snapshot().buckets, aggregateLiquidations([...firstEvents, { ...liq(T0 + 3 * MIN), notional: 0 }], 2 * MIN).buckets, 'changing candle interval re-aggregates buffered events deterministically'); controller.setIntervalMs(MIN)
connector.fail(0, new Error('stream down')); const failed = controller.snapshot()
check(failed.statuses.every((status) => status.status === 'error' && status.message === 'stream down'), 'stream errors surface per layer with a message'); eq(failed.eventMarks.marks.length, 3, 'errors retain existing layer data instead of crashing')
connector.emit(0, liq(T0 + 4 * MIN, 'long', 42_050, 50)); same(controller.snapshot().statuses.map((status) => status.status), ['live', 'live'], 'the next shared event recovers from a transient error')
controller.stop(); const stopped = controller.snapshot(); same(stopped.statuses.map((status) => status.status), ['idle', 'idle'], 'stopping releases the stream and resets statuses'); eq(connector.subscriptions[0].unsubscribes, 1, 'last consumer stops the shared upstream once')
controller.stop(); eq(connector.subscriptions[0].unsubscribes, 1, 'repeated stop stays idempotent'); unsubscribe()
const missingController = createLiquidationLayers({ engine, connectorId: '', instrument: 'BTCUSDT', intervalMs: MIN }); missingController.start()
same([missingController.snapshot().statuses[0].status, missingController.snapshot().statuses[0].message], ['unavailable', 'Select a connector and instrument for liquidations.'], 'missing source reports unavailable without subscribing'); eq(connector.subscriptions.length, 1, 'missing source never touches the engine')
const badInterval = createLiquidationLayers({ engine, connectorId: 'fixture-a', instrument: 'BTCUSDT', intervalMs: 0 }); badInterval.start()
same([badInterval.snapshot().statuses[0].status, badInterval.snapshot().statuses[0].message], ['unavailable', 'Select a valid candle interval for liquidations.'], 'invalid interval reports unavailable')
const unknown = createLiquidationLayers({ engine, connectorId: 'missing', instrument: 'BTCUSDT', intervalMs: MIN }); unknown.start()
check(unknown.snapshot().statuses.every((status) => status.status === 'error' && status.message === 'Unknown connector "missing".'), 'engine subscription errors surface gracefully per layer'); unknown.stop()
const evict = createLiquidationLayers({ engine, connectorId: 'fixture-a', instrument: 'BTCUSDT', intervalMs: MIN, candles, maxEvents: 2 }); evict.start()
for (const [index, timestamp] of [T0, T0 + MIN, T0 + 2 * MIN].entries()) connector.emit(connector.subscriptions.length - 1, liq(timestamp, index === 0 ? 'long' : 'short', 42_000, 1_000_000))
same([evict.snapshot().statuses.map((status) => [status.eventCount, status.skippedCount]), evict.snapshot().buckets, evict.snapshot().eventMarks.marks], [[[2, 0], [2, 0]], [{ time: T0 + MIN, longNotional: 0, shortNotional: 1_000_000 }, { time: T0 + 2 * MIN, longNotional: 0, shortNotional: 1_000_000 }], [{ time: T0 + MIN, price: 42_000, side: 'short', notional: 1_000_000, size: 2.5 }, { time: T0 + 2 * MIN, price: 42_000, side: 'short', notional: 1_000_000, size: 2.5 }]], 'maxEvents evicts the oldest buffered event from both layers without marking it skipped'); evict.stop()
const savedSettings = createLiquidationLayers({ engine, connectorId: 'fixture-a', instrument: 'BTCUSDT', intervalMs: MIN, candles, eventMarksSettings: { minNotionalUsd: '100000', showShort: false, labelThresholdUsd: 2_000 } }); savedSettings.start()
same(savedSettings.snapshot().eventMarks.attachment.settings, { intervalMs: MIN, minNotionalUsd: 100_000, showLong: true, showShort: false, labelThresholdUsd: 2_000 }, 'saved event marks settings are sanitized into the attachment settings')
for (const event of [liq(T0 + 1_000, 'long', 42_000, 1_000_000), liq(T0 + 2_000, 'short', 42_200, 5_000_000), liq(T0 + 3_000, 'long', 42_100, 100_000)]) connector.emit(connector.subscriptions.length - 1, event)
const savedSnapshot = savedSettings.snapshot()
same([savedSnapshot.marks.filtered, savedSnapshot.eventMarks.marks.map((mark) => [mark.side, mark.notional, mark.size])], [1, [['long', 1_000_000, 2.5], ['long', 100_000, 1]]], 'saved event marks settings filter live events by side and threshold with bounded notional sizes'); savedSettings.stop()
for (const invalidMaxEvents of [Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
  const capped = createLiquidationLayers({ engine, connectorId: 'fixture-a', instrument: 'BTCUSDT', intervalMs: MIN, maxEvents: invalidMaxEvents }); capped.start()
  for (let index = 0; index < 4097; index += 1) connector.emit(connector.subscriptions.length - 1, liq(T0 + index * MIN, 'long', 42_000, 1))
  const snap = capped.snapshot(); capped.stop(); same([snap.statuses[0].eventCount, snap.buckets.length, snap.buckets[0].time, snap.buckets.at(-1)?.time], [4096, 4096, T0 + MIN, T0 + 4096 * MIN], `invalid maxEvents ${String(invalidMaxEvents)} coalesces to the default 4096-event bound and evicts the oldest event`)
}
const source = readFileSync(new URL('./layers.ts', import.meta.url), 'utf8') + readFileSync(new URL('./eventMarks.ts', import.meta.url), 'utf8')
const runtimeSource = source.replace(/^import type [^\n]* from 'lightweight-charts'$/gm, '')
check(!/(?:from\s*['"]lightweight-charts['"]|(?<!typeof )import\(\s*['"]lightweight-charts['"]\s*\))/.test(runtimeSource), 'layer modules keep Lightweight Charts type-only and lazy')
check(!/(?:from|import\()\s*['"]ccxt/i.test(source), 'layer modules have no CCXT coupling')
console.log(`PASS: liquidation layer checks (${checks} assertions)`)
