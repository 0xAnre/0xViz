/** Deterministic preset model, compatibility reuse and My Widgets checks: `node workspace/presets/presets.test.ts`. */
import { moduleRegistry } from '../../app/modules.ts'
import { listCatalog } from '../../ui/catalog/catalog.ts'
import { SCREEN_COUNT } from '../core/model.ts'
import { parseWorkspaceConfig, serializeWorkspaceConfig } from '../core/storage.ts'
import { decodeShare, encodeShare } from '../sharing/share.ts'
import { validatePresetCompatibility } from '../validation/preset.ts'
import {
  BTC_CANDLESTICK_CHART_PRESET, BTC_LIQUIDATIONS_TABLE_PRESET, BTC_PRICE_CARD_PRESET, BTC_VWAP_WORKSPACE_PRESET, PREDEFINED_WIDGETS, PREDEFINED_WORKSPACES,
  buildWorkspaceFromPreset, getPredefinedWidget, getPredefinedWorkspace, listPredefinedWidgets, listPredefinedWorkspaces, listPresetDefinitions,
  presetAddition, presetValidationWidgets, validatePreset, validatePresetAgainstCatalogEntries, widgetPresetAddition,
} from './model.ts'
import { MY_WIDGETS_MAX_ENTRIES, MY_WIDGETS_STORAGE_KEY, createMyWidgetsStore } from './myWidgets.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (a: unknown, b: unknown, m: string): void => check(a === b, `${m} (expected ${String(b)}, got ${String(a)})`)
const same = (a: unknown, b: unknown, m: string): void => check(JSON.stringify(a) === JSON.stringify(b), `${m} (expected ${JSON.stringify(b)}, got ${JSON.stringify(a)})`)
const container = BTC_PRICE_CARD_PRESET.container, widget = BTC_PRICE_CARD_PRESET.widget
const fake = () => { let raw: string | null = null; return { storage: { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value } }, peek: () => raw, set: (value: string | null) => { raw = value } } }
const widgetShare = (w = widget) => encodeShare({ kind: 'widget', container, widget: w }).code
// Official maintainer-curated definitions, ownership/credit metadata and deterministic listing.
same(PREDEFINED_WIDGETS.map((p) => p.id), ['btc-price-card', 'btc-liquidations-table', 'btc-candlestick-chart'], 'predefined widget order')
check(PREDEFINED_WIDGETS.every((p) => p.kind === 'widget' && p.ownership.kind === 'official' && p.ownership.maintainer === '0xViz' && p.ownership.credit === 'Created by 0xViz maintainers'), 'official ownership and credit metadata')
check(PREDEFINED_WIDGETS.every((p) => p.description.length > 0 && p.widget.containerId === p.container.id && p.widget.requiredModules.every((m) => m.id && m.version === '^0.1.0')), 'definitions carry description, container link and required module versions')
same(listPredefinedWidgets(), PREDEFINED_WIDGETS, 'listing helper returns official widgets'); same(listPredefinedWorkspaces(), PREDEFINED_WORKSPACES, 'listing helper returns official workspaces')
same(listPresetDefinitions(), [...PREDEFINED_WIDGETS, ...PREDEFINED_WORKSPACES], 'listing helper combines presets'); eq(getPredefinedWidget('btc-price-card'), BTC_PRICE_CARD_PRESET, 'lookup finds predefined widget'); eq(getPredefinedWidget('missing'), undefined, 'unknown widget lookup'); eq(getPredefinedWorkspace('btc-vwap-workspace'), BTC_VWAP_WORKSPACE_PRESET, 'lookup finds workspace preset')
// BTC Price Card, BTC Candlestick Chart and BTC Liquidations Table shapes.
const price = BTC_PRICE_CARD_PRESET.widget, candle = BTC_CANDLESTICK_CHART_PRESET.widget, liq = BTC_LIQUIDATIONS_TABLE_PRESET.widget
same([price.toolId, price.connectorId, price.dataType, price.instrument, price.settings], ['kpi-card', 'binance-usdm', 'trades', 'BTCUSDT', { value: 'last-price', sparklineVariant: 'line' }], 'BTC Price Card selection, Last Price and Line Sparkline default')
same(price.requiredModules, [{ id: 'kpi-card', version: '^0.1.0' }, { id: 'binance-usdm', version: '^0.1.0' }], 'BTC Price Card required modules')
same([candle.toolId, candle.connectorId, candle.dataType, candle.instrument, candle.settings], ['candlestick-chart', 'binance-usdm', 'candles', 'BTCUSDT', { timeframe: '1h' }], 'BTC Candlestick Chart selection and timeframe')
same([liq.toolId, liq.connectorId, liq.dataType, liq.instrument], ['liquidations-table', 'binance-usdm', 'liquidations', 'BTCUSDT'], 'BTC Liquidations Table planned Tool and liquidations data')
const addition = widgetPresetAddition(BTC_PRICE_CARD_PRESET, 'container-9')
eq(addition.container.id, 'container-9', 'add builder assigns container id'); eq(addition.widget.containerId, 'container-9', 'add builder links widget to container'); same(addition.widget.settings, price.settings, 'add builder preserves non-executable settings')
check(price !== addition.widget && price.containerId === 'preset-btc-price-card' && presetAddition(BTC_PRICE_CARD_PRESET).kind === 'widget', 'add builder does not mutate preset and emits widget config')
// Canonical #76 validator reuse: compatibility, missing-module and missing-capability behavior without duplicate rules.
const priceReport = validatePreset(BTC_PRICE_CARD_PRESET), liqReport = validatePreset(BTC_LIQUIDATIONS_TABLE_PRESET), liqDirect = validatePresetCompatibility(presetValidationWidgets(BTC_LIQUIDATIONS_TABLE_PRESET), moduleRegistry), liqWidget = liqReport.widgets[0]?.report
check(priceReport.compatible && priceReport.widgets[0]?.report.compatible, 'BTC Price Card is compatible through #76')
same(priceReport.widgets[0]?.report.results.map((r) => r.status), ['compatible', 'compatible'], 'BTC Price Card module statuses come from validator')
same(validatePreset(BTC_CANDLESTICK_CHART_PRESET).widgets[0]?.report.results.map((r) => r.status), ['compatible', 'compatible'], 'BTC Candlestick Chart compatible statuses')
same(liqReport, liqDirect, 'preset validation result equals direct canonical #76 validatePresetCompatibility call'); check(!liqReport.compatible, 'BTC Liquidations Table is incompatible')
same(liqWidget?.results.map((r) => r.status), ['missing-module', 'missing-capability'], 'planned Tool and capability statuses from validator')
check(liqWidget?.issues[0]?.reason.includes('not installed') === true && liqWidget?.issues[1]?.reason.includes('lacks required capabilities: liquidations:BTCUSDT') === true, 'validator supplies missing-module and capability reasons'); same(liqWidget?.issues.map((i) => i.moduleId), ['liquidations-table', 'binance-usdm'], 'issue order follows widget requirements')
same(validatePresetAgainstCatalogEntries(BTC_PRICE_CARD_PRESET, listCatalog(moduleRegistry)), priceReport, 'catalog-facing wrapper equals registry validation')
// Five-chart BTC VWAP Workspace preset shape compatible with workspace/core Workspace/WidgetConfig/layout.
check(BTC_VWAP_WORKSPACE_PRESET.kind === 'workspace' && BTC_VWAP_WORKSPACE_PRESET.ownership.kind === 'official' && BTC_VWAP_WORKSPACE_PRESET.containers.length === 5 && BTC_VWAP_WORKSPACE_PRESET.widgets.length === 5, 'workspace preset carries five charts')
const built = buildWorkspaceFromPreset(BTC_VWAP_WORKSPACE_PRESET), parsed = parseWorkspaceConfig(serializeWorkspaceConfig({ formatVersion: 1, activeWorkspaceId: built.id, workspaces: [built] })), workspaceReport = validatePreset(BTC_VWAP_WORKSPACE_PRESET), workspaceDirect = validatePresetCompatibility(presetValidationWidgets(BTC_VWAP_WORKSPACE_PRESET), moduleRegistry)
check(parsed !== null && parsed.workspaces[0]?.screens.length === SCREEN_COUNT, 'workspace preset round-trips through workspace/core storage with nine Screens')
same(parsed.workspaces[0].screens[0].layout.containers.map((c) => c.id), BTC_VWAP_WORKSPACE_PRESET.containers.map((c) => c.id), 'workspace preset layout preserves five Container ids')
same(parsed.workspaces[0].screens[0].layout.stackOrder, BTC_VWAP_WORKSPACE_PRESET.containers.map((c) => c.id), 'workspace preset stack order matches Containers')
same(parsed.workspaces[0].screens[0].widgets.map((w) => w.containerId), BTC_VWAP_WORKSPACE_PRESET.containers.map((c) => c.id), 'every workspace widget keeps its Container placement'); check(parsed.workspaces[0].screens.slice(1).every((s) => s.widgets.length === 0 && s.layout.containers.length === 0), 'other Screens stay blank')
const charts = BTC_VWAP_WORKSPACE_PRESET.widgets, allLayers = charts.flatMap((w) => w.settings.layers as readonly Record<string, unknown>[]), layerIds = charts.flatMap((w) => w.requiredModules.map((m) => m.id))
check(charts.every((w) => w.toolId === 'candlestick-chart' && w.connectorId === 'binance-usdm' && w.dataType === 'candles' && w.instrument === 'BTCUSDT' && Array.isArray(w.settings.layers)), 'every workspace chart selects Binance BTCUSDT Candles and carries pane configs')
same(charts.map((w) => w.settings.timeframe), ['15m', '1h', '1h', '4h', '1d'], 'five charts use distinct and shared timeframes')
check(allLayers.some((l) => l.placement === 'overlay' && l.moduleId === 'time-based-vwap') && allLayers.some((l) => l.placement === 'pane' && l.moduleId === 'rolling-vwap-distance') && allLayers.some((l) => l.placement === 'pane' && l.moduleId === 'aggregated-liquidations') && allLayers.some((l) => l.placement === 'overlay' && l.moduleId === 'liquidation-event-marks'), 'overlay and pane layer configs use existing indicator/layer module ids')
check(['candlestick-chart', 'binance-usdm', 'time-based-vwap', 'rolling-vwap', 'rolling-vwap-distance', 'ema', 'rsi', 'aggregated-liquidations', 'liquidation-event-marks'].every((id) => layerIds.includes(id)), 'workspace required modules list real existing module/indicator IDs')
same(workspaceReport, workspaceDirect, 'workspace validation result equals direct #76 call'); check(!workspaceReport.compatible && workspaceReport.dependentWidgets.length === 5, 'unregistered indicator metadata is reported through validator rather than fabricated')
check(workspaceReport.dependentWidgets.every((entry) => entry.report.issues.every((issue) => issue.status === 'missing-module') && entry.report.issues.length >= 2), 'each chart reports missing indicator/layer modules via validator'); same(workspaceReport.affectedContainerIds, BTC_VWAP_WORKSPACE_PRESET.containers.map((c) => c.id), 'affected container ids preserve preset order')
const workspaceAddition = presetAddition(BTC_VWAP_WORKSPACE_PRESET)
check(workspaceAddition.kind === 'workspace' && workspaceAddition.workspace.screens.length === SCREEN_COUNT, 'workspace presetAddition emits deterministic nine-Screen workspace config'); same(workspaceAddition.kind === 'workspace' ? workspaceAddition.workspace : null, built, 'presetAddition workspace is deterministic')
// Non-executable config only: #77 sanitization finds nothing private/executable/market in presets and round-trips them.
for (const preset of PREDEFINED_WIDGETS) { const encoded = encodeShare({ kind: 'widget', container: preset.container, widget: preset.widget }), decoded = decodeShare(encoded.code); eq(encoded.removed.length, 0, `${preset.id} carries no private/executable/market fields`); check(decoded.ok && decoded.share.widget?.widget.toolId === preset.widget.toolId, `${preset.id} round-trips through canonical share format`) }
const vwapEncoded = encodeShare({ kind: 'workspace', workspace: built }), vwapDecoded = decodeShare(vwapEncoded.code)
eq(vwapEncoded.removed.length, 0, 'BTC VWAP Workspace preset carries no private/executable/market fields'); check(vwapDecoded.ok && vwapDecoded.share.kind === 'workspace' && vwapDecoded.share.workspace !== undefined, 'BTC VWAP Workspace preset round-trips as workspace share')
// My Widgets: versioned localStorage adapter, sanitization via #77, duplicate-safe ids, rename/delete, corrupt/quota/cap.
const memoryStore = createMyWidgetsStore(null), memorySave = memoryStore.save({ name: '  My BTC Card  ', container, widget })
check(memorySave.ok && memoryStore.list().length === 1, 'memory fallback saves and lists when storage is unavailable'); check(memoryStore.list()[0]?.ownership.kind === 'personal' && memoryStore.list()[0]?.ownership.credit === 'Created by you', 'My Widgets ownership is personal credit')
const file = fake(), store = createMyWidgetsStore(file.storage)
const dirtyWidget = { ...widget, settings: { value: 'last-price', sparklineVariant: 'line', apiKey: 'fixture-api-key', email: 'fixture@example.invalid', script: 'javascript:alert(1)', candles: ['fixture-market-payload'], nested: { keep: 'safe', superSecret: 'fixture-secret' } } }, dirtySave = store.save({ name: 'My BTC Price Card', description: 'Saved locally', container, widget: dirtyWidget })
check(dirtySave.ok && dirtySave.record.id === 'my-widget-1', 'first personal widget gets deterministic id'); same(dirtySave.ok ? dirtySave.record.widget.settings : null, { value: 'last-price', sparklineVariant: 'line', nested: { keep: 'safe' } }, '#77 sanitization strips credential, executable and market-payload fields')
check(file.peek()?.includes('0xviz-share') === true && file.peek()?.includes('"version":1') === true, 'storage envelope is versioned and uses the #77 widget share format'); check(!['fixture-api-key', 'fixture@example.invalid', 'javascript:alert(1)', 'fixture-market-payload', 'fixture-secret'].some((secret) => String(file.peek()).includes(secret)), 'stored payload never contains stripped fixtures')
file.set(null)
const second = store.save({ name: 'Second', container, widget }), duplicateName = store.save({ name: 'Second', container, widget }), updated = store.save({ id: 'my-widget-1', name: 'Updated', container, widget })
check(second.ok && duplicateName.ok && duplicateName.record.id === 'my-widget-2' && store.list().length === 2, 'duplicate names get unique ids'); check(updated.ok && store.list().length === 2 && store.list()[0]?.name === 'Updated', 'saving an existing id updates instead of duplicating')
check(store.rename('my-widget-2', '  Renamed  ') && store.list()[1]?.name === 'Renamed' && !store.rename('missing', 'X') && !store.rename('my-widget-2', '   '), 'rename trims and rejects unknown/blank'); check(store.get('my-widget-1')?.name === 'Updated' && store.get('missing') === undefined, 'get finds saved widget and misses unknown')
const liqSaved = store.save({ name: 'Liquidations', id: 'liquidations-saved', container: BTC_LIQUIDATIONS_TABLE_PRESET.container, widget: BTC_LIQUIDATIONS_TABLE_PRESET.widget }), liqSavedReport = liqSaved.ok ? validatePreset(liqSaved.record) : null
check(liqSaved.ok && liqSavedReport !== null && !liqSavedReport.compatible && liqSavedReport.widgets[0]?.report.results[0]?.status === 'missing-module', 'saved widget keeps canonical #76 missing-module result'); check(store.remove('liquidations-saved') && store.list().length === 2 && !store.remove('missing'), 'delete removes saved widget and reports unknown ids')
file.set('not json'); same(store.list(), [], 'malformed storage yields empty list'); file.set(JSON.stringify({ version: 99, widgets: [] })); same(store.list(), [], 'unsupported version yields empty list')
file.set(JSON.stringify({ version: 1, widgets: [{ id: 'corrupt', name: 'Bad', description: '', shareCode: 'not-a-share' }, { id: 'my-widget-1', name: 'Recovered', description: '', shareCode: widgetShare() }] })); same(store.list().map((r) => r.id), ['my-widget-1'], 'corrupt entries are dropped and valid entries recovered')
file.set(JSON.stringify({ version: 1, widgets: [{ id: 'my-widget-1', name: 'A', description: '', shareCode: widgetShare() }, { id: 'my-widget-1', name: 'B', description: '', shareCode: widgetShare() }] })); same(store.list().map((r) => r.name), ['A'], 'duplicate stored ids keep the first entry'); file.set(JSON.stringify({ version: 1, widgets: [{ unexpected: true }] })); same(store.list(), [], 'unexpected shape entries are rejected')
check(!store.save({ name: '   ', container, widget }).ok && !store.save({ name: 'x', id: 'Bad Id!', container, widget }).ok && !store.save({ name: 'x', container: { ...container, id: '' }, widget }).ok, 'invalid name, id and widget configuration are rejected')
const quotaStore = createMyWidgetsStore({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError') } }), quotaResult = quotaStore.save({ name: 'Quota', container, widget }), capStore = createMyWidgetsStore(fake().storage)
check(!quotaResult.ok && quotaResult.error.includes('quota'), 'quota failure returns an error result without throwing')
for (let index = 0; index < MY_WIDGETS_MAX_ENTRIES; index += 1) check(capStore.save({ name: `Widget ${index}`, container, widget }).ok, `save ${index + 1} within cap`)
const capped = capStore.save({ name: 'Overflow', container, widget }); check(!capped.ok && capped.error.includes(String(MY_WIDGETS_MAX_ENTRIES)) && capStore.list().length === MY_WIDGETS_MAX_ENTRIES, 'entry cap rejects overflow and keeps stored widgets')
check(MY_WIDGETS_STORAGE_KEY === '0xviz-my-widgets' && JSON.stringify(PREDEFINED_WIDGETS).includes('btc-price-card'), 'storage key and preset JSON shape')
console.log(`PASS: preset and My Widgets checks (${checks} assertions)`)
