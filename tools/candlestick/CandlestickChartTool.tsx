import { PencilRulerIcon, SlidersHorizontalIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { CandlestickData, CandlestickSeriesPartialOptions, ChartOptions, DeepPartial, IChartApi, ISeriesApi, Time } from 'lightweight-charts'
import { TIMEFRAMES, candleSeriesKey, type Candle, type DataSelection, type Tool, type ToolViewProps } from '../../contracts/index.ts'
import { moduleRegistry } from '../../app/modules.ts'
import type { IndicatorSubscription } from '../../engine/index.ts'
import { ChartControlProvider, ChartMenu, ChartWalletControl, DrawingSurface, LayerSurface, type LayerSourceSelect } from '../../ui/chart/ChartAnalysisUi'
import { WalletPicker } from '../../ui/wallet-picker/index.ts'
import { CHART_ANALYSIS_MODULES } from '../chart/analysisModules.ts'
import { analysisMenuOptions, subscribeChartViewRedraw, type ChartLayerSeries } from '../chart/chartHost.ts'
import { classifyIndicatorOutput, chartIndicatorRuntime, INDICATOR_STATUS_LABELS, INDICATOR_STATUS_MESSAGES, type IndicatorLayerStatus } from '../chart/indicatorRuntime.ts'
import {
  attachAnalysisLayer, chartAnalysisState, createChartAnalysisHost, installChartTestHarness, registerDrawingHost, registerPaneReader, removeAnalysisLayer, reorderAnalysisLayer,
  setActiveDrawingTool, setAnalysisLayerData, setAnalysisLayerMarkers, setAnalysisLayerSeries, setAnalysisLayerSetting, setAnalysisLayerVisible, useChartAnalysis, type ChartAnalysisHost,
} from '../chart/analysisHost.ts'
import {
  CHART_LAYER_MODULES, chartLayerAnalysisColors, chartLayerDefinition, chartLayerRuntime, createChartLayerAttachment, DEFAULT_LIQUIDATIONS_SOURCE, DEFAULT_PRICE_LEVELS_SOURCE,
  isChartLayerModule, LAYER_STATUS_LABELS, liquidationSourceOptions, priceLevelsSourceOptions, timeframeIntervalMs,
  type ChartLayerSession, type ChartLayerSessionSnapshot,
} from '../chart/layerRuntime.ts'
import { attachChartDrawingRuntime, DRAWING_STATUS_LABELS, type ChartDrawingRuntime } from '../chart/drawingRuntime.ts'
import { drawingSettingControls } from '../drawings/settings.ts'
import {
  CANDLESTICK_CHART_ID, CANDLESTICK_CHART_SUPPORTED_DATA, EMPTY_SELECTION, applySelection, chartColors, chartConnectorOptions, chartInstrumentOptions, chartLayerSources, chartSelectionFromConfig,
  chartPaneChrome, chartWidgetSignature, createChartInstanceStore, createIndicatorLayer, menuAvailability, persistableSelectionPatch, restorableChartLayerSources, restoreChartLayers, selectionRequest, serializeChartLayers, toChartCandles,
  type ChartAppearanceOverrides, type ChartColors, type ChartLayerSourceConfig, type ChartLayerSourceSet, type SelectionField,
} from './chartModel.ts'
import { useWidgetRuntime } from '../../container/widgetRuntime.ts'
import { useResolvedAppearance } from '../../ui/appearance/appearanceController.ts'

type LightweightChartsModule = typeof import('lightweight-charts')
type ChartStatus = 'empty' | 'loading' | 'live' | 'error'

/** One shared multi-connector candle-series engine from the chart indicator runtime, backed by the lazy-CCXT Binance and Hyperliquid connectors. */
const candlesEngine = chartIndicatorRuntime.candles

const TRADINGVIEW_URL = 'https://www.tradingview.com/'
const ATTRIBUTION_TEXT = 'TradingView Lightweight Charts™ · Copyright (с) 2025 TradingView, Inc.'
const STATUS_LABELS: Record<ChartStatus, string> = { empty: 'Empty', loading: 'Loading', live: 'Live', error: 'Error' }
const STATUS_DOTS: Record<ChartStatus, string> = { empty: 'bg-muted-foreground', loading: 'bg-chart-2', live: 'bg-up', error: 'bg-down' }

// Per-logical-mount chart widget state shared by the Tool Header menus and Body; released on last unmount.
const chartStore = createChartInstanceStore(moduleRegistry)
const selectionListeners = new Map<string, Set<() => void>>()
const restoreOptions = { registry: moduleRegistry, indicators: CHART_ANALYSIS_MODULES.indicators, layerModules: CHART_LAYER_MODULES, createLayerAttachment: createChartLayerAttachment }
const notifySelection = (instanceId: string) => { for (const listener of selectionListeners.get(instanceId) ?? []) listener() }
const subscribeSelection = (instanceId: string, listener: () => void) => {
  const listeners = selectionListeners.get(instanceId) ?? new Set<() => void>()
  listeners.add(listener)
  selectionListeners.set(instanceId, listeners)
  return () => { listeners.delete(listener); if (listeners.size === 0) selectionListeners.delete(instanceId) }
}
function useChartSelection(instanceId: string) {
  const runtime = useWidgetRuntime()
  const widgetRef = useRef(runtime.widget)
  widgetRef.current = runtime.widget
  chartStore.ensure(instanceId, runtime.widget)
  useEffect(() => {
    const state = chartStore.acquire(instanceId, widgetRef.current)
    return () => chartStore.release(instanceId, state)
  }, [instanceId])
  const subscribe = useCallback((listener: () => void) => subscribeSelection(instanceId, listener), [instanceId])
  const selection = useSyncExternalStore(subscribe, () => chartStore.get(instanceId)?.selection ?? EMPTY_SELECTION, () => EMPTY_SELECTION)
  const update = useCallback((field: SelectionField, value: string) => {
    const state = chartStore.get(instanceId)
    const next = applySelection(state?.selection ?? chartSelectionFromConfig(runtime.widget, moduleRegistry), field, value)
    if (state) state.selection = next
    notifySelection(instanceId)
    const patch = persistableSelectionPatch(next)
    if (patch) runtime.update(patch)
  }, [instanceId, runtime])
  return [selection, update] as const
}
function applyLayerSources(session: ChartLayerSession | null, sources: ChartLayerSourceSet): void {
  if (!session) return
  if (sources.liquidations) session.setLiquidationsSource(sources.liquidations)
  if (sources.priceLevels) session.setPriceLevelsSource(sources.priceLevels)
}
const stopDrag = (event: { stopPropagation(): void }): void => event.stopPropagation()
type LayerFamily = 'liquidations' | 'price-levels'
function layerSourceForFamily(layers: readonly ChartLayerSeries[], family: LayerFamily): ChartLayerSourceConfig {
  const existing = layers.find((layer) => chartLayerDefinition(layer.attachment.moduleId)?.family === family && layer.attachment.source)
  if (existing?.attachment.source) return existing.attachment.source as unknown as ChartLayerSourceConfig
  const defaults = family === 'liquidations' ? DEFAULT_LIQUIDATIONS_SOURCE : DEFAULT_PRICE_LEVELS_SOURCE
  return { connectorId: defaults.connectorId, dataType: family === 'liquidations' ? 'liquidations' : 'priceLevels', instrument: defaults.instrument }
}

/** Tool Header menus: one compact 24px row — Exchange/Symbol/Timeframe selects, grouped Indicators + Layers menu, Tools menu and the wallet popover when position markers are attached. */
export function CandlestickChartHeader({ instanceId }: ToolViewProps) {
  const [selection, update] = useChartSelection(instanceId)
  const runtime = useWidgetRuntime()
  const analysis = useChartAnalysis(instanceId)
  const enabled = menuAvailability(selection)
  const connectors = chartConnectorOptions(moduleRegistry)
  const instruments = chartInstrumentOptions(moduleRegistry, selection.connectorId)
  const metadata = moduleRegistry.list()
  const indicatorOptions = analysisMenuOptions('indicator', metadata, CHART_ANALYSIS_MODULES, enabled.indicators)
  const toolOptions = analysisMenuOptions('drawing-tool', metadata, CHART_ANALYSIS_MODULES, enabled.tools)
  const layerOptions = analysisMenuOptions('layer', metadata, CHART_ANALYSIS_MODULES, enabled.indicators).map((option) =>
    analysis.layers.some((layer) => layer.attachment.moduleId === option.id) ? { ...option, disabled: true, reason: 'Layer is already attached.' } : option)
  const studyOptions = [...indicatorOptions, ...layerOptions.map((option) => ({ ...option, group: 'Layers' }))]
  const indicatorIds = new Set(CHART_ANALYSIS_MODULES.indicators.map((indicator) => indicator.identity.id))
  const selectedConnector = connectors.find((option) => option.value === selection.connectorId)?.label
  const selectedInstrument = instruments.find((option) => option.value === selection.instrument)?.label
  const compactConnector = selectedConnector?.replace(/ USD-M$/, '')
  const compactInstrument = selectedInstrument?.split(' ')[0]
  const positionMarkersAttached = analysis.layers.some((layer) => chartLayerDefinition(layer.attachment.moduleId)?.family === 'position-markers')
  const selectionOptions = (options: readonly { readonly value: string; readonly label: string; readonly disabled?: boolean; readonly reason?: string }[]) =>
    options.map((option) => ({ id: option.value, label: option.label, disabled: option.disabled, reason: option.reason }))
  const addIndicator = (moduleId: string) => {
    const indicator = CHART_ANALYSIS_MODULES.indicators.find((candidate) => candidate.identity.id === moduleId)
    if (!indicator) return
    attachAnalysisLayer(instanceId, createIndicatorLayer(analysis.layers, indicator))
    runtime.update({ settings: { layers: serializeChartLayers(chartAnalysisState(instanceId).layers) } })
  }
  const addLayer = (moduleId: string) => {
    const created = createChartLayerAttachment(analysis.layers, moduleId), family = chartLayerDefinition(moduleId)?.family
    if (!created) return
    const layer = family === 'liquidations' || family === 'price-levels'
      ? { ...created, attachment: { ...created.attachment, source: layerSourceForFamily(analysis.layers, family) as unknown as DataSelection } }
      : created
    attachAnalysisLayer(instanceId, layer)
    runtime.update({ settings: { layers: serializeChartLayers(chartAnalysisState(instanceId).layers) } })
  }
  return (
    <ChartControlProvider>
    <div data-chart-controls="" className="@container flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] @min-[31.5rem]:gap-1 [&::-webkit-scrollbar]:hidden" onMouseDown={stopDrag} onTouchStart={stopDrag} onPointerDown={stopDrag}>
      <ChartMenu name="exchange" label="Exchange" value={selection.connectorId} compactLabel={compactConnector} options={selectionOptions(connectors)} disabled={!enabled.exchange} className="w-auto max-w-[6.75rem] @min-[31.5rem]:w-[6.75rem]" onChange={(id) => update('connectorId', id)} />
      <ChartMenu name="symbol" label="Symbol" value={selection.instrument} compactLabel={compactInstrument} options={selectionOptions(instruments)} disabled={!enabled.symbol} disabledReason="Select Exchange first." className="w-auto max-w-[6rem] @min-[31.5rem]:w-[7.25rem] @min-[31.5rem]:max-w-none" onChange={(id) => update('instrument', id)} />
      <ChartMenu name="timeframe" label="Timeframe" value={selection.timeframe} options={TIMEFRAMES.map((timeframe) => ({ id: timeframe, label: timeframe }))} disabled={!enabled.timeframe} disabledReason="Select Symbol first." className="w-auto max-w-[3.5rem] @min-[31.5rem]:w-[4.25rem] @min-[31.5rem]:max-w-none" onChange={(id) => update('timeframe', id)} />
      <ChartMenu name="indicators" label="Indicators" placeholder="Indicators" value="" icon={<SlidersHorizontalIcon aria-hidden="true" />} options={studyOptions} disabled={!enabled.indicators} disabledReason="Select Exchange, Symbol and Timeframe first." className="@min-[31.5rem]:w-[5.5rem]" onChange={(id) => (indicatorIds.has(id) ? addIndicator(id) : addLayer(id))} />
      <ChartMenu name="tools" label="Tools" value={analysis.activeDrawingToolId} icon={<PencilRulerIcon aria-hidden="true" />} options={toolOptions} disabled={!enabled.tools} disabledReason="Select Exchange, Symbol and Timeframe first." className="@min-[31.5rem]:w-[4.25rem]" onChange={(id) => setActiveDrawingTool(instanceId, id)} />
      {positionMarkersAttached && (
        <ChartWalletControl label="Tracked wallet">
          <WalletPicker onChange={(walletSelection) => chartLayerRuntime.setWallet(walletSelection)} />
        </ChartWalletControl>
      )}
    </div>
    </ChartControlProvider>
  )
}

function readChartColors(overrides: ChartAppearanceOverrides = {}): ChartColors {
  const style = getComputedStyle(document.documentElement)
  const token = (name: string) => style.getPropertyValue(name)
  return chartColors({
    background: token('--chart-background'), foreground: token('--foreground'), mutedForeground: token('--muted-foreground'), up: token('--up'), down: token('--down'),
    long: token('--long'), short: token('--short'), series: [1, 2, 3, 4, 5].map((index) => token(`--chart-${index}`)), overrides,
  })
}

/** 0xDeck chart chrome: theme background, 50 % muted axis ink, dashed 50 % crosshair, background-resting pane separators, native interactions. */
function chromeOptions(lwc: LightweightChartsModule, colors: ChartColors): DeepPartial<ChartOptions> {
  const line = { color: colors.crosshair, width: 1 as const, style: lwc.LineStyle.LargeDashed, visible: true, labelVisible: true }, panes = chartPaneChrome(colors)
  return {
    autoSize: true,
    layout: {
      background: { type: lwc.ColorType.Solid, color: colors.background }, textColor: colors.labelText, attributionLogo: true,
      panes: { enableResize: true, separatorColor: panes.separatorColor, separatorHoverColor: panes.separatorHoverColor },
    },
    grid: { vertLines: { visible: false }, horzLines: { visible: false } },
    rightPriceScale: { textColor: colors.labelText, borderVisible: false }, timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
    crosshair: { mode: lwc.CrosshairMode.Normal, vertLine: line, horzLine: line },
    handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: true },
    handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: { time: true, price: true }, axisDoubleClickReset: { time: true, price: true } },
  }
}

function candleOptions(colors: ChartColors): CandlestickSeriesPartialOptions {
  return { upColor: colors.up, downColor: colors.down, borderVisible: false, borderUpColor: colors.up, borderDownColor: colors.down, wickUpColor: colors.up, wickDownColor: colors.down }
}
/** Locates the price pane plot cell (excludes price/time scales) from the native pane element. */
function panePlotElement(series: ISeriesApi<'Candlestick'>): HTMLElement | null {
  const row = series.getPane().getHTMLElement()
  if (!row) return null
  for (const child of Array.from(row.children)) if (child instanceof HTMLElement && child.style.position === 'relative') return child
  return row
}

/** Tool Body: loads Lightweight Charts on chart open and renders the shared candle series. */
export function CandlestickChartBody({ instanceId }: ToolViewProps) {
  const [selection] = useChartSelection(instanceId)
  const runtime = useWidgetRuntime()
  const request = selectionRequest(selection)
  const requestKey = request ? candleSeriesKey(request) : ''
  const analysis = useChartAnalysis(instanceId)
  const indicatorLayerKey = JSON.stringify(analysis.layers.map((layer) => [layer.attachment.id, layer.attachment.moduleId, Object.keys(layer.attachment.settings).sort().map((key) => [key, layer.attachment.settings[key]])]))
  const chartLayerAttachments = analysis.layers.filter((layer) => isChartLayerModule(layer.attachment.moduleId))
  const chartLayerKey = JSON.stringify(chartLayerAttachments.map((layer) => [layer.attachment.id, layer.attachment.moduleId, layer.attachment.visible]))
  const hostRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const drawingRuntimeRef = useRef<ChartDrawingRuntime | null>(null)
  const indicatorSubscriptionsRef = useRef(new Map<string, { key: string; token: object; subscription?: IndicatorSubscription }>())
  const layerSessionRef = useRef<ChartLayerSession | null>(null)
  const pendingLayerOrderRef = useRef<readonly ChartLayerSeries[] | null>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const analysisHostRef = useRef<ChartAnalysisHost | null>(null)
  const candlesRef = useRef<readonly Candle[]>([])
  const fittedKeyRef = useRef('')
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState<ChartStatus>('empty')
  const [message, setMessage] = useState('')
  const [indicatorStates, setIndicatorStates] = useState<Readonly<Record<string, { readonly status: IndicatorLayerStatus; readonly message: string }>>>({})
  const [layerView, setLayerView] = useState<ChartLayerSessionSnapshot | null>(null)
  const appearance = useResolvedAppearance({ toolId: CANDLESTICK_CHART_ID, widgetId: instanceId })
  const appearanceRef = useRef(appearance)
  const applyAppearanceRef = useRef<(() => void) | null>(null)
  appearanceRef.current = appearance

  useEffect(() => {
    const session = chartLayerRuntime.createSession()
    layerSessionRef.current = session
    applyLayerSources(session, restorableChartLayerSources(runtime.widget?.settings.layers, restoreOptions))
    const applySnapshot = (snapshot: ChartLayerSessionSnapshot) => {
      for (const [id, frame] of Object.entries(snapshot.frames)) {
        if (frame.markers !== undefined) setAnalysisLayerMarkers(instanceId, id, frame.markers)
        setAnalysisLayerData(instanceId, id, frame.descriptors, frame.series)
      }
      setLayerView(snapshot)
    }
    const unsubscribe = session.subscribe(applySnapshot)
    applySnapshot(session.snapshot())
    return () => {
      unsubscribe()
      session.dispose()
      if (layerSessionRef.current === session) layerSessionRef.current = null
    }
  }, [instanceId])

  const configSignature = chartWidgetSignature(runtime.widget)
  useEffect(() => {
    const state = chartStore.get(instanceId)
    if (!state) return
    const change = chartStore.reconcile(instanceId, runtime.widget, serializeChartLayers(chartAnalysisState(instanceId).layers))
    if (change.selectionChanged) notifySelection(instanceId)
    if (state.hydrated && !change.rehydrateLayers) return
    const restored = restoreChartLayers(runtime.widget?.settings.layers, restoreOptions)
    for (const existing of [...chartAnalysisState(instanceId).layers]) removeAnalysisLayer(instanceId, existing.attachment.id)
    let paneOrder = 0
    const staged = restored.map((layer) => layer.attachment.placement === 'pane' && layer.attachment.visible
      ? { ...layer, attachment: { ...layer.attachment, paneOrder: ++paneOrder } } : layer)
    pendingLayerOrderRef.current = restored.some((layer, index) => layer.attachment.paneOrder !== staged[index].attachment.paneOrder) ? restored : null
    for (const layer of staged) attachAnalysisLayer(instanceId, layer)
    applyLayerSources(layerSessionRef.current, chartLayerSources(restored))
    state.hydrated = true
  }, [configSignature, instanceId])

  useEffect(() => {
    const restoredOrder = pendingLayerOrderRef.current
    if (!ready || !restoredOrder) return
    let cancelled = false, second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        if (cancelled || pendingLayerOrderRef.current !== restoredOrder) return
        pendingLayerOrderRef.current = null
        for (const layer of restoredOrder) {
          const existing = chartAnalysisState(instanceId).layers.find((candidate) => candidate.attachment.id === layer.attachment.id)
          if (existing) attachAnalysisLayer(instanceId, { ...existing, attachment: { ...existing.attachment, paneOrder: layer.attachment.paneOrder } })
        }
      })
    })
    return () => { cancelled = true; cancelAnimationFrame(first); if (second !== 0) cancelAnimationFrame(second) }
  }, [configSignature, ready, instanceId])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    installChartTestHarness()
    let disposed = false
    let observer: MutationObserver | null = null
    let analysisHost: ChartAnalysisHost | null = null, unregisterPanes: (() => void) | null = null, unregisterDrawing: (() => void) | null = null
    const publish = (colors: ChartColors) => {
      const panes = chartPaneChrome(colors)
      Object.assign((host as HTMLElement).dataset, { chartBackground: colors.background, chartUp: colors.up, chartDown: colors.down, chartLong: colors.long, chartShort: colors.short, chartLabel: colors.labelText, chartCrosshair: colors.crosshair, chartSeries: colors.series.join('|'), chartLineWidth: String(colors.lineWidth), chartPaneSeparator: panes.separatorColor, chartPaneSeparatorHover: panes.separatorHoverColor })
    }
    const applyTheme = (chart: IChartApi, series: ISeriesApi<'Candlestick'>, mod: LightweightChartsModule) => {
      const colors = readChartColors(appearanceRef.current)
      publish(colors)
      chart.applyOptions(chromeOptions(mod, colors))
      series.applyOptions(candleOptions(colors))
      analysisHostRef.current?.applyColors(chartLayerAnalysisColors(colors))
      drawingRuntimeRef.current?.setColors(colors)
      layerSessionRef.current?.setColors({ long: colors.long, short: colors.short })
    }
    void import('lightweight-charts').then((mod) => {
      if (disposed) return
      const colors = readChartColors(appearanceRef.current)
      publish(colors)
      const chart = mod.createChart(host, { ...chromeOptions(mod, colors), width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) })
      const series = chart.addSeries(mod.CandlestickSeries, candleOptions(colors))
      chartRef.current = chart
      seriesRef.current = series
      analysisHost = createChartAnalysisHost({ chart, priceSeries: series, lwc: mod })
      analysisHost.applyColors(chartLayerAnalysisColors(colors))
      analysisHost.applyLayers(chartAnalysisState(instanceId).layers)
      layerSessionRef.current?.setColors({ long: colors.long, short: colors.short })
      analysisHostRef.current = analysisHost
      applyAppearanceRef.current = () => applyTheme(chart, series, mod)
      unregisterPanes = registerPaneReader(instanceId, () => analysisHost?.panes() ?? [])
      unregisterDrawing = registerDrawingHost(instanceId, analysisHost.drawing)
      const overlay = overlayRef.current
      if (overlay) {
        drawingRuntimeRef.current = attachChartDrawingRuntime({
          instanceId, host: analysisHost.drawing, hostElement: host, overlay,
          getPaneElement: () => panePlotElement(series),
          subscribeView: (listener) => subscribeChartViewRedraw({ timeScale: chart.timeScale(), series }, listener),
          colors, candles: candlesRef.current,
        })
      }
      setReady(true)
      observer = new MutationObserver(() => applyTheme(chart, series, mod))
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); if (document.readyState !== 'complete') window.addEventListener('load', () => { if (!disposed) applyTheme(chart, series, mod) }, { once: true })
    }, () => {
      if (disposed) return
      setStatus('error')
      setMessage('Chart library failed to load.')
    })
    return () => {
      disposed = true
      observer?.disconnect()
      drawingRuntimeRef.current?.dispose()
      drawingRuntimeRef.current = null
      unregisterPanes?.()
      unregisterDrawing?.()
      applyAppearanceRef.current = null
      analysisHost?.dispose()
      analysisHostRef.current = null
      chartRef.current?.remove()
      chartRef.current = null
      seriesRef.current = null
      setReady(false)
    }
  }, [instanceId])

  useEffect(() => {
    if (ready) applyAppearanceRef.current?.()
  }, [appearance.theme, appearance.candleUpColor, appearance.candleDownColor, appearance.indicatorColor, appearance.indicatorLineWidth, ready])

  useEffect(() => {
    const host = hostRef.current, hostApi = analysisHostRef.current
    hostApi?.applyLayers(analysis.layers)
    if (!host || !hostApi) return
    Object.assign(host.dataset, {
      chartLayerIds: analysis.layers.map((layer) => layer.attachment.id).join('|'),
      chartLayerSeries: String(analysis.layers.reduce((total, layer) => total + layer.series.reduce((sum, series) => sum + series.points.length, 0), 0)),
      chartMarkers: String(analysis.layers.filter((layer) => layer.attachment.visible).reduce((total, layer) => total + (layer.markers?.length ?? 0), 0)),
      chartPanes: hostApi.panes().map((pane) => pane.id).join('|'),
    })
  }, [analysis.layers, ready])

  useEffect(() => {
    const session = layerSessionRef.current
    if (!session) return
    const layers = chartAnalysisState(instanceId).layers.filter((layer) => isChartLayerModule(layer.attachment.moduleId))
    const activeLayerIds = layers.map((layer) => layer.attachment.moduleId)
    const visibility = Object.fromEntries(layers.map((layer) => [layer.attachment.moduleId, layer.attachment.visible]))
    session.sync({ activeLayerIds, selectionReady: request !== undefined, intervalMs: request ? timeframeIntervalMs(request.timeframe) : undefined, visibility })
  }, [chartLayerKey, requestKey, instanceId])

  useEffect(() => {
    const layers = analysis.layers, selection = request ? { connectorId: request.connectorId, instrument: request.instrument, timeframe: request.timeframe } : undefined
    const indicators = new Map(CHART_ANALYSIS_MODULES.indicators.map((indicator) => [indicator.identity.id, indicator]))
    const active = indicatorSubscriptionsRef.current, wanted = new Set<string>()
    for (const layer of layers) {
      const id = layer.attachment.id, indicator = indicators.get(layer.attachment.moduleId), key = `${requestKey}|${layer.attachment.moduleId}|${Object.keys(layer.attachment.settings).sort().map((name) => `${name}=${String(layer.attachment.settings[name])}`).join(',')}`
      wanted.add(id)
      if (active.get(id)?.key === key && selection && indicator) continue
      const existing = active.get(id); if (existing) { active.delete(id); existing.subscription?.unsubscribe() }
      setAnalysisLayerSeries(instanceId, id, [])
      if (!indicator || !selection) { setIndicatorStates((previous) => ({ ...previous, [id]: { status: 'empty', message: INDICATOR_STATUS_MESSAGES.empty } })); continue }
      const token = {}, record: { key: string; token: object; subscription?: IndicatorSubscription } = { key, token }
      const update = (status: IndicatorLayerStatus, message: string) => { if (active.get(id)?.token === token) setIndicatorStates((previous) => ({ ...previous, [id]: { status, message } })) }
      active.set(id, record); update('loading', INDICATOR_STATUS_MESSAGES.loading)
      record.subscription = chartIndicatorRuntime.subscribe({ moduleId: layer.attachment.moduleId, settings: layer.attachment.settings }, selection, {
        onOutput: (output) => { if (active.get(id)?.token !== token) return; const next = classifyIndicatorOutput(indicator, output); setAnalysisLayerSeries(instanceId, id, output.series); update(next, INDICATOR_STATUS_MESSAGES[next]) },
        onError: (error) => { if (active.get(id)?.token !== token) return; setAnalysisLayerSeries(instanceId, id, []); update('error', error instanceof Error && error.message ? error.message : INDICATOR_STATUS_MESSAGES.error) },
        onMalformed: () => { if (active.get(id)?.token !== token) return; setAnalysisLayerSeries(instanceId, id, []); update('malformed', INDICATOR_STATUS_MESSAGES.malformed) },
      })
    }
    for (const [id, record] of active) if (!wanted.has(id)) { active.delete(id); record.subscription?.unsubscribe(); setIndicatorStates((previous) => { const next = { ...previous }; delete next[id]; return next }) }
    setIndicatorStates((previous) => Object.fromEntries(Object.entries(previous).filter(([id]) => wanted.has(id))) as typeof previous)
  }, [indicatorLayerKey, requestKey, instanceId])
  useEffect(() => () => { for (const record of indicatorSubscriptionsRef.current.values()) record.subscription?.unsubscribe(); indicatorSubscriptionsRef.current.clear() }, [instanceId])

  useEffect(() => {
    drawingRuntimeRef.current?.setActiveTool(analysis.activeDrawingToolId)
  }, [analysis.activeDrawingToolId, ready])

  useEffect(() => {
    if (!request) {
      seriesRef.current?.setData([])
      hostRef.current?.setAttribute('data-chart-candles', '0')
      fittedKeyRef.current = ''
      candlesRef.current = []
      drawingRuntimeRef.current?.setCandles([])
      layerSessionRef.current?.setCandles([])
      setStatus('empty'); setMessage('')
      return
    }
    if (!ready) { setStatus('loading'); return }
    const chart = chartRef.current
    const series = seriesRef.current
    if (!chart || !series) return
    let active = true
    fittedKeyRef.current = ''
    candlesRef.current = []
    drawingRuntimeRef.current?.setCandles([])
    layerSessionRef.current?.setCandles([])
    series.setData([])
    hostRef.current?.setAttribute('data-chart-candles', '0')
    setStatus('loading'); setMessage('')
    const subscription = candlesEngine.subscribeCandles(request, {
      onCandles: (candles) => {
        if (!active) return
        series.setData(toChartCandles(candles) as unknown as CandlestickData<Time>[])
        hostRef.current?.setAttribute('data-chart-candles', String(candles.length))
        candlesRef.current = candles
        drawingRuntimeRef.current?.setCandles(candles)
        layerSessionRef.current?.setCandles(candles.map(({ openTime }) => ({ openTime })))
        if (fittedKeyRef.current !== requestKey) { fittedKeyRef.current = requestKey; chart.timeScale().fitContent() }
        setStatus('live')
      },
      onError: (error) => {
        if (!active) return
        candlesRef.current = []
        drawingRuntimeRef.current?.setCandles([])
        layerSessionRef.current?.setCandles([])
        setStatus('error'); setMessage(error instanceof Error ? error.message : 'Chart data failed to load.')
      },
    })
    return () => { active = false; subscription.unsubscribe() }
  }, [requestKey, ready])

  const persistLayers = () => runtime.update({ settings: { layers: serializeChartLayers(chartAnalysisState(instanceId).layers) } })
  const updateLayerSource = (family: LayerFamily, source: { readonly connectorId: string; readonly instrument: string }) => {
    const dataType = family === 'liquidations' ? 'liquidations' : 'priceLevels'
    for (const layer of chartAnalysisState(instanceId).layers) if (chartLayerDefinition(layer.attachment.moduleId)?.family === family) {
      attachAnalysisLayer(instanceId, { ...layer, attachment: { ...layer.attachment, source: { ...source, dataType } as unknown as DataSelection } })
    }
    persistLayers()
  }
  const metadata = moduleRegistry.list()
  const liquidationOptions = liquidationSourceOptions(metadata, selection.instrument || DEFAULT_LIQUIDATIONS_SOURCE.instrument)
  const priceLevelsOptions = priceLevelsSourceOptions(metadata)
  const currentLiquidationSource = layerView?.sources.liquidations ?? DEFAULT_LIQUIDATIONS_SOURCE
  const currentPriceLevelsSource = layerView?.sources['price-levels'] ?? DEFAULT_PRICE_LEVELS_SOURCE
  const layerItems = analysis.layers.map((layer) => {
    const definition = chartLayerDefinition(layer.attachment.moduleId), indicator = CHART_ANALYSIS_MODULES.indicators.find((candidate) => candidate.identity.id === layer.attachment.moduleId), view = indicatorStates[layer.attachment.id]
    if (definition) {
      const layerStatus = layerView?.statuses[layer.attachment.id], status = layerStatus?.status ?? 'idle'
      let sourceSelect: LayerSourceSelect | undefined
      if (definition.family === 'liquidations') {
        sourceSelect = {
          label: `${definition.identity.displayName} source`, value: currentLiquidationSource.connectorId,
          options: liquidationOptions.map((option) => ({ value: option.connectorId, label: option.label })),
          onChange: (value: string) => { const option = liquidationOptions.find((candidate) => candidate.connectorId === value); if (option) { const source = { connectorId: option.connectorId, instrument: option.instrument }; layerSessionRef.current?.setLiquidationsSource(source); updateLayerSource('liquidations', source) } },
        }
      } else if (definition.family === 'price-levels') {
        sourceSelect = {
          label: `${definition.identity.displayName} source`, value: currentPriceLevelsSource.connectorId,
          options: priceLevelsOptions.map((option) => ({ value: option.connectorId, label: option.label })),
          onChange: (value: string) => { const option = priceLevelsOptions.find((candidate) => candidate.connectorId === value); if (option) { const source = { connectorId: option.connectorId, instrument: option.instrument }; layerSessionRef.current?.setPriceLevelsSource(source); updateLayerSource('price-levels', source) } },
        }
      }
      return {
        id: layer.attachment.id, label: definition.identity.displayName, placement: layer.attachment.placement, visible: layer.attachment.visible, paneOrder: layer.attachment.paneOrder,
        seriesCount: layer.series.length + (layer.markers?.length ?? 0), status, statusLabel: layerStatus?.statusLabel ?? LAYER_STATUS_LABELS[status],
        statusMessage: layerStatus?.message, statusDetail: layerStatus?.detail, source: layerStatus?.source, sourceSelect, settings: layer.attachment.settings,
      }
    }
    return { id: layer.attachment.id, label: layer.descriptors[0]?.label ?? layer.attachment.moduleId, placement: layer.attachment.placement, visible: layer.attachment.visible, paneOrder: layer.attachment.paneOrder, seriesCount: layer.series.length, status: view?.status, statusLabel: view ? INDICATOR_STATUS_LABELS[view.status] : undefined, statusMessage: view?.message, parameters: indicator?.parameters, settings: layer.attachment.settings }
  })
  const drawingItems = analysis.drawings.map((drawing) => {
    const tool = CHART_ANALYSIS_MODULES.drawingTools.find((candidate) => candidate.identity.id === drawing.toolId)
    return {
      id: drawing.id, label: `${tool?.identity.displayName ?? drawing.toolId} (${drawing.id})`, visible: drawing.visible, locked: drawing.locked,
      selected: analysis.selection?.drawingId === drawing.id, controls: drawingSettingControls(drawing.toolId, { ...(tool?.defaultSettings ?? {}), ...drawing.settings }),
    }
  })
  const activeDrawingTool = CHART_ANALYSIS_MODULES.drawingTools.find((candidate) => candidate.identity.id === analysis.activeDrawingToolId)
  const overlay = status === 'empty' ? 'Select Exchange, Symbol and Timeframe to load candles.' : status === 'loading' ? 'Loading candles…' : status === 'error' ? (message || 'Chart data failed to load.') : ''
  return (
    <div data-chart-tool="" data-chart-status={status} className="flex h-full min-h-0 flex-col gap-1">
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-sm" style={{ backgroundColor: 'var(--chart-background)' }}>
        <div ref={hostRef} data-chart-canvas="" tabIndex={-1} className="h-full w-full outline-none" />
        <canvas ref={overlayRef} data-chart-drawing-overlay="" aria-hidden="true" className="pointer-events-none absolute inset-0 z-[5] h-full w-full" />
        <LayerSurface items={layerItems} onToggle={(id, visible) => { setAnalysisLayerVisible(instanceId, id, visible); persistLayers() }} onMove={(id, direction) => { reorderAnalysisLayer(instanceId, id, direction); persistLayers() }} onRemove={(id) => { removeAnalysisLayer(instanceId, id); persistLayers() }} onSetting={(id, key, value) => { setAnalysisLayerSetting(instanceId, id, key, value); persistLayers() }} />
        <DrawingSurface items={drawingItems} activeToolId={analysis.activeDrawingToolId} activeToolLabel={activeDrawingTool?.identity.displayName} pendingAnchors={analysis.drawingView.pendingAnchors} status={analysis.drawingView.status} statusLabel={DRAWING_STATUS_LABELS[analysis.drawingView.status]} statusMessage={analysis.drawingView.message} persistedCount={analysis.drawingView.persisted} onSelect={(id) => drawingRuntimeRef.current?.select({ drawingId: id })} onToggle={(id, visible) => drawingRuntimeRef.current?.setVisible(id, visible)} onLock={(id, locked) => drawingRuntimeRef.current?.setLocked(id, locked)} onSetting={(id, key, value) => drawingRuntimeRef.current?.updateSetting(id, key, value)} onDelete={(id) => drawingRuntimeRef.current?.deleteDrawing(id)} onCancelTool={() => drawingRuntimeRef.current?.cancelActiveTool()} onReset={() => drawingRuntimeRef.current?.reset()} />
        {overlay && <p data-chart-overlay="" className="pointer-events-none absolute inset-0 flex items-center justify-center bg-card/70 px-3 text-center text-xs text-muted-foreground">{overlay}</p>}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 text-[0.6rem] leading-tight text-muted-foreground">
        <span data-chart-status-label="" role="status" className="inline-flex items-center gap-1">
          <span aria-hidden="true" className={`inline-block size-1.5 rounded-full ${STATUS_DOTS[status]}`} />
          {STATUS_LABELS[status]}{status === 'error' && message ? `: ${message}` : ''}
        </span>
        <a data-chart-attribution="" href={TRADINGVIEW_URL} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-foreground">{ATTRIBUTION_TEXT}</a>
      </footer>
    </div>
  )
}

/** Candlestick Chart Tool implementing the existing Tool contract and static registry metadata. */
export const CandlestickChartTool: Tool = {
  identity: { id: 'candlestick-chart', displayName: 'Candlestick Chart', version: '0.1.0', author: '0xViz' },
  defaultSize: { w: 12, h: 18 },
  supportedData: CANDLESTICK_CHART_SUPPORTED_DATA,
  header: CandlestickChartHeader,
  body: CandlestickChartBody,
}
