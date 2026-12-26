import { useCallback, useSyncExternalStore } from 'react'
import type { IChartApi, IPaneApi, ISeriesApi, ISeriesMarkersPluginApi, MouseEventParams, SeriesMarker, SeriesType, Time, UTCTimestamp } from 'lightweight-charts'
import type { AnalysisSeries, AnalysisSeriesDescriptor, Drawing, DrawingPoint, DrawingSelection, DrawingTool } from '../../contracts/index.ts'
import { appendDrawingAnchor, movePaneLayer, orderedPaneSlots, seriesForDescriptor, toAnalysisChartData, type ChartLayerSeries, type ChartMarker } from './chartHost.ts'
type LightweightChartsModule = typeof import('lightweight-charts')
export interface ChartDrawingViewState { readonly status: 'idle' | 'drawing' | 'ready' | 'error'; readonly message: string; readonly pendingAnchors: number; readonly persisted: number }
export interface ChartAnalysisState { readonly layers: readonly ChartLayerSeries[]; readonly activeDrawingToolId: string; readonly drawings: readonly Drawing[]; readonly selection?: DrawingSelection; readonly drawingView: ChartDrawingViewState }
const EMPTY_DRAWING_VIEW: ChartDrawingViewState = Object.freeze({ status: 'idle', message: '', pendingAnchors: 0, persisted: 0 })
const EMPTY_STATE: ChartAnalysisState = Object.freeze({ layers: [], activeDrawingToolId: '', drawings: [], drawingView: EMPTY_DRAWING_VIEW })
const states = new Map<string, ChartAnalysisState>()
const listeners = new Map<string, Set<() => void>>()
export function chartAnalysisState(instanceId: string): ChartAnalysisState { return states.get(instanceId) ?? EMPTY_STATE }
export function useChartAnalysis(instanceId: string): ChartAnalysisState {
  const subscribe = useCallback((listener: () => void) => {
    const set = listeners.get(instanceId) ?? new Set<() => void>(); set.add(listener); listeners.set(instanceId, set)
    return () => { set.delete(listener); if (set.size === 0) listeners.delete(instanceId) }
  }, [instanceId])
  return useSyncExternalStore(subscribe, () => chartAnalysisState(instanceId), () => EMPTY_STATE)
}
function updateAnalysis(instanceId: string, change: (state: ChartAnalysisState) => ChartAnalysisState) {
  const current = chartAnalysisState(instanceId), next = change(current)
  if (next !== current) { states.set(instanceId, next); for (const listener of listeners.get(instanceId) ?? []) listener() }
}
export function attachAnalysisLayer(instanceId: string, layer: ChartLayerSeries): void {
  updateAnalysis(instanceId, (state) => ({ ...state, layers: state.layers.some((item) => item.attachment.id === layer.attachment.id)
    ? state.layers.map((item) => (item.attachment.id === layer.attachment.id ? layer : item)) : [...state.layers, layer] }))
}
export function removeAnalysisLayer(instanceId: string, layerId: string): void {
  updateAnalysis(instanceId, (state) => ({ ...state, layers: state.layers.filter((item) => item.attachment.id !== layerId) }))
}
export function setAnalysisLayerSeries(instanceId: string, layerId: string, series: readonly AnalysisSeries[]): void {
  updateAnalysis(instanceId, (state) => state.layers.some((item) => item.attachment.id === layerId) ? { ...state, layers: state.layers.map((item) => item.attachment.id === layerId ? { ...item, series } : item) } : state)
}
export function setAnalysisLayerData(instanceId: string, layerId: string, descriptors: readonly AnalysisSeriesDescriptor[], series: readonly AnalysisSeries[]): void {
  updateAnalysis(instanceId, (state) => state.layers.some((item) => item.attachment.id === layerId) ? { ...state, layers: state.layers.map((item) => item.attachment.id === layerId ? { ...item, descriptors, series } : item) } : state)
}
export function setAnalysisLayerMarkers(instanceId: string, layerId: string, markers: readonly ChartMarker[]): void {
  updateAnalysis(instanceId, (state) => state.layers.some((item) => item.attachment.id === layerId) ? { ...state, layers: state.layers.map((item) => item.attachment.id === layerId ? { ...item, markers } : item) } : state)
}
export function setAnalysisLayerSetting(instanceId: string, layerId: string, key: string, value: string | number | boolean): void {
  updateAnalysis(instanceId, (state) => state.layers.some((item) => item.attachment.id === layerId) ? { ...state, layers: state.layers.map((item) => item.attachment.id === layerId ? { ...item, attachment: { ...item.attachment, settings: { ...item.attachment.settings, [key]: value } } } : item) } : state)
}
export function setAnalysisLayerVisible(instanceId: string, layerId: string, visible: boolean): void {
  updateAnalysis(instanceId, (state) => ({ ...state, layers: state.layers.map((item) => item.attachment.id === layerId ? { ...item, attachment: { ...item.attachment, visible } } : item) }))
}
export function reorderAnalysisLayer(instanceId: string, layerId: string, direction: 'up' | 'down'): void {
  updateAnalysis(instanceId, (state) => { const layers = movePaneLayer(state.layers, layerId, direction); return layers === state.layers ? state : { ...state, layers } })
}
export function setActiveDrawingTool(instanceId: string, toolId: string): void { updateAnalysis(instanceId, (state) => ({ ...state, activeDrawingToolId: toolId })) }
export function addAnalysisDrawing(instanceId: string, drawing: Drawing): void { updateAnalysis(instanceId, (state) => ({ ...state, drawings: [...state.drawings, drawing] })) }
export function selectAnalysisDrawing(instanceId: string, selection: DrawingSelection | undefined): void { updateAnalysis(instanceId, (state) => ({ ...state, selection })) }
/** Atomically mirrors the per-chart drawing store snapshot and UI view into shared analysis state. */
export function setAnalysisDrawingState(instanceId: string, drawings: readonly Drawing[], selection: DrawingSelection | undefined, activeDrawingToolId: string, drawingView: ChartDrawingViewState): void {
  updateAnalysis(instanceId, (state) => {
    const sameSelection = state.selection === selection || (state.selection !== undefined && selection !== undefined && state.selection.drawingId === selection.drawingId && state.selection.handleId === selection.handleId)
    if (state.drawings === drawings && state.activeDrawingToolId === activeDrawingToolId && state.drawingView === drawingView && sameSelection) return state
    return { ...state, drawings, selection, activeDrawingToolId, drawingView }
  })
}
export interface AnalysisColors { readonly series: readonly string[]; readonly paneSeparator: string; readonly paneSeparatorHover: string; readonly lineWidth?: number; readonly layers?: Readonly<Record<string, readonly string[]>> }
export interface ChartPaneSnapshot { readonly id: string; readonly index: number; readonly height: number }
export interface ChartDrawingHost {
  toPoint(x: number, y: number): DrawingPoint | undefined; toPixel(point: DrawingPoint): { x: number; y: number } | undefined
  onClick(listener: (point: DrawingPoint) => void): () => void
  setActiveTool(tool: DrawingTool | undefined, onCreated: (drawing: Drawing) => void): void
  onError?(listener: (message: string) => void): () => void
}
export interface ChartAnalysisHost {
  applyLayers(layers: readonly ChartLayerSeries[]): void; applyColors(colors: AnalysisColors): void; setPaneHeight(layerId: string, height: number): void
  panes(): readonly ChartPaneSnapshot[]; readonly drawing: ChartDrawingHost; dispose(): void
}
const DEFAULT_COLORS: AnalysisColors = { series: ['#d4d4d8', '#a1a1aa', '#71717a', '#52525b', '#3f3f46'], paneSeparator: 'rgba(161, 161, 170, 0.35)', paneSeparatorHover: 'rgba(212, 212, 216, 0.2)', lineWidth: 2 }
export function createChartAnalysisHost(options: { chart: IChartApi; priceSeries: ISeriesApi<'Candlestick'>; lwc: LightweightChartsModule }): ChartAnalysisHost {
  const { chart, priceSeries, lwc } = options
  const layerPanes = new Map<string, IPaneApi<Time>>()
  const markerPlugins = new Map<string, ISeriesMarkersPluginApi<Time>>()
  const entries = new Map<string, { api: ISeriesApi<SeriesType>; kind: AnalysisSeriesDescriptor['kind']; layerId: string; descriptorIndex: number; colorIndex: number }>()
  let colors = DEFAULT_COLORS, colorSequence = 0
  const lineWidth = (): 1 | 2 | 3 | 4 => { const width = Math.round(colors.lineWidth ?? 2); return (width >= 1 && width <= 4 ? width : 2) as 1 | 2 | 3 | 4 }
  const seriesColor = (index: number): string => colors.series[index % colors.series.length] ?? '#d4d4d8'
  const layerPalette = (layerId: string): readonly string[] | undefined => colors.layers?.[layerId]
  const layerColor = (layerId: string, descriptorIndex: number, fallbackIndex: number): string => {
    const palette = layerPalette(layerId)
    return palette && palette.length > 0 ? palette[descriptorIndex % palette.length] ?? '#d4d4d8' : seriesColor(fallbackIndex)
  }
  const toSeriesMarkers = (markers: readonly ChartMarker[]): SeriesMarker<Time>[] => markers.map((marker) => ({
    time: Math.floor(marker.time / 1000) as UTCTimestamp, position: marker.position, shape: marker.shape, color: marker.color, price: marker.price, size: marker.size ?? 1,
  }))
  const seriesKey = (layerId: string, key: string): string => `${layerId}:${key}`
  const seriesOptions = (kind: AnalysisSeriesDescriptor['kind'], color: string) => kind === 'area' ? { lineColor: color, topColor: color, bottomColor: color } : { color }
  const createApi = (kind: AnalysisSeriesDescriptor['kind'], color: string, pane: IPaneApi<Time> | undefined): ISeriesApi<SeriesType> => {
    const paneIndex = priceSeries.getPane().paneIndex()
    if (kind === 'area') { const opts = { ...seriesOptions('area', color), lineWidth: lineWidth() }; return (pane ? pane.addSeries(lwc.AreaSeries, opts) : chart.addSeries(lwc.AreaSeries, opts, paneIndex)) as ISeriesApi<SeriesType> }
    if (kind === 'histogram') return (pane ? pane.addSeries(lwc.HistogramSeries, { color }) : chart.addSeries(lwc.HistogramSeries, { color }, paneIndex)) as ISeriesApi<SeriesType>
    const opts = { color, lineWidth: lineWidth() }
    return (pane ? pane.addSeries(lwc.LineSeries, opts) : chart.addSeries(lwc.LineSeries, opts, paneIndex)) as ISeriesApi<SeriesType>
  }
  const applyLayers = (layers: readonly ChartLayerSeries[]) => {
    const visible = layers.filter((layer) => layer.attachment.visible)
    const wantedKeys = new Set(visible.flatMap((layer) => layer.descriptors.map((descriptor) => seriesKey(layer.attachment.id, descriptor.key))))
    for (const [key, entry] of entries) if (!wantedKeys.has(key)) { chart.removeSeries(entry.api); entries.delete(key) }
    const wantedPanes = new Set(visible.filter((layer) => layer.attachment.placement === 'pane').map((layer) => layer.attachment.id))
    for (const [layerId, pane] of layerPanes) if (!wantedPanes.has(layerId)) { const index = pane.paneIndex(); layerPanes.delete(layerId); chart.removePane(index) }
    for (const layer of visible) {
      const layerId = layer.attachment.id
      layer.descriptors.forEach((descriptor, descriptorIndex) => {
        const key = seriesKey(layerId, descriptor.key)
        let entry = entries.get(key)
        if (!entry) {
          let pane: IPaneApi<Time> | undefined
          if (layer.attachment.placement === 'pane') { pane = layerPanes.get(layerId) ?? chart.addPane(true); layerPanes.set(layerId, pane) }
          const palette = layerPalette(layerId), colorIndex = palette && palette.length > 0 ? 0 : colorSequence++
          entry = { api: createApi(descriptor.kind, layerColor(layerId, descriptorIndex, colorIndex), pane), kind: descriptor.kind, layerId, descriptorIndex, colorIndex }; entries.set(key, entry)
        }
        entry.api.setData(toAnalysisChartData(seriesForDescriptor(layer, descriptor.key)) as never)
      })
    }
    const pricePane = priceSeries.getPane()
    orderedPaneSlots(layers).map((slot) => slot.price ? pricePane : layerPanes.get(slot.id)).filter((pane): pane is IPaneApi<Time> => Boolean(pane))
      .forEach((pane, target) => { if (pane.paneIndex() !== target) pane.moveTo(target) })
    const markerLayerIds = new Set<string>()
    for (const layer of visible) {
      if (layer.markers === undefined) continue
      const layerId = layer.attachment.id, markers = toSeriesMarkers(layer.markers)
      markerLayerIds.add(layerId)
      const existing = markerPlugins.get(layerId)
      if (existing) existing.setMarkers(markers)
      else markerPlugins.set(layerId, lwc.createSeriesMarkers(priceSeries, markers))
    }
    for (const [layerId, plugin] of markerPlugins) if (!markerLayerIds.has(layerId)) { try { plugin.detach() } catch { /* marker detach stays isolated */ } markerPlugins.delete(layerId) }
  }
  const applyColors = (nextColors: AnalysisColors) => {
    colors = nextColors
    for (const entry of entries.values()) {
      const color = layerColor(entry.layerId, entry.descriptorIndex, entry.colorIndex)
      const options = entry.kind === 'histogram'
        ? seriesOptions(entry.kind, color)
        : { ...seriesOptions(entry.kind, color), lineWidth: lineWidth() }
      entry.api.applyOptions(options as never)
    }
  }
  const clickListeners = new Set<(point: DrawingPoint) => void>()
  const errorListeners = new Set<(message: string) => void>()
  let activeTool: DrawingTool | undefined, onCreated: ((drawing: Drawing) => void) | undefined
  let anchors: readonly DrawingPoint[] = [], drawingSequence = 0
  const reportError = (error: unknown, fallback: string): void => {
    const message = error instanceof Error && error.message ? error.message : fallback
    for (const listener of [...errorListeners]) listener(message)
  }
  const toPoint = (x: number, y: number): DrawingPoint | undefined => {
    const time = chart.timeScale().coordinateToTime(x), price = priceSeries.coordinateToPrice(y)
    return typeof time === 'number' && price !== null ? { time: Math.round(time * 1000), price } : undefined
  }
  const toPixel = (point: DrawingPoint): { x: number; y: number } | undefined => {
    const x = chart.timeScale().timeToCoordinate((point.time / 1000) as UTCTimestamp), y = priceSeries.priceToCoordinate(point.price)
    return x === null || y === null ? undefined : { x, y }
  }
  const handleClick = (param: MouseEventParams<Time>) => {
    const point = param.point && toPoint(param.point.x, param.point.y)
    if (!point) return
    for (const listener of clickListeners) listener(point)
    if (!activeTool) return
    const step = appendDrawingAnchor(activeTool, anchors, point)
    anchors = step.anchors
    if (!step.complete) return
    let drawing: Drawing
    try { drawing = activeTool.create(`${activeTool.identity.id}-${++drawingSequence}`, anchors, activeTool.defaultSettings) }
    catch (error) { anchors = []; reportError(error, 'Drawing creation failed.'); return }
    anchors = []
    try { onCreated?.(drawing) } catch (error) { reportError(error, 'Drawing creation failed.') }
  }
  chart.subscribeClick(handleClick)
  const drawing: ChartDrawingHost = {
    toPoint, toPixel,
    onClick(listener) { clickListeners.add(listener); return () => { clickListeners.delete(listener) } },
    setActiveTool(tool, created) { activeTool = tool; onCreated = created; anchors = [] },
    onError(listener) { errorListeners.add(listener); return () => { errorListeners.delete(listener) } },
  }
  return {
    applyLayers, applyColors,
    setPaneHeight: (layerId, height) => layerPanes.get(layerId)?.setHeight(height),
    panes: () => { const byPane = new Map<IPaneApi<Time>, string>(); for (const [id, pane] of layerPanes) byPane.set(pane, id); return chart.panes().map((pane) => ({ id: byPane.get(pane) ?? 'price', index: pane.paneIndex(), height: pane.getHeight() })) },
    drawing,
    dispose() {
      chart.unsubscribeClick(handleClick); clickListeners.clear(); errorListeners.clear(); entries.clear(); layerPanes.clear()
      for (const plugin of markerPlugins.values()) { try { plugin.detach() } catch { /* marker detach stays isolated */ } }
      markerPlugins.clear()
    },
  }
}
const paneReaders = new Map<string, () => readonly ChartPaneSnapshot[]>()
export function registerPaneReader(instanceId: string, reader: () => readonly ChartPaneSnapshot[]): () => void {
  paneReaders.set(instanceId, reader); return () => { if (paneReaders.get(instanceId) === reader) paneReaders.delete(instanceId) }
}
const drawingHosts = new Map<string, ChartDrawingHost>()
export function registerDrawingHost(instanceId: string, host: ChartDrawingHost): () => void {
  drawingHosts.set(instanceId, host); return () => { if (drawingHosts.get(instanceId) === host) drawingHosts.delete(instanceId) }
}
export function chartDrawingHost(instanceId: string): ChartDrawingHost | undefined { return drawingHosts.get(instanceId) }
export interface ChartTestHarness {
  attachLayer: (instanceId: string, layer: ChartLayerSeries) => void; removeLayer: (instanceId: string, layerId: string) => void
  setVisible: (instanceId: string, layerId: string, visible: boolean) => void; reorderPane: (instanceId: string, layerId: string, direction: 'up' | 'down') => void
  setActiveTool: (instanceId: string, toolId: string) => void; state: (instanceId: string) => ChartAnalysisState; panes: (instanceId: string) => readonly ChartPaneSnapshot[]
  drawing: (instanceId: string) => ChartDrawingHost | undefined
}
declare global { interface Window { __vizChartTestHarness?: ChartTestHarness } }
/** DEV-only preview hook; never installed in a production build and renders no product UI. */
export function installChartTestHarness(): void {
  if (!import.meta.env.DEV || typeof window === 'undefined' || window.__vizChartTestHarness) return
  window.__vizChartTestHarness = {
    attachLayer: attachAnalysisLayer, removeLayer: removeAnalysisLayer, setVisible: setAnalysisLayerVisible, reorderPane: reorderAnalysisLayer,
    setActiveTool: setActiveDrawingTool, state: chartAnalysisState, panes: (instanceId) => paneReaders.get(instanceId)?.() ?? [], drawing: chartDrawingHost,
  }
}
