/** Deterministic KPI Card checks (selection flow, compatibility, formatting, variants, states, metadata, import policy). */
// @ts-ignore project test harness lacks @types/node declarations
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import type { ConnectorMetadata } from '../../contracts/index.ts'
import { MODULE_METADATA, moduleRegistry } from '../../app/modules.ts'
import { createModuleRegistry } from '../../app/registry.ts'
import {
  DEFAULT_SPARKLINE_VARIANT, EMPTY_KPI_CARD_SELECTION, KPI_CARD_ID, KPI_CARD_NAME, KPI_CARD_SUPPORTED_DATA, KPI_MENU_REASONS,
  KPI_STATUS_MESSAGES, LAST_PRICE_LABEL, LAST_PRICE_VALUE, MIN_SPARKLINE_POINTS, SPARKLINE_VARIANTS, SPARKLINE_VARIANT_OPTIONS,
  applyKpiSelection, classifyKpiSeries, formatLastPrice, isSparklineVariant, kpiConnectorOptions, kpiDataTypeOptions,
  kpiInstrumentOptions, kpiMenuAvailability, kpiRequestKey, kpiSelectionRequest, kpiSeriesPrices, kpiValueOptions,
  parseSparklineVariant, sparklineVariantLabel, createKpiSeriesListener, type KpiSeriesState,
} from './kpiCardModel.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const eq = (actual: unknown, expected: unknown, message: string) =>
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string) => eq(JSON.stringify(actual), JSON.stringify(expected), message)

same(kpiMenuAvailability(EMPTY_KPI_CARD_SELECTION), { connector: true, instrument: false, dataType: false, value: false }, 'blank KPI Card enables Connector only')
const connected = applyKpiSelection(EMPTY_KPI_CARD_SELECTION, 'connectorId', 'binance-usdm')
same(kpiMenuAvailability(connected), { connector: true, instrument: true, dataType: false, value: false }, 'Connector enables Instrument')
const instrumented = applyKpiSelection(connected, 'instrument', 'BTCUSDT')
same(kpiMenuAvailability(instrumented), { connector: true, instrument: true, dataType: true, value: false }, 'Instrument enables Data type')
const typed = applyKpiSelection(instrumented, 'dataType', 'trades')
same(kpiMenuAvailability(typed), { connector: true, instrument: true, dataType: true, value: true }, 'Data type enables Value')
eq(kpiSelectionRequest(typed), undefined, 'missing Value has no shared Trades request')
const complete = applyKpiSelection(typed, 'value', LAST_PRICE_VALUE)
same(kpiSelectionRequest(complete), { connectorId: 'binance-usdm', dataType: 'trades', instrument: 'BTCUSDT' }, 'complete selection builds one shared Trades request')
same(applyKpiSelection(complete, 'connectorId', 'binance-usdm'), { connectorId: 'binance-usdm', instrument: '', dataType: '', value: '' }, 'changing Connector resets dependent choices')
same(applyKpiSelection(complete, 'instrument', 'BTCUSDT'), { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: '', value: '' }, 'changing Instrument resets Data type and Value')
same(applyKpiSelection(complete, 'dataType', 'trades'), { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'trades', value: '' }, 'changing Data type resets Value')
eq(kpiSelectionRequest({ ...complete, dataType: 'candles' }), undefined, 'Candles never builds a KPI Card Trades request')
eq(kpiSelectionRequest({ ...complete, value: '' }), undefined, 'cleared Value stops the shared request')
eq(kpiRequestKey(kpiSelectionRequest(complete)), kpiRequestKey(kpiSelectionRequest({ ...complete })), 'matching selections share one stream dependency key')
check(kpiRequestKey(kpiSelectionRequest(complete)) !== kpiRequestKey(kpiSelectionRequest({ ...complete, connectorId: 'other' })), 'different Connector has a distinct stream key')
eq(kpiRequestKey(undefined), '', 'missing request has an empty key')

same(kpiConnectorOptions(moduleRegistry).map((option) => [option.value, option.label, option.disabled]), [
  ['binance-usdm', 'Binance USD-M', false], ['hyperliquid', 'Hyperliquid', false], ['lighter', 'Lighter', false],
  ['marketlens', 'MarketLens Hyperliquid L4', true], ['mdv', 'Market Data Vault', true], ['polymarket', 'Polymarket', true],
], 'registry lists Binance USD-M, Hyperliquid and Lighter as compatible Trades Connectors and keeps extended-only Connectors disabled')
check(kpiConnectorOptions(moduleRegistry).filter((option) => option.disabled).every((option) => option.reason?.includes('declares no available data') === true), 'disabled Connectors carry the registry compatibility reason')
same(kpiInstrumentOptions(moduleRegistry, 'binance-usdm'), [{ value: 'BTCUSDT', label: 'BTCUSDT USD-M perpetual', disabled: false }], 'Binance USD-M lists BTCUSDT USD-M perpetual')
same(kpiInstrumentOptions(moduleRegistry, 'hyperliquid'), [{ value: 'BTCUSDT', label: 'BTCUSDT USDC perpetual', disabled: false }], 'Hyperliquid lists BTCUSDT USDC perpetual for its base Trades capability')
same(kpiInstrumentOptions(moduleRegistry, 'lighter'), [{ value: 'BTCUSDT', label: 'BTCUSDT USDC perpetual', disabled: false }], 'Lighter lists BTCUSDT USDC perpetual for its base Trades capability')
const dataTypes = kpiDataTypeOptions(moduleRegistry, 'binance-usdm', 'BTCUSDT')
same(dataTypes.map((option) => [option.value, option.label, option.disabled]), [['trades', 'Trades', false], ['candles', 'Candles', true]], 'Trades is enabled and Candles is unavailable')
check(dataTypes[1].reason?.includes('KPI Card does not support Candles') ?? false, 'unsupported Data type carries its reason')
same(kpiDataTypeOptions(moduleRegistry, 'lighter', 'BTCUSDT').map((option) => [option.value, option.label, option.disabled]), [['trades', 'Trades', false]], 'Lighter offers only its supplied Trades data type')
same(kpiValueOptions(kpiMenuAvailability(typed)), [{ value: LAST_PRICE_VALUE, label: LAST_PRICE_LABEL, disabled: false }], 'Last Price is available after data selection')
const blockedValue = kpiValueOptions(kpiMenuAvailability(instrumented))[0]
check(blockedValue.disabled && blockedValue.reason === KPI_MENU_REASONS.value, 'Value is unavailable with its reason before Data type selection')

const ethCandles: ConnectorMetadata = {
  id: 'eth-candles', displayName: 'ETH Candles', type: 'connector', version: '1.0.0', author: 'test',
  capabilities: [{ dataType: 'candles', instruments: ['ETHUSDT'] }],
}
const customRegistry = createModuleRegistry([...MODULE_METADATA, ethCandles])
const ethConnector = kpiConnectorOptions(customRegistry).find((option) => option.value === 'eth-candles')
check(ethConnector?.disabled === true && Boolean(ethConnector?.reason?.includes('kpi-card')), 'incompatible Connector stays listed disabled with registry reason')
const ethInstrument = kpiInstrumentOptions(customRegistry, 'eth-candles')[0]
check(ethInstrument?.disabled === true && Boolean(ethInstrument.reason?.includes('KPI Card does not support')), 'incompatible Instrument stays listed disabled with reason')
same(kpiDataTypeOptions(customRegistry, 'eth-candles', 'BTCUSDT').map((option) => option.disabled), [true, true], 'each unsupported Data type is unavailable with a reason')
same(kpiInstrumentOptions(customRegistry, 'missing'), [], 'unknown Connector has no Instrument options')

eq(formatLastPrice(67432.1), '67,432.10', 'Last Price formats two fixed decimals with grouping')
eq(formatLastPrice(100000), '100,000.00', 'whole Last Price keeps two decimals')
eq(formatLastPrice(0), '0.00', 'zero Last Price formats deterministically')
eq(formatLastPrice(Number.NaN), '—', 'non-finite Last Price stays an em dash')
same(SPARKLINE_VARIANTS, ['line', 'area', 'bar'], 'Line, Area and Bar variants are supported')
eq(DEFAULT_SPARKLINE_VARIANT, 'line', 'Line is the default Sparkline variant')
eq(parseSparklineVariant(undefined), 'line', 'missing variant falls back to Line')
eq(parseSparklineVariant('area'), 'area', 'Area variant parses')
eq(parseSparklineVariant('bar'), 'bar', 'Bar variant parses')
eq(parseSparklineVariant('pie'), 'line', 'unknown variant falls back to Line')
check(isSparklineVariant('bar') && !isSparklineVariant('pie'), 'variant guard accepts only supported variants')
same(SPARKLINE_VARIANT_OPTIONS, [{ value: 'line', label: 'Line', disabled: false }, { value: 'area', label: 'Area', disabled: false }, { value: 'bar', label: 'Bar', disabled: false }], 'variant options list Line, Area and Bar')
eq(sparklineVariantLabel('area'), 'Area', 'variant label is human readable')

eq(classifyKpiSeries(undefined), 'loading', 'inactive series stays loading')
eq(classifyKpiSeries({ samples: [], lastPrice: undefined }), 'loading', 'no real points stays loading')
eq(classifyKpiSeries({ samples: [], lastPrice: 67000 }), 'insufficient', 'one real Last Price without trend points is insufficient')
eq(classifyKpiSeries({ samples: [{ price: 67000 }, { price: 67100 }], lastPrice: 67100 }), 'live', 'two real points make the Sparkline live')
eq(MIN_SPARKLINE_POINTS, 2, 'Sparkline needs at least two points')
same(kpiSeriesPrices({ samples: [{ price: 1 }, { price: 2 }], lastPrice: 2 }), [1, 2], 'series prices preserve sample order')
same(kpiSeriesPrices(undefined), [], 'inactive series has no prices')
const frozenSnapshot = Object.freeze({ samples: Object.freeze([Object.freeze({ price: 1 }), Object.freeze({ price: 2 })]), lastPrice: 2 })
const frozenPrices = kpiSeriesPrices(frozenSnapshot)
same(frozenPrices, [1, 2], 'shared frozen snapshot prices preserve sample order')
check(kpiSeriesPrices(frozenSnapshot) === frozenPrices, 'frozen shared snapshot derives prices once across widgets')
check(Object.isFrozen(frozenPrices), 'shared prices stay read-only across widgets')
same(kpiSeriesPrices(Object.freeze({ samples: Object.freeze([Object.freeze({ price: 3 })]), lastPrice: 3 })), [3], 'distinct frozen snapshot derives its own prices')
const mutableSnapshot = { samples: [{ price: 4 }], lastPrice: 4 }
const mutableFirstPrices = kpiSeriesPrices(mutableSnapshot)
mutableSnapshot.samples.push({ price: 5 })
const mutableSecondPrices = kpiSeriesPrices(mutableSnapshot)
check(mutableFirstPrices !== mutableSecondPrices && mutableSecondPrices.length === 2, 'mutable snapshots are never cached')
check(KPI_STATUS_MESSAGES.loading.length > 0 && KPI_STATUS_MESSAGES.insufficient.includes('Insufficient data') && KPI_STATUS_MESSAGES.error.length > 0, 'loading, insufficient and error states have explicit messages')
const delivered: KpiSeriesState[] = []
const listener = createKpiSeriesListener((state) => delivered.push(state))
listener.error(new Error('upstream down'), undefined)
check(delivered[0]?.status === 'error' && !listener.syncAllowed, 'source error sets error state and blocks the initial sync')
listener.error(new Error('still down'), undefined)
check(delivered.length === 1, 'repeated error before a trade keeps a single error state')
const recovered = { samples: [{ price: 67000 }, { price: 67100 }], lastPrice: 67100 }
listener.trade(recovered)
same(delivered[1], { status: 'live', snapshot: recovered }, 'reconnected trade clears the error and returns to live')
check(listener.syncAllowed, 'sync is allowed again after a reconnected trade')
listener.error(new Error('down again'), recovered); eq(delivered[2]?.status, 'error', 'subsequent errors stay reportable after recovery')
listener.stop(); listener.trade(recovered); listener.error(new Error('ignored'))
eq(delivered.length, 3, 'stopped listener ignores later trades and errors')

const metadata = MODULE_METADATA.find((record) => record.id === KPI_CARD_ID)
check(metadata?.type === 'tool' && metadata.displayName === KPI_CARD_NAME && metadata.version === '0.1.0' && metadata.author === '0xViz', 'KPI Card metadata stays registered')
same(metadata?.capabilities, KPI_CARD_SUPPORTED_DATA, 'Tool supportedData matches registry metadata capabilities')
check(moduleRegistry.checkCompatibility(KPI_CARD_ID, 'binance-usdm').compatible, 'KPI Card is compatible with Binance USD-M Trades BTCUSDT')

const toolSource = readFileSync(new URL('./KpiCardTool.tsx', import.meta.url), 'utf8')
check(!/(?:from|import\()\s*['"]ccxt/i.test(toolSource), 'KPI Card Tool has no static CCXT import')
check(!/new WebSocket|EventSource|fetch\(/.test(toolSource), 'KPI Card Tool opens no direct exchange connection')
check(!/\b(?:setInterval|setTimeout|requestAnimationFrame|ResizeObserver|MutationObserver|IntersectionObserver)\b/.test(toolSource), 'KPI Card Tool adds no per-widget timers or observers')
check(toolSource.includes('connectorEngines.trades') && !toolSource.includes('createTradesEngine(') && toolSource.includes('subscribeTrades') && toolSource.includes('getTradesSeries'), 'KPI Card Tool consumes the shared multi-connector bounded Trades series without creating an engine')
check(toolSource.includes("from '../../ui/visualizations/KpiCard.tsx'") && toolSource.includes('sparklineVariant'), 'KPI Card Tool renders the pure KpiCard Sparkline variants')
check(toolSource.includes("from '@/ui/primitives/select'") && toolSource.includes('<SelectTrigger') && toolSource.includes('size="sm"') && !/<select\b/.test(toolSource), 'KPI Card Header uses the F0 Select trigger instead of native selects')
check(toolSource.includes('<Select value={value}') && !toolSource.includes('value || undefined'), 'KPI Card Select stays controlled with value={value} so empty and rehydrated-empty selections never go stale')
check(toolSource.includes('KPI_CLEAR_VALUE') && toolSource.includes('parseKpiSelectValue(next)') && toolSource.includes('Clear {label}') && (toolSource.match(/clearable \/>/g) ?? []).length === 4, 'KPI Card selection menus expose a reset entry backed by a non-empty sentinel mapped to the cleared empty selection')
check(toolSource.includes('position="popper"') && toolSource.includes('[&>[data-position=popper]]:h-auto!') && toolSource.includes('max-h-[min(14rem,var(--radix-select-content-available-height))]'), 'KPI Card popover viewport is not pinned to the 24px trigger height so options and disabled reasons stay visible and scrollable')
check(toolSource.includes('<KpiCard variant="plain"') && !toolSource.includes('text-[0.6rem]'), 'KPI Card renders a flat plain body and readable 12px status footer inside Container')
const controlsRow = toolSource.match(/data-kpi-card-controls=""[^>]*className="([^"]*)"/)?.[1] ?? ''
const menuTriggerClass = toolSource.match(/MENU_TRIGGER_CLASS = '([^']*)'/)?.[1] ?? ''
const kpiDragArea = toolSource.match(/data-widget-drag-area=""[^>]*className="([^"]*)"/)?.[1] ?? ''
const triggerWidths = [...toolSource.matchAll(/className="w-\[([0-9.]+)rem\]"/g)].map((match) => Number(match[1]))
check(toolSource.includes('defaultSize: { w: 6, h: 4 }'), 'KPI Card default size restores its 0xDeck 6×4 counterpart')
check(controlsRow.includes('flex-nowrap') && controlsRow.includes('overflow-x-auto') && !controlsRow.includes('flex-wrap') && !toolSource.includes('scrollbar') && triggerWidths.length === 5 && triggerWidths.every((width) => width > 0 && width <= 6.5) && menuTriggerClass.includes('shrink-0') && toolSource.includes('<SelectValue'), 'KPI Card header controls stay on one fixed-width scrollable row without wrapping or collapsing to icons')
check(!controlsRow.includes('flex-1') && controlsRow.includes('min-w-0') && controlsRow.includes('shrink'), 'KPI Card control row shrinks instead of consuming the reserved header drag area')
check(kpiDragArea.includes('min-w-6') && kpiDragArea.includes('flex-1') && kpiDragArea.includes('self-stretch') && kpiDragArea.includes('cursor-grab') && kpiDragArea.includes('active:cursor-grabbing') && /data-widget-drag-area="" aria-hidden="true"/.test(toolSource) && !/data-widget-drag-area=""[^>]*(?:role=|tabindex=|title=|aria-label=)/.test(toolSource), 'KPI Card reserves a non-interactive flexible grab area after its controls without misleading accessibility semantics')
check(toolSource.indexOf('data-kpi-card-controls=""') < toolSource.indexOf('data-widget-drag-area=""') && /<\/div>\s*<span data-widget-drag-area=""[\s\S]*?<\/>/.test(toolSource.slice(toolSource.indexOf('export function KpiCardHeader'), toolSource.indexOf('/** Tool Body:'))), 'KPI Card Header returns controls first followed by the drag area before the Container close button')
check(!toolSource.includes('Math.random') && !toolSource.includes('demo'), 'KPI Card Tool ships no synthetic product data')
const modelSource = readFileSync(new URL('./kpiCardModel.ts', import.meta.url), 'utf8')
check(!/\b(?:connectors|engine)\//.test(modelSource) && !toolSource.includes("from 'ccxt"), 'KPI Card model stays pure and free of CCXT')
const containerSource = readFileSync(new URL('../../container/Container.tsx', import.meta.url), 'utf8')
check(containerSource.includes('KpiCardTool') && containerSource.includes('HOSTED_TOOLS'), 'Container hosts KPI Card through its Tool header and body')
const canvasSource = readFileSync(new URL('../../canvas/Canvas.tsx', import.meta.url), 'utf8')
check(canvasSource.includes('HOSTED_TOOLS') && canvasSource.includes('data-widget-tool') && canvasSource.includes('createContainer(toolTitle)'), 'Canvas manual Tool choice creates a titled Container')
const modulesSource = readFileSync(new URL('../../app/modules.ts', import.meta.url), 'utf8')
check(modulesSource.includes("id: 'kpi-card'") && !modulesSource.includes('KpiCardTool'), 'static registry metadata loads no KPI Card implementation')

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { hydrateKpiWidgetState, kpiWidgetRuntimePatch, ensureKpiWidgetState, retainKpiWidgetInstance, releaseKpiWidgetInstance, updateKpiWidgetState, KPI_CLEAR_VALUE, parseKpiSelectValue } = await server.ssrLoadModule('/tools/kpi-card/KpiCardTool.tsx')
  eq(parseKpiSelectValue(KPI_CLEAR_VALUE), '', 'reset entry sentinel maps to the cleared empty selection')
  check(KPI_CLEAR_VALUE !== '' && parseKpiSelectValue(LAST_PRICE_VALUE) === LAST_PRICE_VALUE, 'reset entry sentinel is non-empty and real option values pass through unchanged')
  check([...kpiConnectorOptions(moduleRegistry), ...kpiInstrumentOptions(moduleRegistry, 'binance-usdm'), ...kpiDataTypeOptions(moduleRegistry, 'binance-usdm', 'BTCUSDT'), ...kpiValueOptions(kpiMenuAvailability(typed)), ...SPARKLINE_VARIANT_OPTIONS].every((option) => option.value !== KPI_CLEAR_VALUE), 'reset entry sentinel never collides with a real option value')
  const { applyWidgetRuntimePatch } = await server.ssrLoadModule('/container/widgetRuntime.ts')
  const { Container } = await server.ssrLoadModule('/container/Container.tsx')
  const { BTC_PRICE_CARD_PRESET } = await server.ssrLoadModule('/workspace/presets/model.ts')
  const presetWidget = BTC_PRICE_CARD_PRESET.widget, emptyState = { selection: EMPTY_KPI_CARD_SELECTION, variant: DEFAULT_SPARKLINE_VARIANT }
  const presetState = hydrateKpiWidgetState(presetWidget)
  same(presetState, { selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'trades', value: LAST_PRICE_VALUE }, variant: 'line' }, 'BTC Price Card preset restores KPI selection, Last Price value and Line Sparkline variant')
  same(kpiSelectionRequest(presetState.selection), { connectorId: 'binance-usdm', dataType: 'trades', instrument: 'BTCUSDT' }, 'restored KPI preset auto-loads its shared Trades series request')
  same(hydrateKpiWidgetState(undefined), emptyState, 'manual KPI Card without a WidgetConfig stays empty with the default Line variant')
  same(hydrateKpiWidgetState({ ...presetWidget, toolId: 'trades-table' }), emptyState, 'mismatched Tool WidgetConfig falls back to empty KPI state')
  same(hydrateKpiWidgetState({ ...presetWidget, connectorId: 'marketlens' }), emptyState, 'incompatible preset Connector falls back to empty KPI state')
  same(hydrateKpiWidgetState({ ...presetWidget, instrument: 'ETHUSDT' }), { selection: { connectorId: 'binance-usdm', instrument: '', dataType: '', value: '' }, variant: 'line' }, 'unsupported preset Instrument stops hydration at the Connector')
  same(hydrateKpiWidgetState({ ...presetWidget, dataType: 'candles' }), { selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: '', value: '' }, variant: 'line' }, 'unsupported preset Data type stops before Value')
  same(hydrateKpiWidgetState({ ...presetWidget, settings: { value: 'bogus', sparklineVariant: 'pie' } }), { selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'trades', value: '' }, variant: 'line' }, 'invalid preset Value and variant fall back safely')
  same(hydrateKpiWidgetState({ ...presetWidget, settings: { value: LAST_PRICE_VALUE, sparklineVariant: 'area' } }).variant, 'area', 'valid persisted Sparkline variant restores through parseSparklineVariant')
  const changed = { selection: { connectorId: 'hyperliquid', instrument: 'BTCUSDT', dataType: 'trades', value: LAST_PRICE_VALUE }, variant: 'bar' }
  const patch = kpiWidgetRuntimePatch(changed)
  same(patch, { connectorId: 'hyperliquid', instrument: 'BTCUSDT', dataType: 'trades', settings: { value: LAST_PRICE_VALUE, sparklineVariant: 'bar' } }, 'KPI user changes serialize to a selection and settings patch')
  const seeded = { ...presetWidget, settings: { ...presetWidget.settings, keep: true } }
  const persisted = applyWidgetRuntimePatch(seeded, patch)
  check(persisted && persisted.connectorId === 'hyperliquid' && persisted.instrument === 'BTCUSDT' && persisted.dataType === 'trades' && persisted.settings.value === LAST_PRICE_VALUE && persisted.settings.sparklineVariant === 'bar' && persisted.settings.keep === true && persisted.requiredModules.length === 2, 'runtime patch persists KPI changes and preserves unrelated settings and modules')
  same(hydrateKpiWidgetState(persisted), changed, 'reload hydration restores persisted KPI changes')
  same(kpiWidgetRuntimePatch({ selection: { connectorId: 'binance-usdm', instrument: '', dataType: '', value: '' }, variant: 'line' }), { connectorId: 'binance-usdm', instrument: null, dataType: null, settings: { value: '', sparklineVariant: 'line' } }, 'partial KPI selection emits explicit null deletions so canonical WidgetConfig storage stays valid')
  const remountId = 'ds3-kpi-remount', remountPreset = { ...presetWidget, containerId: remountId }, remountWidget = { ...remountPreset, connectorId: 'hyperliquid', settings: { value: LAST_PRICE_VALUE, sparklineVariant: 'bar' } }
  const currentRemount = () => updateKpiWidgetState(remountId, (current) => current)
  ensureKpiWidgetState(remountId, remountPreset)
  updateKpiWidgetState(remountId, (current) => ({ ...current, selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'trades', value: '' }, variant: 'area' }))
  ensureKpiWidgetState(remountId, remountWidget)
  same(currentRemount(), hydrateKpiWidgetState(remountWidget), 'same-ID imported KPI WidgetConfig seed rehydrates over stale state')
  releaseKpiWidgetInstance(remountId)
  ensureKpiWidgetState(remountId, remountPreset)
  same(currentRemount(), presetState, 'same-ID KPI teardown and remount hydrates the fresh preset seed')
  retainKpiWidgetInstance(remountId); retainKpiWidgetInstance(remountId)
  updateKpiWidgetState(remountId, (current) => ({ ...current, variant: 'bar' }))
  releaseKpiWidgetInstance(remountId)
  same(currentRemount().variant, 'bar', 'one KPI consumer unmount keeps shared Header/Body state')
  releaseKpiWidgetInstance(remountId)
  ensureKpiWidgetState(remountId, remountPreset)
  same(currentRemount(), presetState, 'StrictMode-style final KPI teardown and remount rehydrates the seed')
  const clearConnector = { selection: applyKpiSelection(presetState.selection, 'connectorId', ''), variant: 'area' }
  const clearConnectorWidget = applyWidgetRuntimePatch(seeded, kpiWidgetRuntimePatch(clearConnector))
  check(clearConnectorWidget && !('connectorId' in clearConnectorWidget) && !('instrument' in clearConnectorWidget) && !('dataType' in clearConnectorWidget) && clearConnectorWidget.settings.value === '' && clearConnectorWidget.settings.sparklineVariant === 'area' && clearConnectorWidget.settings.keep === true && clearConnectorWidget.requiredModules.length === 2, 'clearing KPI Connector deletes stale optional fields and keeps unrelated settings and modules')
  same(hydrateKpiWidgetState(clearConnectorWidget), clearConnector, 'cleared KPI Connector reloads exactly')
  const clearInstrument = { selection: applyKpiSelection(presetState.selection, 'instrument', ''), variant: 'line' }
  const clearInstrumentWidget = applyWidgetRuntimePatch(seeded, kpiWidgetRuntimePatch(clearInstrument))
  check(clearInstrumentWidget && clearInstrumentWidget.connectorId === 'binance-usdm' && !('instrument' in clearInstrumentWidget) && !('dataType' in clearInstrumentWidget) && clearInstrumentWidget.settings.value === '', 'clearing KPI Instrument deletes stale dependents while keeping Connector')
  same(hydrateKpiWidgetState(clearInstrumentWidget), clearInstrument, 'cleared KPI Instrument reloads exactly')
  const clearDataType = { selection: applyKpiSelection(presetState.selection, 'dataType', ''), variant: 'line' }
  const clearDataTypeWidget = applyWidgetRuntimePatch(seeded, kpiWidgetRuntimePatch(clearDataType))
  check(clearDataTypeWidget && clearDataTypeWidget.connectorId === 'binance-usdm' && clearDataTypeWidget.instrument === 'BTCUSDT' && !('dataType' in clearDataTypeWidget) && clearDataTypeWidget.settings.value === '', 'clearing KPI Data type deletes stale dependents while keeping parent selections')
  same(hydrateKpiWidgetState(clearDataTypeWidget), clearDataType, 'cleared KPI Data type reloads exactly')
  same(applyKpiSelection(presetState.selection, 'connectorId', parseKpiSelectValue(KPI_CLEAR_VALUE)), { connectorId: '', instrument: '', dataType: '', value: '' }, 'clearing Connector through the reset entry empties Connector and its dependents')
  same(applyKpiSelection(presetState.selection, 'instrument', parseKpiSelectValue(KPI_CLEAR_VALUE)), { connectorId: 'binance-usdm', instrument: '', dataType: '', value: '' }, 'clearing Instrument through the reset entry keeps Connector and empties dependents')
  same(applyKpiSelection(presetState.selection, 'dataType', parseKpiSelectValue(KPI_CLEAR_VALUE)), { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: '', value: '' }, 'clearing Data type through the reset entry keeps parent selections and empties Value')
  const clearValue = { selection: applyKpiSelection(presetState.selection, 'value', parseKpiSelectValue(KPI_CLEAR_VALUE)), variant: 'line' }
  check(kpiSelectionRequest(clearValue.selection) === undefined, 'clearing Value through the reset entry stops the shared Trades request')
  const clearValueWidget = applyWidgetRuntimePatch(seeded, kpiWidgetRuntimePatch(clearValue))
  check(clearValueWidget && clearValueWidget.connectorId === 'binance-usdm' && clearValueWidget.instrument === 'BTCUSDT' && clearValueWidget.dataType === 'trades' && clearValueWidget.settings.value === '' && clearValueWidget.settings.keep === true, 'clearing KPI Value persists an empty value and keeps parent selections and unrelated settings')
  same(hydrateKpiWidgetState(clearValueWidget), clearValue, 'cleared KPI Value reloads exactly')
  check(kpiWidgetRuntimePatch({ selection: applyKpiSelection(presetState.selection, 'connectorId', parseKpiSelectValue(KPI_CLEAR_VALUE)), variant: 'line' }).connectorId === null && kpiWidgetRuntimePatch({ selection: applyKpiSelection(presetState.selection, 'instrument', parseKpiSelectValue(KPI_CLEAR_VALUE)), variant: 'line' }).instrument === null && kpiWidgetRuntimePatch({ selection: applyKpiSelection(presetState.selection, 'dataType', parseKpiSelectValue(KPI_CLEAR_VALUE)), variant: 'line' }).dataType === null, 'reset entry clearing keeps the #149 explicit null deletion patch semantics')
  ensureKpiWidgetState(remountId, clearConnectorWidget); releaseKpiWidgetInstance(remountId); ensureKpiWidgetState(remountId, clearConnectorWidget)
  same(currentRemount(), clearConnector, 'cleared KPI state stays cleared after same-ID reload remount')
  const html = renderToStaticMarkup(createElement(Container, { id: 'ds3-kpi-preset', title: BTC_PRICE_CARD_PRESET.container.title, widget: { ...presetWidget, containerId: 'ds3-kpi-preset' }, onClose: () => {} }))
  const selectedLabel = (markup: string, menu: string): string | undefined => markup.match(new RegExp(`data-kpi-menu="${menu}"[^>]*><span[^>]*>([^<]*)</span>`))?.[1]
  const kpiHeaderHtml = html.match(/<header[\s\S]*?<\/header>/)?.[0] ?? ''
  check(kpiHeaderHtml.includes('container-drag-handle') && kpiHeaderHtml.indexOf('data-kpi-card-controls=""') < kpiHeaderHtml.indexOf('data-widget-drag-area=""') && kpiHeaderHtml.indexOf('data-widget-drag-area=""') < kpiHeaderHtml.indexOf('container-close') && kpiHeaderHtml.includes(`aria-label="Close ${BTC_PRICE_CARD_PRESET.container.title}"`), 'hosted KPI Header keeps controls, reserved drag area and accessible close button in Container drag-handle order')
  check(/data-widget-drag-area="" aria-hidden="true"/.test(kpiHeaderHtml) && !/data-widget-drag-area=""[^>]*(?:role=|tabindex=|title=|aria-label=)/.test(kpiHeaderHtml), 'hosted KPI drag area stays non-interactive with no misleading label or role')
  const expectedLabels: readonly [string, string][] = [['connector', 'Binance USD-M'], ['instrument', 'BTCUSDT USD-M perpetual'], ['data-type', 'Trades'], ['value', LAST_PRICE_LABEL], ['variant', 'Line']]
  check(html.includes('data-kpi-instrument="BTCUSDT"') && html.includes('data-kpi-variant="line"') && expectedLabels.every(([menu, label]) => selectedLabel(html, menu) === label), 'hosted KPI Header F0 Select controls and Body restore the BTC Price Card preset selections')
  const blankHtml = renderToStaticMarkup(createElement(Container, { id: 'ds3-kpi-blank', title: 'KPI Card', onClose: () => {} }))
  check(blankHtml.includes('data-kpi-instrument=""') && blankHtml.includes('data-kpi-variant="line"') && selectedLabel(blankHtml, 'connector') === 'Connector' && selectedLabel(blankHtml, 'instrument') === 'Instrument' && !blankHtml.includes('BTCUSDT'), 'manual KPI Card Container stays empty without a WidgetConfig')
  const clearedHtml = renderToStaticMarkup(createElement(Container, { id: 'ds3-kpi-cleared', title: BTC_PRICE_CARD_PRESET.container.title, widget: { ...clearConnectorWidget, containerId: 'ds3-kpi-cleared' }, onClose: () => {} }))
  check(clearedHtml.includes('data-kpi-instrument=""') && selectedLabel(clearedHtml, 'connector') === 'Connector' && selectedLabel(clearedHtml, 'instrument') === 'Instrument' && selectedLabel(clearedHtml, 'data-type') === 'Data type' && selectedLabel(clearedHtml, 'value') === 'Value' && selectedLabel(clearedHtml, 'variant') === 'Area' && !clearedHtml.includes('BTCUSDT'), 'cleared KPI selection renders empty placeholders instead of a stale selected item')
  check(toolSource.includes('useWidgetRuntime') && toolSource.includes('instanceSeeds.get(instanceId)') && toolSource.includes('ensureKpiWidgetState(instanceId, widget)') && toolSource.includes('retainKpiWidgetInstance(instanceId)') && toolSource.includes('releaseKpiWidgetInstance(instanceId)') && toolSource.includes('persistWidget(kpiWidgetRuntimePatch(updateKpiWidgetState(instanceId, change)))'), 'KPI Card keys hydration to logical instance lifetime and persists user updates without hydration loops')
} finally {
  await server.close()
}
console.log(`PASS: kpi card checks (${checks} assertions)`)
