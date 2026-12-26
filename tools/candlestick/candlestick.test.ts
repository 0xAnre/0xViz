/** Deterministic candlestick checks (menu flow, shared series requests, colours, candle mapping, metadata, lazy imports). */
// @ts-ignore project test harness lacks @types/node declarations
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { TIMEFRAMES, candleSeriesKey, type Candle, type ConnectorMetadata } from '../../contracts/index.ts'
import { MODULE_METADATA, moduleRegistry } from '../../app/modules.ts'
import { createModuleRegistry } from '../../app/registry.ts'
import { analysisMenuOptions } from '../chart/chartHost.ts'
import { CHART_ANALYSIS_MODULES } from '../chart/analysisModules.ts'
import { CHART_LAYER_MODULES, createChartLayerAttachment, createChartLayerRuntime } from '../chart/layerRuntime.ts'
import { BTC_CANDLESTICK_CHART_PRESET, BTC_VWAP_WORKSPACE_PRESET } from '../../workspace/presets/model.ts'
import { applyWidgetRuntimePatch } from '../../container/widgetRuntime.ts'
import {
  CANDLESTICK_CHART_ID, CANDLESTICK_CHART_SUPPORTED_DATA, DEFAULT_CHART_SELECTION, EMPTY_SELECTION, alphaColor, applySelection, chartColors, chartConnectorOptions,
  chartInstrumentOptions, chartLayerSources, chartPaneChrome, chartSelectionFromConfig, chartSelectionPatch, chartWidgetSignature, compatibleConnectors, createChartInstanceStore,
  createIndicatorLayer, cssColorToRgb, defaultChartSelection, instrumentLabel, instrumentsFor, menuAvailability, persistableSelectionPatch, restorableChartLayerSources, restoreChartLayers,
  selectionRequest, serializeChartLayers, toChartCandles,
} from './chartModel.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const eq = (actual: unknown, expected: unknown, message: string) =>
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string) => eq(JSON.stringify(actual), JSON.stringify(expected), message)
same(menuAvailability(EMPTY_SELECTION), { exchange: true, symbol: false, timeframe: false, indicators: false, tools: false }, 'blank chart enables Exchange only')
const exchanged = applySelection(EMPTY_SELECTION, 'connectorId', 'binance-usdm')
same(menuAvailability(exchanged), { exchange: true, symbol: true, timeframe: false, indicators: false, tools: false }, 'Exchange enables Symbol')
const instrumented = applySelection(exchanged, 'instrument', 'BTCUSDT')
same(menuAvailability(instrumented), { exchange: true, symbol: true, timeframe: true, indicators: false, tools: false }, 'Symbol enables Timeframe')
eq(selectionRequest(instrumented), undefined, 'missing Timeframe has no request')
const complete = { connectorId: 'binance-usdm', instrument: 'BTCUSDT', timeframe: '15m' as const }
same(selectionRequest(complete), { connectorId: 'binance-usdm', dataType: 'candles', instrument: 'BTCUSDT', timeframe: '15m' }, 'complete selection builds a candle request')
same(selectionRequest({ ...complete, connectorId: 'hyperliquid' }), { connectorId: 'hyperliquid', dataType: 'candles', instrument: 'BTCUSDT', timeframe: '15m' }, 'Hyperliquid selection builds a candle request for the shared multi-connector engine')
same(applySelection(complete, 'instrument', 'BTCUSDT'), { connectorId: 'binance-usdm', instrument: 'BTCUSDT', timeframe: '' }, 'changing Symbol resets Timeframe')
same(applySelection(complete, 'connectorId', 'binance-usdm'), { connectorId: 'binance-usdm', instrument: '', timeframe: '' }, 'changing Exchange resets Symbol and Timeframe')
// 0xDeck BTC Perp defaults, persisted selection hydration and preset overrides.
same(DEFAULT_CHART_SELECTION, { connectorId: 'binance-usdm', instrument: 'BTCUSDT', timeframe: '1m' }, 'BTC Perp default selection is Binance USD-M BTCUSDT 1m')
same(defaultChartSelection(moduleRegistry), DEFAULT_CHART_SELECTION, 'registry-validated default selection enables automatic candle loading')
same(selectionRequest(defaultChartSelection(moduleRegistry)), { connectorId: 'binance-usdm', dataType: 'candles', instrument: 'BTCUSDT', timeframe: '1m' }, 'default selection builds a candle request without manual selection')
same(defaultChartSelection(createModuleRegistry(MODULE_METADATA.filter((record) => record.id !== 'binance-usdm'))), EMPTY_SELECTION, 'missing default connector falls back safely to empty selection')
same(chartSelectionFromConfig(undefined, moduleRegistry), DEFAULT_CHART_SELECTION, 'manual chart without a seed uses the default selection')
same(chartSelectionFromConfig(BTC_CANDLESTICK_CHART_PRESET.widget, moduleRegistry), { connectorId: 'binance-usdm', instrument: 'BTCUSDT', timeframe: '1h' }, 'BTC Candlestick Chart preset overrides the timeframe')
same(BTC_VWAP_WORKSPACE_PRESET.widgets.map((widget) => chartSelectionFromConfig(widget, moduleRegistry).timeframe), ['15m', '1h', '1h', '4h', '1d'], 'BTC VWAP Workspace restores each chart timeframe')
same(chartSelectionFromConfig({ connectorId: 'hyperliquid', instrument: 'BTCUSDT', settings: { timeframe: '15m' } }, moduleRegistry), { connectorId: 'hyperliquid', instrument: 'BTCUSDT', timeframe: '15m' }, 'valid persisted non-default selection is restored')
same(chartSelectionFromConfig({ connectorId: 'lighter', instrument: 'BTCUSDT', settings: { timeframe: '1m' } }, moduleRegistry), DEFAULT_CHART_SELECTION, 'incompatible persisted connector falls back to default selection')
same(chartSelectionFromConfig({ connectorId: 'binance-usdm', instrument: 'BTCUSDT', settings: { timeframe: 'bogus' } }, moduleRegistry), DEFAULT_CHART_SELECTION, 'invalid persisted timeframe falls back to default selection')
same(chartSelectionFromConfig({ connectorId: 'binance-usdm', instrument: '', settings: { timeframe: '1m' } }, moduleRegistry), DEFAULT_CHART_SELECTION, 'incomplete persisted selection falls back to default selection')
same(chartSelectionPatch(complete), { connectorId: 'binance-usdm', dataType: 'candles', instrument: 'BTCUSDT', settings: { timeframe: '15m' } }, 'selection patch persists connector, instrument and timeframe')
same(chartSelectionPatch(EMPTY_SELECTION), { dataType: 'candles', settings: { timeframe: '' } }, 'selection patch omits empty connector and instrument while keeping parseable timeframe')

const connectors = compatibleConnectors(moduleRegistry)
same(connectors.map((record) => record.id), ['binance-usdm', 'hyperliquid'], 'metadata compatibility lists Connectors supplying BTCUSDT Candles')
same(instrumentsFor(connectors[0]), ['BTCUSDT'], 'Binance USD-M metadata declares BTCUSDT candles')
same(instrumentsFor(connectors[1]), ['BTCUSDT'], 'Hyperliquid metadata declares BTCUSDT candles')
check(!connectors.some((record) => record.id === 'lighter'), 'Lighter stays excluded because it declares no Candles capability')
const connectorOptions = chartConnectorOptions(moduleRegistry)
same(connectorOptions.map((option) => [option.value, option.label, option.disabled]), [
  ['binance-usdm', 'Binance USD-M', false], ['hyperliquid', 'Hyperliquid', false], ['lighter', 'Lighter', true],
  ['marketlens', 'MarketLens Hyperliquid L4', true], ['mdv', 'Market Data Vault', true], ['polymarket', 'Polymarket', true],
], 'chart Connector menu lists registered Connectors and disables unsupported ones')
check(connectorOptions.filter((option) => option.disabled).every((option) => Boolean(option.reason)), 'unsupported chart Connectors carry registry reasons')
check(connectorOptions.find((option) => option.value === 'lighter')?.reason?.includes('supports no data type') ?? false, 'Lighter disabled reason explains the missing Candles capability')
same(chartInstrumentOptions(moduleRegistry, 'binance-usdm'), [{ value: 'BTCUSDT', label: 'BTCUSDT USD-M perpetual', disabled: false }], 'Binance USD-M Symbol option keeps USD-M perpetual label')
same(chartInstrumentOptions(moduleRegistry, 'hyperliquid'), [{ value: 'BTCUSDT', label: 'BTCUSDT USDC perpetual', disabled: false }], 'Hyperliquid Symbol option labels the USDC perpetual')
const lighterInstrument = chartInstrumentOptions(moduleRegistry, 'lighter')[0]
check(lighterInstrument?.disabled === true && lighterInstrument.reason === 'Connector "Lighter" does not supply Candles for BTCUSDT.', 'Lighter Symbol stays disabled with an explicit missing-Candles reason')
same(chartInstrumentOptions(moduleRegistry, 'missing'), [], 'unknown Connector has no Symbol options')
const ethCandles: ConnectorMetadata = { id: 'eth-candles', displayName: 'ETH Candles', type: 'connector', version: '1.0.0', author: 'test', capabilities: [{ dataType: 'candles', instruments: ['ETHUSDT'] }] }
const customChartRegistry = createModuleRegistry([...MODULE_METADATA, ethCandles])
const ethInstrument = chartInstrumentOptions(customChartRegistry, 'eth-candles')[0]
check(ethInstrument?.disabled === true && (ethInstrument.reason?.includes('Candlestick Chart does not support ETHUSDT') ?? false), 'unsupported Symbol stays disabled with a reason')
eq(instrumentLabel('BTCUSDT'), 'BTCUSDT USD-M perpetual', 'symbol label defaults to USD-M perpetual')
eq(instrumentLabel('BTCUSDT', 'hyperliquid'), 'BTCUSDT USDC perpetual', 'Hyperliquid symbol label names the USDC perpetual')
eq(instrumentLabel('BTCUSDT', 'lighter'), 'BTCUSDT USDC perpetual', 'Lighter symbol label names the USDC perpetual')
eq(CANDLESTICK_CHART_SUPPORTED_DATA.length, 1, 'Candlestick Chart declares its supported data constant')

eq(TIMEFRAMES.length, 9, 'nine approved timeframes')
const keys = new Set(TIMEFRAMES.map((timeframe) => {
  const request = selectionRequest({ ...complete, timeframe })
  check(request?.timeframe === timeframe, `request built for ${timeframe}`)
  return candleSeriesKey(request!)
}))
eq(keys.size, 9, 'each timeframe has a distinct shared-series key')
eq(candleSeriesKey(selectionRequest(complete)!), candleSeriesKey(selectionRequest({ ...complete })!), 'matching selections share one series key')

const candle: Candle = { openTime: 1798158540000, closeTime: 1798158599999, venue: 'binance-usdm', symbol: 'BTCUSDT', timeframe: '1m', open: 10, high: 11, low: 9, close: 10.5, volume: 2 }
const nextCandle: Candle = { ...candle, openTime: 1798158600000, closeTime: 1798158659999, open: 10.5, high: 12, low: 10, close: 11.5, volume: 3 }
same(toChartCandles([candle, nextCandle]), [{ time: 1798158540, open: 10, high: 11, low: 9, close: 10.5 }, { time: 1798158600, open: 10.5, high: 12, low: 10, close: 11.5 }], 'candles map to UTC seconds preserving OHLC order')
same(toChartCandles([]), [], 'empty history maps to empty chart data')

eq(cssColorToRgb('#fdf6e3'), 'rgb(253, 246, 227)', 'cream hex resolves to rgb')
eq(cssColorToRgb('oklch(1 0 0)'), 'rgb(255, 255, 255)', 'white oklch resolves to rgb')
eq(alphaColor('rgb(10, 20, 30)', 0.5), 'rgba(10, 20, 30, 0.5)', 'alpha folds into rgb')
const dark = chartColors({ background: 'transparent', foreground: 'oklch(0.985 0 0)', mutedForeground: 'oklch(0.708 0 0)', up: 'oklch(0.87 0 0)', down: 'oklch(0.704 0.191 22.216)' })
eq(dark.background, 'transparent', 'dark chart background is transparent')
check(dark.labelText.startsWith('rgba(') && dark.labelText.endsWith(', 0.5)'), 'axis label ink is muted foreground at 50%')
check(dark.crosshair.startsWith('rgba(') && dark.crosshair.endsWith(', 0.5)'), 'crosshair ink is foreground at 50%')
check(dark.up.startsWith('rgb(') && dark.down.startsWith('rgb(') && dark.up !== dark.down, 'up/down candle tokens resolve distinctly')
const cream = chartColors({ background: '#fdf6e3', foreground: 'oklch(0.27 0.022 55)', mutedForeground: 'oklch(0.47 0.028 60)', up: 'oklch(0.5 0.11 152)', down: 'oklch(0.48 0.185 27.5)' })
eq(cream.background, 'rgb(253, 246, 227)', 'cream chart background is cream')
// 0xDeck chartPaneChrome: separators rest on the chart background and brighten to 24 % foreground ink on hover.
const darkPane = chartPaneChrome(dark), creamPane = chartPaneChrome(cream)
eq(darkPane.separatorColor, dark.background, 'dark pane separator rests on the chart background')
check(darkPane.separatorHoverColor === alphaColor(dark.text, 0.24) && darkPane.separatorHoverColor.endsWith(', 0.24)'), 'dark pane separator hover uses 24% foreground ink')
eq(creamPane.separatorColor, cream.background, 'cream pane separator rests on the cream chart background')
check(creamPane.separatorHoverColor === alphaColor(cream.text, 0.24) && creamPane.separatorHoverColor !== cream.paneSeparatorHover && dark.paneSeparatorHover.endsWith(', 0.2)'), 'pane chrome replaces the legacy 20% hover while the analysis layer palette stays compatible')

const metadata = MODULE_METADATA.find((record) => record.id === CANDLESTICK_CHART_ID)
check(metadata?.type === 'tool' && metadata.displayName === 'Candlestick Chart' && metadata.version === '0.1.0' && metadata.author === '0xViz', 'Candlestick Chart metadata registered')
same(metadata?.capabilities, [{ dataType: 'candles', instruments: ['BTCUSDT'] }], 'metadata declares candles BTCUSDT')
check(JSON.stringify(moduleRegistry.get('binance-usdm')?.capabilities).includes('"candles"'), 'Binance USD-M declares candles')
const indicators = CHART_ANALYSIS_MODULES.indicators
same(indicators.map((indicator) => indicator.identity.id), MODULE_METADATA.filter((record) => record.type === 'indicator').map((record) => record.id), 'registered indicator implementations mirror all metadata records')
const indicatorOptions = analysisMenuOptions('indicator', MODULE_METADATA, CHART_ANALYSIS_MODULES, true)
check(indicatorOptions.length === 7 && indicatorOptions.every((option) => !option.disabled && option.reason === undefined), 'Indicators menu enables all seven installed indicators once data is selected')
check(analysisMenuOptions('indicator', MODULE_METADATA, CHART_ANALYSIS_MODULES, false).every((option) => option.disabled && option.reason === 'Select Exchange, Symbol and Timeframe first.'), 'Indicators menu stays disabled with the selection reason until data selection is complete')
const toolOptions = analysisMenuOptions('drawing-tool', MODULE_METADATA, CHART_ANALYSIS_MODULES, true)
check(toolOptions.length === 4 && toolOptions.every((option) => !option.disabled && option.reason === undefined), 'Tools menu enables all four installed drawing tools once data is selected')
check(analysisMenuOptions('drawing-tool', MODULE_METADATA, CHART_ANALYSIS_MODULES, false).every((option) => option.disabled && option.reason === 'Select Exchange, Symbol and Timeframe first.'), 'Tools menu stays disabled with the selection reason until data selection is complete')
const ema = indicators.find((indicator) => indicator.identity.id === 'ema')!, rsi = indicators.find((indicator) => indicator.identity.id === 'rsi')!, distance = indicators.find((indicator) => indicator.identity.id === 'rolling-vwap-distance')!
const emaLayer = createIndicatorLayer([], ema)
same(emaLayer.attachment, { id: 'ema-1', moduleId: 'ema', placement: 'overlay', settings: { period: 13 }, visible: true }, 'adding EMA creates an overlay layer with parameter defaults'); same(emaLayer.descriptors, ema.outputs, 'indicator layer uses the module output descriptors')
const rsiLayer = createIndicatorLayer([emaLayer], rsi), secondRsi = createIndicatorLayer([emaLayer, rsiLayer], rsi)
same([rsiLayer.attachment.id, rsiLayer.attachment.paneOrder, secondRsi.attachment.id, secondRsi.attachment.paneOrder], ['rsi-1', 1, 'rsi-2', 2], 'pane indicators get unique ids and sequential pane order')
same(createIndicatorLayer([], distance).attachment.settings, {}, 'distance layer carries no own parameters; upstream defaults come from indicator metadata')
eq(createIndicatorLayer([rsiLayer, secondRsi], rsi).attachment.id, 'rsi-3', 'adding after a removal avoids reusing an existing layer id')
// Preset layer parsing, runtime layer defaults and persistence serialization.
const layerOptions = { registry: moduleRegistry, indicators: CHART_ANALYSIS_MODULES.indicators, layerModules: CHART_LAYER_MODULES, createLayerAttachment: createChartLayerAttachment }
const firstChartLayers = restoreChartLayers(BTC_VWAP_WORKSPACE_PRESET.widgets[0].settings.layers, layerOptions)
same(firstChartLayers.map((layer) => [layer.attachment.id, layer.attachment.moduleId, layer.attachment.placement, layer.attachment.settings, layer.attachment.visible]), [
  ['time-based-vwap-1', 'time-based-vwap', 'overlay', { anchor: 'D', bandMultiplier: 1 }, true],
  ['ema-1', 'ema', 'overlay', { period: 20 }, true],
], 'BTC VWAP preset layers hydrate through indicator attachment defaults')
same(BTC_VWAP_WORKSPACE_PRESET.widgets.map((widget) => restoreChartLayers(widget.settings.layers, layerOptions).length), [2, 2, 2, 2, 4], 'every BTC VWAP chart restores its preset layers')
const fifthChartLayers = restoreChartLayers(BTC_VWAP_WORKSPACE_PRESET.widgets[4].settings.layers, layerOptions)
same(fifthChartLayers.map((layer) => [layer.attachment.id, layer.attachment.moduleId, layer.attachment.placement, layer.attachment.paneOrder ?? null, layer.attachment.settings, layer.attachment.source ?? null]), [
  ['rolling-vwap-5', 'rolling-vwap', 'overlay', null, { period: 100 }, null],
  ['rolling-vwap-distance-5', 'rolling-vwap-distance', 'pane', 1, {}, null],
  ['aggregated-liquidations', 'aggregated-liquidations', 'pane', 2, { intervalMs: 86400000 }, { connectorId: 'binance-usdm', dataType: 'liquidations', instrument: 'BTCUSDT' }],
  ['liquidation-event-marks', 'liquidation-event-marks', 'overlay', null, { intervalMs: 86400000 }, { connectorId: 'binance-usdm', dataType: 'liquidations', instrument: 'BTCUSDT' }],
], 'BTC VWAP Chart 5 restores indicator layers, pane order, settings and sources')
const fifthChartRoundTrip = serializeChartLayers(fifthChartLayers)
same(serializeChartLayers(restoreChartLayers(fifthChartRoundTrip, layerOptions)), fifthChartRoundTrip, 'chart layer serialization round-trips through restore')
const invalidLayers = [
  null, 'bad', { moduleId: 'unknown' }, { moduleId: 'ema', placement: 'pane', settings: { period: 20 } },
  { moduleId: 'ema', placement: 'overlay', settings: { period: 'bad', extra: 1 } },
  { moduleId: 'aggregated-liquidations', placement: 'pane', settings: { intervalMs: 86400000, nested: { bad: true } }, source: { connectorId: 'missing', dataType: 'liquidations', instrument: 'BTCUSDT' } },
  { moduleId: 'liquidation-event-marks', placement: 'overlay', source: { connectorId: 'lighter', dataType: 'liquidations', instrument: 'BTCUSDT' } },
  { moduleId: 'ema', placement: 'overlay' }, { moduleId: 'ema', id: 'ema-1', placement: 'overlay', settings: { period: 5 } },
  { moduleId: 'aggregated-liquidations', placement: 'pane' },
]
const sanitizedLayers = restoreChartLayers(invalidLayers, layerOptions)
same(sanitizedLayers.map((layer) => layer.attachment.id), ['ema-1', 'aggregated-liquidations', 'liquidation-event-marks', 'ema-2', 'ema-3'], 'invalid layer entries are sanitized and IDs stay unique')
check(new Set(sanitizedLayers.map((layer) => layer.attachment.id)).size === sanitizedLayers.length, 'restored layers never duplicate IDs')
same(sanitizedLayers.map((layer) => layer.attachment.settings), [{ period: 13 }, { intervalMs: 86400000 }, {}, { period: 13 }, { period: 5 }], 'invalid settings fall back to defaults and nested values are dropped')
same(sanitizedLayers[2]?.attachment.source, { connectorId: 'lighter', dataType: 'liquidations', instrument: 'BTCUSDT' }, 'valid layer source survives while an unknown connector source is dropped')
check(sanitizedLayers[1]?.attachment.source === undefined, 'invalid source is omitted instead of crashing')
same(restoreChartLayers(undefined, layerOptions), [], 'absent layer config restores no layers')
same(restoreChartLayers('bad', layerOptions), [], 'malformed layer config restores no layers without throwing')
const mismatchedSources = restoreChartLayers([
  { moduleId: 'liquidation-levels', placement: 'overlay', source: { connectorId: 'marketlens', dataType: 'priceLevels', instrument: 'BTC' } },
  { moduleId: 'stop-loss-levels', placement: 'overlay', source: { connectorId: 'binance-usdm', dataType: 'liquidations', instrument: 'BTCUSDT' } },
  { moduleId: 'aggregated-liquidations', placement: 'pane', source: { connectorId: 'marketlens', dataType: 'priceLevels', instrument: 'BTC' } },
], layerOptions)
same(mismatchedSources.map((layer) => [layer.attachment.id, layer.attachment.source?.dataType ?? null]), [['liquidation-levels', 'priceLevels'], ['stop-loss-levels', null], ['aggregated-liquidations', null]], 'layer source dataType must match the target layer family')
// Logical-mount lifecycle, same-ID config reconciliation and StrictMode replay regressions.
const lifecycleStore = createChartInstanceStore(moduleRegistry), fifthChartWidget = BTC_VWAP_WORKSPACE_PRESET.widgets[4]
const mountState = lifecycleStore.acquire('preset-btc-vwap-5', fifthChartWidget), siblingState = lifecycleStore.acquire('preset-btc-vwap-5', fifthChartWidget)
check(siblingState === mountState && mountState.refs === 2 && mountState.selection.timeframe === '1d' && !mountState.hydrated, 'Header and Body share one fresh logical-mount state hydrated from its WidgetConfig')
mountState.hydrated = true
const fifthCurrentLayers = serializeChartLayers(restoreChartLayers(fifthChartWidget.settings.layers, layerOptions))
same(lifecycleStore.reconcile('preset-btc-vwap-5', fifthChartWidget, fifthCurrentLayers), { selectionChanged: false, rehydrateLayers: false }, 'unchanged config re-render keeps hydrated layers')
lifecycleStore.release('preset-btc-vwap-5', mountState)
check(lifecycleStore.get('preset-btc-vwap-5') === mountState, 'StrictMode sibling cleanup keeps shared state while the other component remains mounted')
lifecycleStore.acquire('preset-btc-vwap-5', fifthChartWidget); lifecycleStore.release('preset-btc-vwap-5', mountState); lifecycleStore.release('preset-btc-vwap-5', siblingState)
check(lifecycleStore.get('preset-btc-vwap-5') === undefined, 'last unmount releases the logical-mount cache')
const readded = lifecycleStore.acquire('preset-btc-vwap-5', BTC_CANDLESTICK_CHART_PRESET.widget)
check(readded.selection.timeframe === '1h' && !readded.hydrated && chartWidgetSignature(BTC_CANDLESTICK_CHART_PRESET.widget) !== chartWidgetSignature(fifthChartWidget), 'same-ID re-add hydrates the active WidgetConfig with a distinct signature')
readded.hydrated = true
same(lifecycleStore.reconcile('preset-btc-vwap-5', fifthChartWidget, fifthCurrentLayers), { selectionChanged: true, rehydrateLayers: true }, 'same-ID different Workspace/import config rehydrates selection and layers')
eq(readded.selection.timeframe, '1d', 'external config change restores the new persisted timeframe')
readded.selection = { ...readded.selection, timeframe: '5m' }
same(lifecycleStore.reconcile('preset-btc-vwap-5', { ...fifthChartWidget, settings: { ...fifthChartWidget.settings, timeframe: '5m' } }, fifthCurrentLayers), { selectionChanged: false, rehydrateLayers: false }, 'own persisted selection write does not reset layers')
same(lifecycleStore.reconcile('preset-btc-vwap-5', { ...fifthChartWidget, settings: { ...fifthChartWidget.settings, timeframe: '5m', layers: fifthCurrentLayers } }, fifthCurrentLayers), { selectionChanged: false, rehydrateLayers: false }, 'own persisted layer write does not trigger hydration loops')
lifecycleStore.release('preset-btc-vwap-5', readded)
check(lifecycleStore.get('preset-btc-vwap-5') === undefined, 'released logical mount leaves no stale cache')
// Exchange/Symbol/Timeframe changes and clears stay in memory; only complete selections persist.
const partialLayers = serializeChartLayers(restoreChartLayers(fifthChartWidget.settings.layers, layerOptions)), partialStore = createChartInstanceStore(moduleRegistry), partialState = partialStore.acquire('preset-btc-vwap-5', fifthChartWidget)
const exchangePartial = applySelection(partialState.selection, 'connectorId', 'hyperliquid'); partialState.selection = exchangePartial
check(persistableSelectionPatch(exchangePartial) === undefined && fifthChartWidget.connectorId === 'binance-usdm' && fifthChartWidget.instrument === 'BTCUSDT' && fifthChartWidget.settings.timeframe === '1d', 'starting an Exchange change yields no persistence patch and leaves the persisted WidgetConfig complete')
same(partialStore.reconcile('preset-btc-vwap-5', fifthChartWidget, partialLayers), { selectionChanged: false, rehydrateLayers: false }, 'reconciliation against the unchanged persisted config keeps the partial Exchange selection')
same([partialState.selection.connectorId, partialState.selection.instrument, partialState.selection.timeframe], ['hyperliquid', '', ''], 'partial Exchange change stays visible in memory after Symbol/Timeframe reset')
const completeNext = applySelection(applySelection(exchangePartial, 'instrument', 'BTCUSDT'), 'timeframe', '15m'), completePatch = persistableSelectionPatch(completeNext)!
check(completePatch !== undefined, 'completed Exchange/Symbol/Timeframe selection yields a persistence patch')
const completeWidget = applyWidgetRuntimePatch(fifthChartWidget, completePatch)!; check(completeWidget.connectorId === 'hyperliquid' && completeWidget.instrument === 'BTCUSDT' && completeWidget.settings.timeframe === '15m', 'completed selection merges into a consistent persisted WidgetConfig')
partialState.selection = completeNext; same(partialStore.reconcile('preset-btc-vwap-5', completeWidget, partialLayers), { selectionChanged: false, rehydrateLayers: false }, 'own completed selection write does not snap or rehydrate the selection')
check([applySelection(completeNext, 'connectorId', ''), applySelection(completeNext, 'instrument', ''), applySelection(completeNext, 'timeframe', '')].every((selection) => persistableSelectionPatch(selection) === undefined), 'clearing Exchange, Symbol or Timeframe never persists a partial selection')
partialState.selection = applySelection(completeNext, 'timeframe', ''); same(partialStore.reconcile('preset-btc-vwap-5', completeWidget, partialLayers), { selectionChanged: false, rehydrateLayers: false }, 'cleared Timeframe stays visible in memory instead of snapping to the persisted selection')
same(partialStore.reconcile('preset-btc-vwap-5', BTC_CANDLESTICK_CHART_PRESET.widget, partialLayers), { selectionChanged: true, rehydrateLayers: true }, 'external same-ID config change still rehydrates over a partial in-memory selection'); eq(partialState.selection.timeframe, '1h', 'external config change replaces partial selection with the new persisted timeframe')
const lighterLayers = [{ id: 'aggregated-liquidations', moduleId: 'aggregated-liquidations', placement: 'pane', settings: { intervalMs: 86400000 }, visible: true, paneOrder: 1, source: { connectorId: 'lighter', dataType: 'liquidations', instrument: 'BTCUSDT' } }]
const replaySources = restorableChartLayerSources(lighterLayers, layerOptions)
same([replaySources.liquidations, chartLayerSources(restoreChartLayers(lighterLayers, layerOptions)).liquidations], [{ connectorId: 'lighter', dataType: 'liquidations', instrument: 'BTCUSDT' }, { connectorId: 'lighter', dataType: 'liquidations', instrument: 'BTCUSDT' }], 'persisted non-default preset source survives config and layer restoration')
const replayRuntime = createChartLayerRuntime(), firstSession = replayRuntime.createSession()
firstSession.setLiquidationsSource(replaySources.liquidations!)
eq(firstSession.snapshot().sources.liquidations.connectorId, 'lighter', 'first layer session adopts the restored non-default source')
firstSession.dispose()
const replayedSession = replayRuntime.createSession()
eq(replayedSession.snapshot().sources.liquidations.connectorId, 'binance-usdm', 'recreated layer session starts from the default source before restoration')
replayedSession.setLiquidationsSource(replaySources.liquidations!)
eq(replayedSession.snapshot().sources.liquidations.connectorId, 'lighter', 'StrictMode session replay reapplies the restored source without rehydration or duplicate layers')
replayedSession.dispose()
const toolSource = readFileSync(new URL('./CandlestickChartTool.tsx', import.meta.url), 'utf8')
const runtimeSource = toolSource.replace(/import type[\s\S]*?from 'lightweight-charts'\n/, '')
check(!runtimeSource.includes("from 'lightweight-charts'"), 'no static lightweight-charts runtime import')
check(toolSource.includes("import('lightweight-charts')"), 'Lightweight Charts is dynamically imported')
check(!/(?:from|import\()\s*['"]ccxt/i.test(toolSource), 'chart Tool has no CCXT import')
check(toolSource.includes('createIndicatorLayer(') && toolSource.includes('chartIndicatorRuntime.subscribe('), 'chart Tool adds indicator layers and wires the shared indicator runtime')
check(toolSource.includes('chartConnectorOptions(') && toolSource.includes('chartInstrumentOptions(') && toolSource.includes('chartIndicatorRuntime.candles'), 'chart Tool builds metadata Connector/Symbol options and reuses the shared candle engine')
check(toolSource.includes('useWidgetRuntime()') && toolSource.includes('chartSelectionFromConfig(') && toolSource.includes('restoreChartLayers(') && toolSource.includes('serializeChartLayers(') && toolSource.includes('persistableSelectionPatch(') && !/runtime\.update\(chartSelectionPatch\(/.test(toolSource), 'chart Tool hydrates defaults/presets and persists only complete selections/layers through the widget runtime bridge')
check(toolSource.includes('createChartInstanceStore(') && toolSource.includes('chartWidgetSignature(') && toolSource.includes('chartStore.ensure(') && toolSource.includes('chartStore.acquire(') && toolSource.includes('chartStore.release('), 'chart Tool scopes selection and layer caches to logical mounts and the current WidgetConfig signature')
check(toolSource.includes('chartStore.reconcile(') && toolSource.includes('notifySelection(instanceId)'), 'chart Tool reconciles same-ID config changes and keeps Header/Body selection consistent')
check(toolSource.includes('restorableChartLayerSources(') && toolSource.includes('chartLayerSources(') && /chartLayerRuntime\.createSession\(\)[\s\S]{0,500}restorableChartLayerSources\(/.test(toolSource), 'chart Tool restores persisted layer sources whenever a layer session is created, independent of layer hydration')
check(toolSource.includes('attachChartDrawingRuntime(') && toolSource.includes('DrawingSurface') && toolSource.includes('data-chart-drawing-overlay'), 'chart Tool wires the shared drawing runtime, overlay canvas and drawing controls')
check(toolSource.includes('subscribeChartViewRedraw(') && toolSource.includes('subscribeChartViewRedraw({ timeScale: chart.timeScale(), series }'), 'chart Tool subscribes drawing redraws to horizontal range/size and vertical price-scale view changes')
const indicatorRuntimeSource = readFileSync(new URL('../chart/indicatorRuntime.ts', import.meta.url), 'utf8')
check(indicatorRuntimeSource.includes('createOrderBookImbalanceStream(') && indicatorRuntimeSource.includes('createIndicatorEngine(') && indicatorRuntimeSource.includes('indicatorDefaultSettings') && !/(?:from|import\()\s*['"](?:ccxt|lightweight-charts)/.test(indicatorRuntimeSource), 'indicator runtime reuses the native engine, defaults and OBI stream helper without direct CCXT or chart-library imports')
check(indicatorRuntimeSource.includes("from './connectorRuntime.ts'") && indicatorRuntimeSource.includes('DEFAULT_CONNECTORS') && indicatorRuntimeSource.includes('connectorEngines'), 'indicator runtime uses the shared multi-connector runtime')
const uiSource = readFileSync(new URL('../../ui/chart/ChartAnalysisUi.tsx', import.meta.url), 'utf8')
check(uiSource.includes('data-layer-setting=') && uiSource.includes('data-layer-status=') && !/\b(?:ema|rsi|cvd|vwap|liquidation)\b/i.test(uiSource), 'chart analysis UI stays generic while rendering layer status and settings controls')
check(uiSource.includes('data-drawing-visible=') && uiSource.includes('data-drawing-locked=') && uiSource.includes('data-drawing-delete=') && uiSource.includes('data-drawing-setting='), 'chart analysis UI renders generic drawing visibility, lock, settings and delete controls')
const headerSource = toolSource.slice(toolSource.indexOf('export function CandlestickChartHeader'), toolSource.indexOf('function readChartColors'))
const chartControlsRow = headerSource.match(/data-chart-controls=""[^>]*className="([^"]*)"/)?.[1] ?? ''
const chartDragArea = headerSource.match(/data-widget-drag-area=""[^>]*className="([^"]*)"/)?.[1] ?? ''
check(headerSource.includes('ChartMenu') && headerSource.includes('overflow-x-auto') && headerSource.includes('gap-1') && !/flex-wrap/.test(headerSource) && !headerSource.includes('scrollbar'), 'chart header keeps every control on one 0xDeck scrollable 24px row without wrapping or hidden scrollbars')
check(!chartControlsRow.includes('flex-1') && chartControlsRow.includes('min-w-0') && chartControlsRow.includes('shrink') && chartControlsRow.includes('overflow-x-auto'), 'chart control row shrinks instead of consuming the reserved header drag area')
check(chartDragArea.includes('min-w-6') && chartDragArea.includes('flex-1') && chartDragArea.includes('self-stretch') && chartDragArea.includes('cursor-grab') && chartDragArea.includes('active:cursor-grabbing') && /data-widget-drag-area="" aria-hidden="true"/.test(headerSource) && !/data-widget-drag-area=""[^>]*(?:role=|tabindex=|title=|aria-label=)/.test(headerSource), 'chart header reserves a non-interactive flexible grab area after its controls without misleading accessibility semantics')
check(headerSource.indexOf('data-chart-controls=""') < headerSource.indexOf('data-widget-drag-area=""') && /<\/div>\s*<\/ChartControlProvider>\s*<span data-widget-drag-area=""[\s\S]*?<\/>/.test(headerSource), 'chart Header returns controls first followed by the drag area before the Container close button')
check(!headerSource.includes('@min-[31.5rem]') && !headerSource.includes('@container') && headerSource.includes('w-[6.75rem]') && headerSource.includes('w-[5.25rem]') && headerSource.includes('w-[4.25rem]') && headerSource.includes('w-[5.5rem]'), 'chart header keeps the 0xDeck Exchange/Symbol/Timeframe/Indicators/Tools trigger widths at every chart width')
check(!headerSource.includes('compactLabel') && !headerSource.includes('compactConnector') && !headerSource.includes('compactInstrument') && !headerSource.includes('SlidersHorizontalIcon') && !headerSource.includes('PencilRulerIcon'), 'chart header never collapses Indicators/Tools to icon-only triggers or swaps in compact labels')
check(headerSource.includes('className="w-[6.75rem]"') && headerSource.includes('placeholder="Indicators"') && headerSource.includes('className="w-[5.5rem]"') && headerSource.includes('className="w-[4.25rem]"'), 'Indicators and Tools keep full visible labels inside their fixed 0xDeck triggers')
check(headerSource.includes('contentClassName="max-h-64 min-w-[16rem]"') && headerSource.includes('contentClassName="max-h-none min-w-[18rem]"'), 'Indicators and Tools dropdowns use the 0xDeck min-width and max-height values')
check(!headerSource.includes('name="layers"') && headerSource.includes("analysisMenuOptions('layer'") && headerSource.includes("group: 'Layers'") && headerSource.includes('indicatorIds.has(id) ? addIndicator(id) : addLayer(id)'), 'Layers options are grouped into the Indicators menu while retaining the existing attach paths')
check(headerSource.includes('<ChartWalletControl') && headerSource.includes('chartLayerRuntime.setWallet(') && !toolSource.includes('w-64') && !toolSource.includes('data-chart-wallet-panel'), 'wallet picker moves from an absolute plot card to a compact header popover trigger while keeping the runtime callback')
check(toolSource.includes('chartPaneChrome(') && toolSource.includes('separatorColor: panes.separatorColor') && toolSource.includes('separatorHoverColor: panes.separatorHoverColor'), 'native pane chrome applies the 0xDeck background separator palette over existing chart colors')
check(toolSource.includes('attributionLogo: false') && !toolSource.includes('attributionLogo: true') && !toolSource.includes('data-chart-attribution') && !toolSource.includes('TRADINGVIEW_URL') && !toolSource.includes('ATTRIBUTION_TEXT') && !toolSource.includes('tradingview.com'), 'chart removes the TradingView attribution logo and footer link while the required NOTICE stays published')
check(uiSource.includes("from '../primitives/dropdown-menu'") && uiSource.includes("from '../primitives/header-select'") && uiSource.includes("from '../primitives/popover'") && uiSource.includes("from '../primitives/tooltip'"), 'chart controls reuse the F0 dropdown, header-select, popover and tooltip primitives')
check(uiSource.includes('data-chart-wallet-trigger=') && uiSource.includes('<PopoverContent') && uiSource.includes('size="icon-sm"') && uiSource.includes('data-chart-wallet-popover='), 'wallet control renders a compact 24px icon trigger with a portaled popover')
check(uiSource.includes('max-h-48 min-w-[10rem]') && !uiSource.includes('compactLabel') && !uiSource.includes('ICON_TRIGGER_CLASS') && !uiSource.includes('@min-[31.5rem]') && uiSource.includes('const fullText =') && uiSource.includes('<ChevronDownIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />'), 'ChartMenu always renders the full selected label and chevron in a fixed-width 0xDeck trigger with HeaderSelect default dropdown sizing')
check(uiSource.includes('DropdownMenuLabel') && uiSource.includes('option.group && option.group !== options[index - 1]?.group'), 'grouped menu options render a labelled section so merged Layers stay discoverable inside Indicators')
const drawingGuard = uiSource.match(/if \(items\.length === 0[^\n]*return null/)?.[0] ?? ''
check(drawingGuard.includes("items.length === 0 && activeToolId === '' && pendingAnchors === 0 && status !== 'error'") && !drawingGuard.includes('statusMessage'), 'empty idle drawing HUD after Reset stays hidden even when reset leaves a status message over the plot')
check(uiSource.includes('rounded-lg bg-popover') && uiSource.includes('text-xs/relaxed text-popover-foreground'), 'both chart HUDs use compact 12px popover chrome')
const modulesSource = readFileSync(new URL('../../app/modules.ts', import.meta.url), 'utf8')
check(!modulesSource.includes('lightweight-charts') && !modulesSource.includes('CandlestickChartTool'), 'menu metadata loads no chart implementation or library')
const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { Container } = await server.ssrLoadModule('/container/Container.tsx')
  const html = renderToStaticMarkup(createElement(Container, { id: 'chart-drag', title: 'Candlestick Chart', onClose: () => {} }))
  const headerHtml = html.match(/<header[\s\S]*?<\/header>/)?.[0] ?? ''
  check(headerHtml.includes('container-drag-handle') && headerHtml.indexOf('data-chart-controls=""') < headerHtml.indexOf('data-widget-drag-area=""') && headerHtml.indexOf('data-widget-drag-area=""') < headerHtml.indexOf('container-close') && headerHtml.includes('aria-label="Close Candlestick Chart"'), 'hosted Candlestick Header keeps controls, reserved drag area and accessible close button in Container drag-handle order')
  check(/data-widget-drag-area="" aria-hidden="true"/.test(headerHtml) && !/data-widget-drag-area=""[^>]*(?:role=|tabindex=|title=|aria-label=)/.test(headerHtml), 'hosted Candlestick drag area stays non-interactive with no misleading label or role')
} finally {
  await server.close()
}
console.log(`PASS: candlestick chart checks (${checks} assertions)`)
