/** Deterministic chart viewport and integer price-label checks: formatter semantics, schema validation, selection isolation, settings round-trips and fallbacks. */
import { applyWidgetRuntimePatch } from '../../container/widgetRuntime.ts'
import type { JsonObject, WidgetConfig } from '../../workspace/core/model.ts'
import {
  CHART_VIEWPORT_DEFAULT_PRESENTATION, CHART_VIEWPORT_SETTINGS_KEY, CHART_VIEWPORT_VERSION,
  chartViewportFromSettings, chartViewportSelectionKey, chartViewportSettingsPatch, parseChartViewport,
  parseChartViewportSettings, sanitizeChartAutoScale, sanitizeChartLogicalRange, sanitizeChartPriceRange,
  sanitizeChartRightOffset, sanitizeChartScaleMargins, sanitizeChartTimeRange,
} from './chartViewport.ts'
import { formatPriceLabelInteger, PRICE_LABEL_INTEGER_FORMAT } from './priceLabelFormat.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const eq = (actual: unknown, expected: unknown, message: string) =>
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string) => eq(JSON.stringify(actual), JSON.stringify(expected), message)

// 0xDeck priceLabelFormat semantics: nearest integer labels for a per-series priceFormat.
eq(formatPriceLabelInteger(48000), '48000', 'an integer price renders without a decimal point')
eq(formatPriceLabelInteger(46751.4), '46751', 'a fractional price rounds down to the nearest integer')
eq(formatPriceLabelInteger(46751.5), '46752', 'half rounds up to the nearest integer')
eq(formatPriceLabelInteger(46750.5), '46751', 'half on an odd base still rounds to the nearer integer')
eq(formatPriceLabelInteger(-46751.4), '-46751', 'negative prices round toward the nearest integer')
eq(formatPriceLabelInteger(0), '0', 'zero renders as a plain zero')
eq(formatPriceLabelInteger(-0.4), '0', 'negative zero rounds to a plain zero label')
for (const price of [48000, 48000.0, 46751.4, 46751.5, 1.999, 0, -0.4]) {
  const label = formatPriceLabelInteger(price)
  check(!label.includes('.') && !label.includes(',') && !label.includes('.00'), `integer label has no decimal point or grouping separator for ${price}`)
}
for (const price of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
  const label = formatPriceLabelInteger(price)
  eq(label, 'n/a', `non-finite price ${String(price)} falls back to n/a`)
  check(!label.includes('NaN') && !label.includes('Infinity'), 'non-finite fallback never leaks NaN or Infinity')
}
eq(PRICE_LABEL_INTEGER_FORMAT.type, 'custom', 'price format declares a custom formatter')
eq(PRICE_LABEL_INTEGER_FORMAT.formatter, formatPriceLabelInteger, 'price format uses the integer label formatter by identity')
same(Object.keys(PRICE_LABEL_INTEGER_FORMAT), ['type', 'formatter'], 'price format omits minMove and any extra field')
eq('minMove' in PRICE_LABEL_INTEGER_FORMAT, false, 'price format never sets minMove so tick spacing stays at the library default')
check(!formatPriceLabelInteger(1.234).includes('%') && !formatPriceLabelInteger(1.234).includes('K') && !formatPriceLabelInteger(1.234).includes('M'), 'integer formatter adds no percent, K or M suffix')

const selectionA = { connectorId: 'binance-usdm', instrument: 'BTCUSDT', timeframe: '1m' }
const selectionB = { connectorId: 'binance-usdm', instrument: 'BTCUSDT', timeframe: '1h' }
const validRaw = () => ({
  version: CHART_VIEWPORT_VERSION,
  visibleLogicalRange: { from: 120, to: 240 },
  visibleTimeRange: { from: 1_700_000_000, to: 1_700_001_000 },
  autoScale: true,
  priceRange: null,
  scaleMargins: { top: 0.1, bottom: 0.1 },
  rightOffset: 8,
})
const validViewport = parseChartViewport(validRaw())
check(validViewport, 'a valid versioned viewport parses')
same(validViewport, validRaw(), 'a valid viewport round-trips without coercion')
same(parseChartViewport(JSON.parse(JSON.stringify(validViewport))), validViewport, 'a parsed viewport survives JSON serialization round-trips')
eq('logicalFromOffsetFromTimeAnchor' in validViewport, false, 'an absent time-anchor offset stays omitted')

// Sanitizers reject malformed or non-finite fields and preserve valid bounds.
same(sanitizeChartLogicalRange({ from: 1, to: 2 }), { from: 1, to: 2 }, 'finite ascending logical range is accepted')
eq(sanitizeChartLogicalRange({ from: 2, to: 1 }), null, 'reversed logical range is rejected')
eq(sanitizeChartLogicalRange({ from: Number.NaN, to: 2 }), null, 'non-finite logical range is rejected')
eq(sanitizeChartLogicalRange('1-2'), null, 'non-object logical range is rejected')
same(sanitizeChartTimeRange({ from: 10.9, to: 20.1 }), { from: 10, to: 20 }, 'time range truncates to whole UTC seconds')
eq(sanitizeChartTimeRange({ from: 0, to: 20 }), null, 'time range rejects non-positive seconds')
eq(sanitizeChartTimeRange({ from: 20, to: 20 }), null, 'empty time range is rejected')
eq(sanitizeChartTimeRange({ from: 10, to: Number.POSITIVE_INFINITY }), null, 'non-finite time range is rejected')
same(sanitizeChartPriceRange({ from: 100, to: 101 }), { from: 100, to: 101 }, 'finite ascending price range is accepted')
eq(sanitizeChartPriceRange({ from: 101, to: 100 }), null, 'reversed price range is rejected')
eq(sanitizeChartPriceRange({ from: Number.NaN, to: 101 }), null, 'non-finite price range is rejected')
same(sanitizeChartScaleMargins({ top: 0.1, bottom: 0.2 }), { top: 0.1, bottom: 0.2 }, 'finite scale margins within the plot are accepted')
same(sanitizeChartScaleMargins({ top: 0, bottom: 0 }), { top: 0, bottom: 0 }, 'zero scale margins are accepted')
eq(sanitizeChartScaleMargins({ top: 0.6, bottom: 0.4 }), null, 'scale margins summing to one are rejected')
eq(sanitizeChartScaleMargins({ top: -0.1, bottom: 0.1 }), null, 'negative scale margins are rejected')
eq(sanitizeChartScaleMargins({ top: 1, bottom: 0 }), null, 'scale margins at or above one are rejected')
eq(sanitizeChartScaleMargins({ top: Number.NaN, bottom: 0.1 }), null, 'non-finite scale margins are rejected')
eq(sanitizeChartAutoScale('true'), null, 'non-boolean autoScale is rejected')
eq(sanitizeChartAutoScale(false), false, 'boolean autoScale is preserved')
eq(sanitizeChartRightOffset(Number.NaN), null, 'non-finite rightOffset is rejected')
eq(sanitizeChartRightOffset('8'), null, 'non-numeric rightOffset is rejected')
eq(sanitizeChartRightOffset(0), 0, 'zero rightOffset is preserved')
eq(sanitizeChartRightOffset(-3), -3, 'finite negative rightOffset is preserved like the reference')

// Whole-viewport parsing: version, ranges, autoScale, priceRange and optional anchor.
for (const invalid of [null, undefined, 'viewport', [], 42]) eq(parseChartViewport(invalid), null, `non-object viewport ${String(invalid)} is rejected`)
eq(parseChartViewport({ ...validRaw(), version: 0 }), null, 'version 0 is rejected')
eq(parseChartViewport({ ...validRaw(), version: CHART_VIEWPORT_VERSION + 1 }), null, 'a future viewport version is rejected')
eq(parseChartViewport({ ...validRaw(), visibleLogicalRange: { from: 240, to: 240 } }), null, 'empty logical range is rejected')
eq(parseChartViewport({ ...validRaw(), visibleLogicalRange: { from: 300, to: 240 } }), null, 'reversed logical range is rejected')
eq(parseChartViewport({ ...validRaw(), visibleLogicalRange: { from: 120, to: Number.POSITIVE_INFINITY } }), null, 'non-finite logical range is rejected')
eq(parseChartViewport({ ...validRaw(), visibleTimeRange: { from: 1_700_001_000, to: 1_700_000_000 } }), null, 'reversed time range is rejected')
eq(parseChartViewport({ ...validRaw(), visibleTimeRange: { from: 0, to: 1_700_001_000 } }), null, 'non-positive time anchor is rejected')
eq(parseChartViewport({ ...validRaw(), autoScale: 'yes' }), null, 'non-boolean autoScale is rejected')
eq(parseChartViewport({ ...validRaw(), autoScale: false, priceRange: null }), null, 'manual scale without a price range is rejected')
const manual = parseChartViewport({ ...validRaw(), autoScale: false, priceRange: { from: 46_000, to: 48_000 } })
check(manual, 'manual scale with a valid price range parses')
same(manual.priceRange, { from: 46_000, to: 48_000 }, 'manual price range is preserved')
eq(parseChartViewport({ ...validRaw(), autoScale: false, priceRange: { from: 48_000, to: 46_000 } }), null, 'reversed manual price range is rejected')
eq(parseChartViewport({ ...validRaw(), priceRange: { from: 48_000, to: Number.NaN } }), null, 'non-finite price range is rejected')
same(parseChartViewport({ ...validRaw(), priceRange: undefined }), validViewport, 'an omitted price range normalizes to null')
const anchored = parseChartViewport({ ...validRaw(), logicalFromOffsetFromTimeAnchor: -2.5 })
check(anchored, 'a finite time-anchor offset parses')
eq(anchored.logicalFromOffsetFromTimeAnchor, -2.5, 'a finite time-anchor offset is preserved')
eq(parseChartViewport({ ...validRaw(), logicalFromOffsetFromTimeAnchor: Number.NaN }), null, 'non-finite time-anchor offset is rejected')
eq(parseChartViewport({ ...validRaw(), scaleMargins: { top: 0.5, bottom: 0.5 } }), null, 'scale margins summing to one are rejected')
eq(parseChartViewport({ ...validRaw(), rightOffset: Number.NEGATIVE_INFINITY }), null, 'non-finite rightOffset is rejected')
same(CHART_VIEWPORT_DEFAULT_PRESENTATION, { autoScale: true, scaleMargins: { top: 0.1, bottom: 0.1 }, rightOffset: 8 }, 'default presentation keeps autoscale, 10% margins and right offset 8')

// Selection-scoped keys isolate exchange/connector, instrument and timeframe and reject incomplete selections.
const keyA = chartViewportSelectionKey(selectionA) ?? ''
check(keyA.length > 0, 'a complete selection yields a stable viewport key')
eq(chartViewportSelectionKey({ ...selectionA }), keyA, 'identical selections derive the same key')
check(keyA !== chartViewportSelectionKey({ ...selectionA, connectorId: 'hyperliquid' }), 'changing exchange changes the key')
check(keyA !== chartViewportSelectionKey({ ...selectionA, instrument: 'ETHUSDT' }), 'changing instrument changes the key')
check(keyA !== chartViewportSelectionKey(selectionB), 'changing timeframe changes the key')
eq(chartViewportSelectionKey({ connectorId: '', instrument: 'BTCUSDT', timeframe: '1m' }), null, 'empty exchange yields no key')
eq(chartViewportSelectionKey({ connectorId: 'binance-usdm', instrument: '   ', timeframe: '1m' }), null, 'blank instrument yields no key')
eq(chartViewportSelectionKey({ connectorId: 'binance-usdm', instrument: 'BTCUSDT', timeframe: '' }), null, 'empty timeframe yields no key')

// WidgetConfig settings patch round-trip, selection isolation and fallback behavior.
const viewportB = parseChartViewport({ ...validRaw(), visibleLogicalRange: { from: 10, to: 20 }, visibleTimeRange: { from: 1_700_100_000, to: 1_700_200_000 } })
check(viewportB, 'second selection viewport parses')
const patchA = chartViewportSettingsPatch({ timeframe: '1m' }, selectionA, validViewport)
check(patchA, 'a complete selection with a valid viewport yields a settings patch')
same(Object.keys(patchA), [CHART_VIEWPORT_SETTINGS_KEY], 'settings patch owns only the chartViewport key')
const settingsAfterA = { timeframe: '1m', ...patchA }
same(chartViewportFromSettings(settingsAfterA, selectionA), validViewport, 'a saved viewport restores for its own selection')
eq(chartViewportFromSettings(settingsAfterA, selectionB), null, 'another timeframe falls back to no saved viewport')
const patchB = chartViewportSettingsPatch(settingsAfterA, selectionB, viewportB)
check(patchB, 'a second selection patch builds from existing settings')
const settingsAfterB = { ...settingsAfterA, ...patchB }
same(chartViewportFromSettings(settingsAfterB, selectionA), validViewport, 'patching another selection keeps the first saved viewport')
same(chartViewportFromSettings(settingsAfterB, selectionB), viewportB, 'each selection restores its own viewport')
eq(settingsAfterB.timeframe, '1m', 'the viewport patch leaves unrelated settings untouched')
const serialized: JsonObject = JSON.parse(JSON.stringify(settingsAfterB))
same(chartViewportFromSettings(serialized, selectionA), validViewport, 'serialized settings round-trip keeps the first viewport')
same(chartViewportFromSettings(serialized, selectionB), viewportB, 'serialized settings round-trip keeps the second viewport')
same(parseChartViewportSettings({ bogus: validViewport, [keyA]: validViewport, [chartViewportSelectionKey(selectionB)]: { version: 1 } }), { [keyA]: validViewport }, 'settings parsing drops unrelated keys and malformed entries')
eq(chartViewportFromSettings(undefined, selectionA), null, 'missing settings fall back to no saved viewport')
eq(chartViewportFromSettings({ [CHART_VIEWPORT_SETTINGS_KEY]: 'broken' }, selectionA), null, 'a non-object viewport map falls back safely')
eq(chartViewportFromSettings({ [CHART_VIEWPORT_SETTINGS_KEY]: { [keyA]: { version: 1, visibleLogicalRange: { from: 5, to: 1 } } } }, selectionA), null, 'a malformed saved viewport falls back to no saved viewport')
eq(chartViewportSettingsPatch({ timeframe: '1m' }, { connectorId: '', instrument: 'BTCUSDT', timeframe: '1m' }, validViewport), null, 'an incomplete selection produces no settings patch')
eq(chartViewportSettingsPatch({ timeframe: '1m' }, selectionA, { ...validViewport, visibleLogicalRange: { from: 5, to: 1 } }), null, 'an invalid viewport produces no settings patch')

// WidgetConfig architecture: the patch is a valid settings patch through the existing runtime merge.
const widget: WidgetConfig = {
  containerId: 'container-1', toolId: 'candlestick-chart', connectorId: 'binance-usdm', dataType: 'candles', instrument: 'BTCUSDT',
  settings: { timeframe: '1m', layers: [] }, requiredModules: [{ id: 'candlestick-chart', version: '^0.1.0' }],
}
const nextWidget = applyWidgetRuntimePatch(widget, { settings: patchA })
check(nextWidget, 'the viewport settings patch applies through the WidgetConfig runtime merge')
eq(nextWidget.settings.timeframe, '1m', 'WidgetConfig selection settings survive the viewport patch')
same(nextWidget.settings.layers, [], 'WidgetConfig layer settings survive the viewport patch')
same(chartViewportFromSettings(nextWidget.settings, selectionA), validViewport, 'the patched WidgetConfig restores its saved viewport')

console.log(`PASS: chart viewport and price-label checks (${checks} assertions)`)
