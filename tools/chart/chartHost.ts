import type { AnalysisPoint, AnalysisSeries, AnalysisSeriesDescriptor, ChartPlacement, Drawing, DrawingPoint, DrawingSelection, DrawingTool, Indicator, LayerAttachment, ModuleIdentity, ModuleMetadata } from '../../contracts/index.ts'

export interface ChartSelectionProgress { readonly connector: boolean; readonly instrument: boolean; readonly timeframe: boolean }
export interface ChartMenuAvailability { readonly exchange: boolean; readonly symbol: boolean; readonly timeframe: boolean; readonly indicators: boolean; readonly tools: boolean }
/** Plan section 7.2.1: Indicators/Tools enable once data selection is complete. */
export function chartMenuAvailability(progress: ChartSelectionProgress): ChartMenuAvailability {
  const dataReady = progress.connector && progress.instrument && progress.timeframe
  return { exchange: true, symbol: progress.connector, timeframe: progress.connector && progress.instrument, indicators: dataReady, tools: dataReady }
}
export interface ChartLayerModule { readonly identity: ModuleIdentity; readonly placement: ChartPlacement }
export interface ChartAnalysisModules { readonly indicators: readonly Indicator[]; readonly drawingTools: readonly DrawingTool[]; readonly layers?: readonly ChartLayerModule[] }
export interface AnalysisMenuOption { readonly id: string; readonly label: string; readonly disabled: boolean; readonly reason?: string }
/** Registry metadata supplies labels; an item stays disabled without data selection or an installed implementation. */
export function analysisMenuOptions(type: 'indicator' | 'drawing-tool' | 'layer', metadata: readonly ModuleMetadata[], modules: ChartAnalysisModules, dataReady: boolean): AnalysisMenuOption[] {
  const installed = type === 'indicator' ? modules.indicators : type === 'drawing-tool' ? modules.drawingTools : modules.layers ?? []
  const implemented = new Set(installed.map((module) => module.identity.id))
  return metadata.filter((record) => record.type === type).map((record) => ({
    id: record.id, label: record.displayName, disabled: !dataReady || !implemented.has(record.id),
    reason: !dataReady ? 'Select Exchange, Symbol and Timeframe first.' : implemented.has(record.id) ? undefined : 'Implementation is not installed.',
  }))
}
export function indicatorDefaultSettings(indicator: Indicator): Readonly<Record<string, string | number | boolean>> {
  return Object.fromEntries(indicator.parameters.map((parameter) => [parameter.key, parameter.defaultValue]))
}
export type ChartMarkerPosition = 'aboveBar' | 'belowBar' | 'inBar' | 'atPriceTop' | 'atPriceMiddle' | 'atPriceBottom'
export type ChartMarkerShape = 'circle' | 'square' | 'arrowUp' | 'arrowDown'
/** Generic price-anchored marker declaration mapped onto the native series markers plugin. */
export interface ChartMarker { readonly time: number; readonly price: number; readonly position: ChartMarkerPosition; readonly shape: ChartMarkerShape; readonly color: string; readonly size?: number }
export interface ChartLayerSeries { readonly attachment: LayerAttachment; readonly descriptors: readonly AnalysisSeriesDescriptor[]; readonly series: readonly AnalysisSeries[]; readonly markers?: readonly ChartMarker[] }
const paneOrder = (layer: ChartLayerSeries): number => layer.attachment.paneOrder ?? 1
export function orderedPaneLayers(layers: readonly ChartLayerSeries[]): ChartLayerSeries[] {
  return layers.filter((layer) => layer.attachment.placement === 'pane').sort((a, b) => paneOrder(a) - paneOrder(b) || a.attachment.id.localeCompare(b.attachment.id))
}
/** Price pane at order 0; lower pane orders render above price, higher render below. */
export type PaneSlot = { readonly price: true } | { readonly price: false; readonly id: string }
export function orderedPaneSlots(layers: readonly ChartLayerSeries[]): PaneSlot[] {
  const visible = orderedPaneLayers(layers).filter((layer) => layer.attachment.visible)
  const slots = (above: boolean) => visible.filter((layer) => (paneOrder(layer) < 0) === above).map((layer): PaneSlot => ({ price: false, id: layer.attachment.id }))
  return [...slots(true), { price: true }, ...slots(false)]
}
export function paneIndexFor(layers: readonly ChartLayerSeries[], layerId: string): number {
  return orderedPaneSlots(layers).findIndex((slot) => !slot.price && slot.id === layerId)
}
/** Moves a visible pane layer one position above/below its neighbour, including across the price pane. */
export function movePaneLayer(layers: readonly ChartLayerSeries[], layerId: string, direction: 'up' | 'down'): readonly ChartLayerSeries[] {
  const slots = orderedPaneSlots(layers).map((slot) => (slot.price ? '' : slot.id))
  const index = slots.indexOf(layerId), target = index + (direction === 'up' ? -1 : 1)
  if (index === -1 || target < 0 || target >= slots.length) return layers
  ;[slots[index], slots[target]] = [slots[target], slots[index]]
  const priceIndex = slots.indexOf(''), orders = new Map(slots.map((id, position) => [id, position - priceIndex]))
  return layers.map((layer) => { const order = orders.get(layer.attachment.id); return order === undefined ? layer : { ...layer, attachment: { ...layer.attachment, paneOrder: order } } })
}
/** Analysis points are UTC milliseconds; Lightweight Charts uses UTC seconds; samples sharing one second keep the latest value. */
export function toAnalysisChartData(points: readonly AnalysisPoint[]): { time: number; value: number }[] {
  const data: { time: number; value: number }[] = []
  for (const { time, value } of points) {
    const seconds = Math.floor(time / 1000), last = data.at(-1)
    if (last?.time === seconds) last.value = value
    else if (!last || last.time < seconds) data.push({ time: seconds, value })
  }
  return data
}
export function seriesForDescriptor(layer: ChartLayerSeries, key: string): readonly AnalysisPoint[] {
  return layer.series.find((series) => series.key === key)?.points ?? []
}
export function appendDrawingAnchor(tool: DrawingTool, anchors: readonly DrawingPoint[], point: DrawingPoint): { anchors: readonly DrawingPoint[]; complete: boolean } {
  const next = [...anchors, point]; return { anchors: next, complete: next.length >= tool.anchorCount }
}
export function hitTestDrawings(drawings: readonly Drawing[], tools: readonly DrawingTool[], point: DrawingPoint, tolerance: number): DrawingSelection | undefined {
  const hit = [...drawings].reverse().find((drawing) => drawing.visible && tools.some((tool) => tool.identity.id === drawing.toolId && tool.hitTest(drawing, point, tolerance)))
  return hit ? { drawingId: hit.id } : undefined
}
export function editDrawingHandle(drawings: readonly Drawing[], tools: readonly DrawingTool[], drawingId: string, handleId: string, point: DrawingPoint): readonly Drawing[] {
  const drawing = drawings.find((item) => item.id === drawingId), tool = drawing && tools.find((candidate) => candidate.identity.id === drawing.toolId)
  if (!drawing || !tool || drawing.locked) return drawings
  return drawings.map((item) => (item.id === drawingId ? tool.edit(item, handleId, point) : item))
}
/** Animation-frame scheduler used to coalesce vertical price-scale redraws and cancel pending work on cleanup. */
export interface ChartViewRedrawFrame { request(callback: () => void): number; cancel(handle: number): void }
/** Minimal chart view surface needed to keep drawing overlays aligned with horizontal and vertical scale changes. */
export interface ChartViewRedrawTarget {
  readonly timeScale: {
    subscribeVisibleLogicalRangeChange(listener: () => void): void
    unsubscribeVisibleLogicalRangeChange(listener: () => void): void
    subscribeSizeChange(listener: () => void): void
    unsubscribeSizeChange(listener: () => void): void
  }
  readonly series: {
    coordinateToPrice(coordinate: number): number | null
    attachPrimitive(primitive: { updateAllViews(): void }): void
    detachPrimitive(primitive: { updateAllViews(): void }): void
  }
}
const defaultRedrawFrame: ChartViewRedrawFrame = {
  request: (callback) => requestAnimationFrame(callback), cancel: (handle) => cancelAnimationFrame(handle),
}
/**
 * Subscribes one drawing-view redraw listener to horizontal range/size changes and to vertical price-scale changes.
 * Installed lightweight-charts exposes no price-scale subscription: a primitive attached to the candle series is
 * notified through updateAllViews on price-axis drag, double-click reset, autoscale and scale-range changes. Price-scale
 * notifications are coalesced into one animation frame by comparing the series price mapping and are released on cleanup.
 */
export function subscribeChartViewRedraw(target: ChartViewRedrawTarget, listener: () => void, frame: ChartViewRedrawFrame = defaultRedrawFrame): () => void {
  const { timeScale, series } = target
  const scaleKey = (): string => `${series.coordinateToPrice(0) ?? ''}|${series.coordinateToPrice(1) ?? ''}`
  let previousScaleKey = scaleKey(), frameHandle: number | null = null, released = false
  const primitive = {
    updateAllViews(): void {
      if (released) return
      const nextKey = scaleKey()
      if (nextKey === previousScaleKey) return
      previousScaleKey = nextKey
      if (frameHandle !== null) return
      frameHandle = frame.request(() => { frameHandle = null; if (!released) listener() })
    },
  }
  timeScale.subscribeVisibleLogicalRangeChange(listener)
  timeScale.subscribeSizeChange(listener)
  series.attachPrimitive(primitive)
  return () => {
    if (released) return
    released = true
    timeScale.unsubscribeVisibleLogicalRangeChange(listener)
    timeScale.unsubscribeSizeChange(listener)
    series.detachPrimitive(primitive)
    if (frameHandle !== null) { frame.cancel(frameHandle); frameHandle = null }
  }
}
