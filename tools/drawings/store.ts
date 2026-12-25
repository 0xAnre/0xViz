import type { AnalysisSettings, Drawing, DrawingOperations, DrawingPoint, DrawingRecord, DrawingSelection } from '../../contracts/index.ts'
import { parseDrawingRecords, serializeDrawingRecords } from '../../workspace/drawings/index.ts'
import type { DrawingToolRegistry } from './registry.ts'

export interface DrawingStoreState { readonly drawings: readonly Drawing[]; readonly selection: DrawingSelection | undefined; readonly activeToolId: string }
/** Shared lifecycle store implementing DrawingOperations with immutable snapshots and subscriptions. */
export interface DrawingStore extends DrawingOperations {
  readonly registry: DrawingToolRegistry
  state(): DrawingStoreState
  subscribe(listener: () => void): () => void
  setActiveTool(toolId: string): void
  hydrate(records: readonly DrawingRecord[]): readonly Drawing[]
}
const clonePoint = ({ time, price }: DrawingPoint): DrawingPoint => ({ time, price })
const cloneSettings = (settings: AnalysisSettings): AnalysisSettings => ({ ...settings })
const cloneDrawing = (drawing: Drawing): Drawing => ({ ...drawing, points: drawing.points.map(clonePoint), settings: cloneSettings(drawing.settings) })
const cleanSelection = (selection: DrawingSelection | undefined): DrawingSelection | undefined =>
  selection ? { drawingId: selection.drawingId, ...(selection.handleId !== undefined ? { handleId: selection.handleId } : {}) } : undefined
const sameSelection = (a: DrawingSelection | undefined, b: DrawingSelection | undefined): boolean =>
  a === b || (a !== undefined && b !== undefined && a.drawingId === b.drawingId && a.handleId === b.handleId)

export function createDrawingStore(registry: DrawingToolRegistry): DrawingStore {
  let state: DrawingStoreState = Object.freeze({ drawings: [], selection: undefined, activeToolId: '' })
  const listeners = new Set<() => void>()
  const update = (change: (current: DrawingStoreState) => DrawingStoreState): void => {
    const next = change(state)
    if (next === state) return
    state = next
    for (const listener of [...listeners]) listener()
  }
  const mapDrawing = (drawingId: string, change: (drawing: Drawing) => Drawing): void => update((current) => {
    const index = current.drawings.findIndex((drawing) => drawing.id === drawingId), drawing = current.drawings[index]
    if (!drawing) return current
    const next = change(drawing)
    return next === drawing ? current : { ...current, drawings: current.drawings.map((item, position) => (position === index ? next : item)) }
  })
  const nextId = (toolId: string): string => {
    const ids = new Set(state.drawings.map((drawing) => drawing.id)); let sequence = 1
    while (ids.has(`${toolId}-${sequence}`)) sequence += 1
    return `${toolId}-${sequence}`
  }
  const operations: DrawingStore = {
    registry, state: () => state,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    setActiveTool(toolId) { if (toolId !== '' && !registry.get(toolId)) return; update((current) => (current.activeToolId === toolId ? current : { ...current, activeToolId: toolId })) },
    create(toolId, points, settings) {
      const tool = registry.get(toolId)
      if (!tool) throw new Error(`Drawing tool "${toolId}" is not registered.`)
      if (points.length !== tool.anchorCount) throw new Error(`Drawing tool "${toolId}" expects ${tool.anchorCount} anchors, got ${points.length}.`)
      const drawing = cloneDrawing(tool.create(nextId(toolId), points.map(clonePoint), cloneSettings(settings ?? tool.defaultSettings)))
      update((current) => ({ ...current, drawings: [...current.drawings, drawing], selection: { drawingId: drawing.id } }))
      return drawing
    },
    select(selection) {
      update((current) => {
        const next = selection && current.drawings.some((drawing) => drawing.id === selection.drawingId) ? cleanSelection(selection) : undefined
        return sameSelection(current.selection, next) ? current : { ...current, selection: next }
      })
    },
    edit(drawingId, handleId, point) {
      mapDrawing(drawingId, (drawing) => {
        if (!drawing.visible || drawing.locked) return drawing
        const tool = registry.forDrawing(drawing)
        if (!tool || !tool.handles(drawing).some((handle) => handle.id === handleId)) return drawing
        const edited = tool.edit(drawing, handleId, clonePoint(point))
        return edited === drawing ? drawing : cloneDrawing(edited)
      })
    },
    setVisible: (drawingId, visible) => mapDrawing(drawingId, (drawing) => (drawing.visible === visible ? drawing : { ...drawing, visible })),
    setLocked: (drawingId, locked) => mapDrawing(drawingId, (drawing) => (drawing.locked === locked ? drawing : { ...drawing, locked })),
    updateSettings: (drawingId, settings) => mapDrawing(drawingId, (drawing) => ({ ...drawing, settings: cloneSettings(settings) })),
    delete(drawingId) { update((current) => (!current.drawings.some((drawing) => drawing.id === drawingId) ? current : { ...current, drawings: current.drawings.filter((drawing) => drawing.id !== drawingId), selection: current.selection?.drawingId === drawingId ? undefined : current.selection })) },
    persist: (drawings) => serializeDrawingRecords(drawings),
    restore: (records) => parseDrawingRecords(records).map((record): Drawing => ({ id: record.id, toolId: record.toolId, points: record.points.map(clonePoint), settings: cloneSettings(record.settings), visible: record.visible, locked: record.locked })),
    hydrate(records) {
      const drawings = operations.restore(records)
      update((current) => ({ ...current, drawings, selection: current.selection && drawings.some((drawing) => drawing.id === current.selection?.drawingId) ? current.selection : undefined }))
      return drawings
    },
  }
  return operations
}
