/** Deterministic candlestick checks (menu flow, shared series requests, colours, candle mapping, metadata, lazy imports). */
// @ts-ignore project test harness lacks @types/node declarations
import { readFileSync } from 'node:fs'
import { TIMEFRAMES, candleSeriesKey, type Candle, type ConnectorMetadata } from '../../contracts/index.ts'
import { MODULE_METADATA, moduleRegistry } from '../../app/modules.ts'
import { createModuleRegistry } from '../../app/registry.ts'
import { analysisMenuOptions } from '../chart/chartHost.ts'
import { CHART_ANALYSIS_MODULES } from '../chart/analysisModules.ts'
import {
  CANDLESTICK_CHART_ID, CANDLESTICK_CHART_SUPPORTED_DATA, EMPTY_SELECTION, alphaColor, applySelection, chartColors, chartConnectorOptions,
  chartInstrumentOptions, compatibleConnectors, createIndicatorLayer, cssColorToRgb, instrumentLabel, instrumentsFor, menuAvailability,
  selectionRequest, toChartCandles,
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
const toolSource = readFileSync(new URL('./CandlestickChartTool.tsx', import.meta.url), 'utf8')
const runtimeSource = toolSource.replace(/import type[\s\S]*?from 'lightweight-charts'\n/, '')
check(!runtimeSource.includes("from 'lightweight-charts'"), 'no static lightweight-charts runtime import')
check(toolSource.includes("import('lightweight-charts')"), 'Lightweight Charts is dynamically imported')
check(!/(?:from|import\()\s*['"]ccxt/i.test(toolSource), 'chart Tool has no CCXT import')
check(toolSource.includes('createIndicatorLayer(') && toolSource.includes('chartIndicatorRuntime.subscribe('), 'chart Tool adds indicator layers and wires the shared indicator runtime')
check(toolSource.includes('chartConnectorOptions(') && toolSource.includes('chartInstrumentOptions(') && toolSource.includes('chartIndicatorRuntime.candles'), 'chart Tool builds metadata Connector/Symbol options and reuses the shared candle engine')
check(toolSource.includes('attachChartDrawingRuntime(') && toolSource.includes('DrawingSurface') && toolSource.includes('data-chart-drawing-overlay'), 'chart Tool wires the shared drawing runtime, overlay canvas and drawing controls')
check(toolSource.includes('subscribeChartViewRedraw(') && toolSource.includes('subscribeChartViewRedraw({ timeScale: chart.timeScale(), series }'), 'chart Tool subscribes drawing redraws to horizontal range/size and vertical price-scale view changes')
const indicatorRuntimeSource = readFileSync(new URL('../chart/indicatorRuntime.ts', import.meta.url), 'utf8')
check(indicatorRuntimeSource.includes('createOrderBookImbalanceStream(') && indicatorRuntimeSource.includes('createIndicatorEngine(') && indicatorRuntimeSource.includes('indicatorDefaultSettings') && !/(?:from|import\()\s*['"](?:ccxt|lightweight-charts)/.test(indicatorRuntimeSource), 'indicator runtime reuses the native engine, defaults and OBI stream helper without direct CCXT or chart-library imports')
check(indicatorRuntimeSource.includes("from './connectorRuntime.ts'") && indicatorRuntimeSource.includes('DEFAULT_CONNECTORS') && indicatorRuntimeSource.includes('connectorEngines'), 'indicator runtime uses the shared multi-connector runtime')
const uiSource = readFileSync(new URL('../../ui/chart/ChartAnalysisUi.tsx', import.meta.url), 'utf8')
check(uiSource.includes('data-layer-setting=') && uiSource.includes('data-layer-status=') && !/\b(?:ema|rsi|cvd|vwap|liquidation)\b/i.test(uiSource), 'chart analysis UI stays generic while rendering layer status and settings controls')
check(uiSource.includes('data-drawing-visible=') && uiSource.includes('data-drawing-locked=') && uiSource.includes('data-drawing-delete=') && uiSource.includes('data-drawing-setting='), 'chart analysis UI renders generic drawing visibility, lock, settings and delete controls')
const modulesSource = readFileSync(new URL('../../app/modules.ts', import.meta.url), 'utf8')
check(!modulesSource.includes('lightweight-charts') && !modulesSource.includes('CandlestickChartTool'), 'menu metadata loads no chart implementation or library')
console.log(`PASS: candlestick chart checks (${checks} assertions)`)
