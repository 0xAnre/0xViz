import type { Drawing, DrawingPoint, DrawingSelection } from '../../contracts/index.ts'
import type { ChartDrawingHost } from '../chart/analysisHost.ts'
import { hitTestDrawings } from '../chart/chartHost.ts'
import type { DrawingToolRegistry } from './registry.ts'
import type { DrawingStore } from './store.ts'

export const DEFAULT_HANDLE_RADIUS = 8
export interface DrawingPointerOptions { readonly tolerance: number; readonly handleRadius?: number }
/** Chart-space geometry convention: topmost visible drawing using each tool's contract hitTest hook. */
export const hitTestDrawingPoint = (drawings: readonly Drawing[], registry: DrawingToolRegistry, point: DrawingPoint, tolerance: number): DrawingSelection | undefined =>
  hitTestDrawings(drawings, registry.tools, point, tolerance)

/** Handle interaction convention: pixel-space nearest handle on a visible unlocked drawing within the radius. */
export function hitTestDrawingHandle(host: ChartDrawingHost, drawing: Drawing, registry: DrawingToolRegistry, x: number, y: number, radius: number): DrawingSelection | undefined {
  if (!drawing.visible || drawing.locked) return undefined
  const tool = registry.forDrawing(drawing)
  if (!tool) return undefined
  let hit: { id: string; distance: number } | undefined
  for (const handle of tool.handles(drawing)) {
    const pixel = host.toPixel(handle.point); if (!pixel) continue
    const distance = (pixel.x - x) ** 2 + (pixel.y - y) ** 2
    if (distance <= radius * radius && (!hit || distance < hit.distance)) hit = { id: handle.id, distance }
  }
  return hit ? { drawingId: drawing.id, handleId: hit.id } : undefined
}
/** Pointer convention: selected unlocked handles win over topmost visible drawing geometry. */
export function hitTestChartPointer(host: ChartDrawingHost, store: DrawingStore, x: number, y: number, options: DrawingPointerOptions): DrawingSelection | undefined {
  const point = host.toPoint(x, y)
  if (!point) return undefined
  const state = store.state(), selected = state.selection && state.drawings.find((drawing) => drawing.id === state.selection?.drawingId)
  if (selected) { const handleHit = hitTestDrawingHandle(host, selected, store.registry, x, y, options.handleRadius ?? DEFAULT_HANDLE_RADIUS); if (handleHit) return handleHit }
  return hitTestDrawingPoint(state.drawings, store.registry, point, options.tolerance)
}
/**
 * Binds the #28 drawing host to a drawing store: active tool changes propagate to the host and
 * completed anchored creations flow into lifecycle creation. Returns an idempotent disposer.
 */
export function connectDrawingHost(host: ChartDrawingHost, store: DrawingStore): () => void {
  let boundToolId: string | undefined, disposed = false
  const sync = (): void => {
    const toolId = store.state().activeToolId
    if (toolId === boundToolId) return
    boundToolId = toolId
    host.setActiveTool(store.registry.get(toolId), (drawing) => {
      if (store.registry.forDrawing(drawing)) store.create(drawing.toolId, drawing.points, drawing.settings)
    })
  }
  const unsubscribe = store.subscribe(sync)
  sync()
  return () => { if (disposed) return; disposed = true; unsubscribe(); host.setActiveTool(undefined, () => {}) }
}
