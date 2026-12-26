import type { AnalysisSettings, Candle, Drawing, DrawingPoint, DrawingRecord, DrawingSelection, DrawingTool } from '../../contracts/index.ts'
import { parseDrawingRecords } from '../../workspace/drawings/index.ts'
import type { DrawingToolRegistry } from '../drawings/registry.ts'
import type { DrawingStore } from '../drawings/store.ts'
import type { DrawingThemeColors } from '../drawings/render.ts'
import type { DrawingSceneError } from '../drawings/scene.ts'
import type { ChartDrawingHost, ChartDrawingViewState } from './analysisHost.ts'
import { setAnalysisDrawingState } from './analysisHost.ts'
import { CHART_ANALYSIS_MODULES } from './analysisModules.ts'
import { appendDrawingAnchor } from './chartHost.ts'
import {
  DEFAULT_HANDLE_RADIUS, buildDrawingScene, connectDrawingHost, createDrawingStore, createDrawingToolRegistry, drawingLineDashPattern,
  hitTestChartContext, hitTestDrawingHandle, summarizeDrawingScene,
} from '../drawings/index.ts'

/** Per-chart drawing persistence namespace; one key per chart widget instance scope. */
export const DRAWING_STORAGE_PREFIX = '0xviz-chart-drawings'
export const drawingStorageKey = (scopeId: string): string => `${DRAWING_STORAGE_PREFIX}:${scopeId}`
export const DRAWING_HIT_TOLERANCE_PIXELS = 6
export const DRAWING_HANDLE_DRAW_RADIUS = 5
export const DRAWING_ANCHOR_DRAW_RADIUS = 4

export interface DrawingKeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
}
export function defaultDrawingStorage(): DrawingKeyValueStorage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}
export const DRAWING_STATUS_LABELS: Readonly<Record<ChartDrawingViewState['status'], string>> = {
  idle: 'Idle', drawing: 'Drawing', ready: 'Ready', error: 'Error',
}
export const DEFAULT_DRAWING_COLORS: DrawingThemeColors = {
  text: '#d4d4d8', labelText: '#a1a1aa', up: '#dbdbdb', down: '#808080', lineWidth: 2,
  series: ['#d4d4d8', '#a1a1aa', '#71717a', '#52525b', '#3f3f46'],
}

export interface ChartDrawingSnapshot {
  readonly drawings: readonly Drawing[]
  readonly selection: DrawingSelection | undefined
  readonly activeToolId: string
  readonly pendingAnchors: readonly DrawingPoint[]
  readonly view: ChartDrawingViewState
}
export interface DrawingAnchorStep { readonly complete: boolean; readonly drawing?: Drawing }
export interface ChartDrawingSessionOptions {
  readonly scopeId?: string
  readonly tools?: readonly DrawingTool[]
  readonly storage?: DrawingKeyValueStorage | null
  readonly storageKey?: string
}
export interface ChartDrawingSession {
  readonly registry: DrawingToolRegistry
  readonly store: DrawingStore
  snapshot(): ChartDrawingSnapshot
  subscribe(listener: () => void): () => void
  activeToolId(): string
  pendingAnchors(): readonly DrawingPoint[]
  setActiveTool(toolId: string): void
  cancelActiveTool(): void
  addAnchor(point: DrawingPoint): DrawingAnchorStep | undefined
  select(selection: DrawingSelection | undefined): void
  edit(drawingId: string, handleId: string, point: DrawingPoint): void
  createDrawing(toolId: string, points: readonly DrawingPoint[], settings?: AnalysisSettings): Drawing | undefined
  setVisible(drawingId: string, visible: boolean): void
  setLocked(drawingId: string, locked: boolean): void
  updateSetting(drawingId: string, key: string, value: string | number | boolean): void
  deleteDrawing(drawingId: string): void
  deleteSelected(): void
  reset(): void
  restore(): void
  hydrate(records: readonly DrawingRecord[]): void
  persist(): readonly DrawingRecord[]
  reportError(message: string): void
  reportRenderErrors(errors: readonly DrawingSceneError[]): void
}

const makeView = (patch: Partial<ChartDrawingViewState> = {}): ChartDrawingViewState => ({
  status: 'idle', message: '', pendingAnchors: 0, persisted: 0, ...patch,
})
interface LoadedDrawings { readonly records: readonly DrawingRecord[]; readonly error?: string }
function loadStoredDrawings(storage: DrawingKeyValueStorage | null, key: string): LoadedDrawings {
  if (!storage) return { records: [] }
  try {
    const raw = storage.getItem(key)
    if (raw === null || raw === '') return { records: [] }
    return { records: parseDrawingRecords(JSON.parse(raw)) }
  } catch {
    return { records: [], error: 'Saved drawings could not be restored.' }
  }
}

/** Per-chart drawing store loop: lifecycle, selection, tool anchors, persistence and isolated status/errors. */
export function createChartDrawingSession(options: ChartDrawingSessionOptions = {}): ChartDrawingSession {
  const tools = options.tools ?? CHART_ANALYSIS_MODULES.drawingTools
  const registry = createDrawingToolRegistry(tools)
  const store = createDrawingStore(registry)
  const storage = options.storage === undefined ? defaultDrawingStorage() : options.storage
  const storageKey = options.storageKey ?? drawingStorageKey(options.scopeId ?? 'chart')
  const listeners = new Set<() => void>()
  let pending: readonly DrawingPoint[] = []
  let view: ChartDrawingViewState = makeView()
  let renderErrorKey = ''
  let lastRenderErrorMessage = '', saveError: string | undefined

  const emit = (): void => { for (const listener of [...listeners]) listener() }
  const commitView = (next: Partial<ChartDrawingViewState>): void => {
    if (saveError && next.status !== undefined && next.status !== 'error') {
      view = { ...view, ...next, status: 'error', message: saveError, pendingAnchors: pending.length }
      emit()
      return
    }
    view = { ...view, ...next, pendingAnchors: pending.length }
    emit()
  }
  const restingStatus = (): ChartDrawingViewState['status'] =>
    store.state().activeToolId !== '' ? 'drawing' : store.state().drawings.length > 0 ? 'ready' : 'idle'
  const fail = (error: unknown, fallback: string): void => {
    commitView({ status: 'error', message: error instanceof Error && error.message ? error.message : fallback })
  }
  const persistToStorage = (drawings: readonly Drawing[]): string | undefined => {
    if (!storage) return undefined
    try {
      storage.setItem(storageKey, JSON.stringify(store.persist(drawings)))
      return undefined
    } catch {
      return 'Drawings could not be saved.'
    }
  }

  const loaded = loadStoredDrawings(storage, storageKey)
  if (loaded.error) {
    view = makeView({ status: 'error', message: loaded.error })
  } else if (loaded.records.length > 0) {
    const hydrated = store.hydrate(loaded.records)
    view = makeView({ status: 'ready', message: `Restored ${hydrated.length} saved drawing(s).`, persisted: hydrated.length })
  }

  store.subscribe(() => {
    const state = store.state(), persisted = storage ? state.drawings.length : 0
    saveError = persistToStorage(state.drawings)
    if (saveError) {
      view = { ...view, status: 'error', message: saveError, persisted, pendingAnchors: pending.length }
      emit()
      return
    }
    let status = view.status
    if (view.status !== 'drawing' && view.status !== 'error') status = state.drawings.length > 0 ? 'ready' : 'idle'
    view = { ...view, status, persisted, pendingAnchors: pending.length }
    emit()
  })

  const safeCreate = (toolId: string, points: readonly DrawingPoint[], settings?: AnalysisSettings): { readonly drawing?: Drawing; readonly error?: string } => {
    const tool = registry.get(toolId)
    if (!tool) return { error: `Drawing tool "${toolId}" is not installed.` }
    try {
      return { drawing: store.create(toolId, points, settings ?? tool.defaultSettings) }
    } catch (error) {
      return { error: error instanceof Error && error.message ? error.message : `Could not create ${tool.identity.displayName}.` }
    }
  }
  const mutate = (action: () => void, fallback: string): void => {
    try {
      action()
      if (view.status === 'error') commitView({ status: restingStatus(), message: '' })
    } catch (error) { fail(error, fallback) }
  }

  const session: ChartDrawingSession = {
    registry, store,
    snapshot: () => {
      const state = store.state()
      return { drawings: state.drawings, selection: state.selection, activeToolId: state.activeToolId, pendingAnchors: pending, view }
    },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    activeToolId: () => store.state().activeToolId,
    pendingAnchors: () => pending,
    setActiveTool(toolId) {
      const current = store.state().activeToolId
      if (toolId === current) return
      if (toolId !== '' && !registry.get(toolId)) { commitView({ status: 'error', message: 'Drawing tool is not installed.' }); return }
      pending = []
      store.setActiveTool(toolId)
      const tool = toolId === '' ? undefined : registry.get(toolId)
      commitView({
        status: tool ? 'drawing' : restingStatus(),
        message: tool ? `Click the chart to place ${tool.anchorCount} anchor${tool.anchorCount === 1 ? '' : 's'} for ${tool.identity.displayName}.` : '',
      })
    },
    cancelActiveTool() {
      pending = []
      if (store.state().activeToolId !== '') store.setActiveTool('')
      commitView({ status: restingStatus(), message: '' })
    },
    addAnchor(point) {
      const state = store.state(), tool = registry.get(state.activeToolId)
      if (!tool) return undefined
      if (!Number.isFinite(point.time) || !Number.isFinite(point.price)) {
        commitView({ status: 'error', message: 'Chart anchor is not a finite point.' })
        return { complete: false }
      }
      const step = appendDrawingAnchor(tool, pending, point)
      if (!step.complete) {
        pending = step.anchors
        const remaining = Math.max(1, tool.anchorCount - pending.length)
        commitView({ status: 'drawing', message: `Place ${remaining} more anchor${remaining === 1 ? '' : 's'} for ${tool.identity.displayName}.` })
        return { complete: false }
      }
      pending = []
      const result = safeCreate(tool.identity.id, step.anchors)
      if (!result.drawing) {
        commitView({ status: 'error', message: result.error ?? `Could not create ${tool.identity.displayName}.` })
        return { complete: true }
      }
      store.setActiveTool('')
      commitView({ status: 'ready', message: `Created ${tool.identity.displayName} (${result.drawing.id}).` })
      return { complete: true, drawing: result.drawing }
    },
    select(selection) { store.select(selection) },
    edit(drawingId, handleId, point) { mutate(() => store.edit(drawingId, handleId, point), 'Drawing geometry could not be edited.') },
    createDrawing(toolId, points, settings) {
      const result = safeCreate(toolId, points, settings)
      if (!result.drawing) { commitView({ status: 'error', message: result.error ?? 'Drawing creation failed.' }); return undefined }
      commitView({ status: restingStatus(), message: `Created ${registry.get(toolId)?.identity.displayName ?? toolId} (${result.drawing.id}).` })
      return result.drawing
    },
    setVisible(drawingId, visible) { mutate(() => store.setVisible(drawingId, visible), 'Drawing visibility could not be changed.') },
    setLocked(drawingId, locked) { mutate(() => store.setLocked(drawingId, locked), 'Drawing lock could not be changed.') },
    updateSetting(drawingId, key, value) {
      mutate(() => {
        const drawing = store.state().drawings.find((item) => item.id === drawingId)
        if (drawing) store.updateSettings(drawingId, { ...drawing.settings, [key]: value })
      }, 'Drawing settings could not be updated.')
    },
    deleteDrawing(drawingId) {
      mutate(() => { store.delete(drawingId); commitView({ status: restingStatus(), message: '' }) }, 'Drawing could not be deleted.')
    },
    deleteSelected() {
      const state = store.state(), selectedId = state.selection?.drawingId
      if (selectedId) session.deleteDrawing(selectedId)
    },
    reset() {
      pending = []
      store.setActiveTool('')
      store.select(undefined)
      for (const drawing of [...store.state().drawings]) store.delete(drawing.id)
      renderErrorKey = ''
      lastRenderErrorMessage = ''
      try {
        if (storage) {
          if (storage.removeItem) storage.removeItem(storageKey)
          else storage.setItem(storageKey, '[]')
        }
      } catch {
        saveError = 'Saved drawings could not be cleared.'
        commitView({ status: 'error', message: saveError })
        return
      }
      saveError = undefined
      commitView({ status: 'idle', message: 'Drawings cleared.', persisted: 0 })
    },
    restore() {
      const next = loadStoredDrawings(storage, storageKey)
      if (next.error) { commitView({ status: 'error', message: next.error }); return }
      pending = []
      store.hydrate(next.records)
      commitView({ status: store.state().drawings.length > 0 ? 'ready' : 'idle', message: next.records.length > 0 ? `Restored ${store.state().drawings.length} saved drawing(s).` : 'No saved drawings to restore.' })
    },
    hydrate(records) {
      pending = []
      store.hydrate(records)
      commitView({ status: store.state().drawings.length > 0 ? 'ready' : 'idle', message: '' })
    },
    persist: () => store.persist(store.state().drawings),
    reportError(message) { commitView({ status: 'error', message }) },
    reportRenderErrors(errors) {
      const key = JSON.stringify(errors.map((error) => [error.drawingId ?? '', error.message]))
      if (key === renderErrorKey) return
      renderErrorKey = key
      if (errors.length > 0) {
        const message = `Render: ${errors[0].message}`
        lastRenderErrorMessage = message
        commitView({ status: 'error', message })
      } else if (lastRenderErrorMessage && view.status === 'error' && view.message === lastRenderErrorMessage) {
        lastRenderErrorMessage = ''
        commitView({ status: restingStatus(), message: '' })
      }
    },
  }
  return session
}

export interface DrawingKeyContext { readonly activeToolId: string; readonly selectedDrawingId?: string }
export type DrawingKeyAction = 'cancel-tool' | 'clear-selection' | 'delete-selection'
/** Keyboard convention: Escape cancels the active tool/pending anchors before clearing selection; Delete removes selection. */
export function drawingKeyAction(key: string, context: DrawingKeyContext): DrawingKeyAction | undefined {
  if (key === 'Escape') {
    if (context.activeToolId !== '') return 'cancel-tool'
    return context.selectedDrawingId ? 'clear-selection' : undefined
  }
  if (key === 'Delete' || key === 'Backspace') return context.selectedDrawingId ? 'delete-selection' : undefined
  return undefined
}

/** Converts a pixel hit tolerance into price units from the host's current vertical scale. */
export function priceToleranceForPixels(host: Pick<ChartDrawingHost, 'toPoint'>, x: number, y: number, pixels = DRAWING_HIT_TOLERANCE_PIXELS): number {
  const center = host.toPoint(x, y), below = host.toPoint(x, y + 1)
  if (!center || !below) return 1
  const perPixel = Math.abs(center.price - below.price)
  return Number.isFinite(perPixel) && perPixel > 0 ? perPixel * Math.max(1, pixels) : 1
}

export interface ChartDrawingRuntimeOptions {
  readonly instanceId: string
  readonly host: ChartDrawingHost
  readonly hostElement: HTMLElement
  readonly overlay: HTMLCanvasElement
  readonly getPaneElement?: () => HTMLElement | null
  readonly storage?: DrawingKeyValueStorage | null
  readonly subscribeView?: (listener: () => void) => () => void
  readonly colors?: DrawingThemeColors
  readonly candles?: readonly Candle[]
  readonly session?: ChartDrawingSession
}
export interface ChartDrawingRuntime {
  readonly instanceId: string
  readonly registry: DrawingToolRegistry
  readonly store: DrawingStore
  readonly session: ChartDrawingSession
  setActiveTool(toolId: string): void
  cancelActiveTool(): void
  setColors(colors: DrawingThemeColors): void
  setCandles(candles: readonly Candle[]): void
  redraw(): void
  select(selection: DrawingSelection | undefined): void
  edit(drawingId: string, handleId: string, point: DrawingPoint): void
  setVisible(drawingId: string, visible: boolean): void
  setLocked(drawingId: string, locked: boolean): void
  updateSetting(drawingId: string, key: string, value: string | number | boolean): void
  deleteDrawing(drawingId: string): void
  reset(): void
  restore(): void
  dispose(): void
}

/** Paints canvas-neutral scene commands; strokes apply the resolved line style dash pattern. */
export function paintDrawingCommands(ctx: CanvasRenderingContext2D, commands: ReturnType<typeof buildDrawingScene>['commands']): void {
  for (const command of commands) {
    ctx.save()
    if (command.kind === 'segment') {
      ctx.globalAlpha = command.style.opacity; ctx.strokeStyle = command.style.color; ctx.lineWidth = command.style.lineWidth
      ctx.setLineDash([...drawingLineDashPattern(command.style.lineStyle)])
      ctx.beginPath(); ctx.moveTo(command.x1, command.y1); ctx.lineTo(command.x2, command.y2); ctx.stroke()
    } else if (command.kind === 'rect') {
      ctx.globalAlpha = command.style.opacity; ctx.fillStyle = command.style.color; ctx.fillRect(command.x, command.y, command.width, command.height)
    } else if (command.kind === 'polyline') {
      if (command.points.length >= 2) {
        ctx.globalAlpha = command.style.opacity; ctx.strokeStyle = command.style.color; ctx.lineWidth = command.style.lineWidth; ctx.lineJoin = 'round'
        ctx.setLineDash([...drawingLineDashPattern(command.style.lineStyle)])
        ctx.beginPath(); ctx.moveTo(command.points[0].x, command.points[0].y)
        for (let index = 1; index < command.points.length; index += 1) ctx.lineTo(command.points[index].x, command.points[index].y)
        ctx.stroke()
      }
    } else if (command.kind === 'bar') {
      ctx.globalAlpha = command.opacity; ctx.fillStyle = command.color; ctx.fillRect(command.x, command.y, command.width, command.height)
    } else if (command.kind === 'handle') {
      ctx.globalAlpha = 1; ctx.fillStyle = command.background; ctx.strokeStyle = command.color; ctx.lineWidth = 2
      ctx.beginPath(); ctx.arc(command.x, command.y, DRAWING_HANDLE_DRAW_RADIUS, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
    } else {
      ctx.globalAlpha = 1; ctx.fillStyle = command.color
      ctx.beginPath(); ctx.arc(command.x, command.y, DRAWING_ANCHOR_DRAW_RADIUS, 0, Math.PI * 2); ctx.fill()
    }
    ctx.restore()
  }
}

/** Attaches the chart drawing canvas overlay, pointer/keyboard interaction, persistence and shared analysis sync. */
export function attachChartDrawingRuntime(options: ChartDrawingRuntimeOptions): ChartDrawingRuntime {
  const { instanceId, host, hostElement, overlay } = options
  const session = options.session ?? createChartDrawingSession({ scopeId: instanceId, storage: options.storage === undefined ? defaultDrawingStorage() : options.storage })
  let colors: DrawingThemeColors = options.colors ?? DEFAULT_DRAWING_COLORS
  let candles: readonly Candle[] = options.candles ?? []
  let disposed = false, redrawing = false
  const pointerCleanups = new Set<() => void>()

  const paneElement = (): HTMLElement | null => options.getPaneElement?.() ?? null
  const panePoint = (clientX: number, clientY: number, allowOutside: boolean): { x: number; y: number; point: DrawingPoint } | undefined => {
    const paneRect = paneElement()?.getBoundingClientRect()
    if (!paneRect || paneRect.width <= 0 || paneRect.height <= 0) return undefined
    const x = clientX - paneRect.left, y = clientY - paneRect.top
    if (!allowOutside && (x < 0 || y < 0 || x > paneRect.width || y > paneRect.height)) return undefined
    const point = host.toPoint(x, y)
    return point ? { x, y, point } : undefined
  }

  const redraw = (): void => {
    if (disposed || redrawing) return
    redrawing = true
    try {
      const canvasRect = overlay.getBoundingClientRect()
      const width = Math.max(1, Math.round(canvasRect.width || hostElement.clientWidth || 1)), height = Math.max(1, Math.round(canvasRect.height || hostElement.clientHeight || 1))
      const ratio = typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1
      const bitmapWidth = Math.max(1, Math.round(width * ratio)), bitmapHeight = Math.max(1, Math.round(height * ratio))
      if (overlay.width !== bitmapWidth || overlay.height !== bitmapHeight) { overlay.width = bitmapWidth; overlay.height = bitmapHeight }
      const ctx = overlay.getContext('2d')
      if (!ctx) return
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
      const paneRect = paneElement()?.getBoundingClientRect()
      const offsetX = paneRect ? paneRect.left - canvasRect.left : 0, offsetY = paneRect ? paneRect.top - canvasRect.top : 0
      const paneWidth = paneRect && paneRect.width > 0 ? paneRect.width : width, paneHeight = paneRect && paneRect.height > 0 ? paneRect.height : height
      const state = session.store.state()
      const scene = buildDrawingScene({
        drawings: state.drawings, selection: state.selection, pendingAnchors: session.pendingAnchors(), registry: session.registry,
        colors, host, candles,
      })
      ctx.save()
      ctx.beginPath(); ctx.rect(offsetX, offsetY, paneWidth, paneHeight); ctx.clip()
      ctx.translate(offsetX, offsetY)
      paintDrawingCommands(ctx, scene.commands)
      ctx.restore()
      const summary = summarizeDrawingScene(scene)
      Object.assign(overlay.dataset, {
        drawingReady: 'true', drawingCount: String(state.drawings.length), drawingSelection: state.selection?.drawingId ?? '',
        drawingSelectedHandle: state.selection?.handleId ?? '', drawingActiveTool: state.activeToolId,
        drawingCommands: String(scene.commands.length), drawingSegments: String(summary.segments), drawingRectangles: String(summary.rectangles),
        drawingPolylines: String(summary.polylines), drawingBars: String(summary.bars), drawingHandles: String(summary.handles),
        drawingAnchors: String(summary.anchors), drawingSeries: summary.seriesKeys.join('|'), drawingErrors: String(summary.errors),
      })
      session.reportRenderErrors(scene.errors)
    } finally {
      redrawing = false
    }
  }

  const beginDrag = (drawingId: string, handleId: string): void => {
    let active = true
    const onMove = (event: PointerEvent): void => {
      if (!active) return
      const info = panePoint(event.clientX, event.clientY, true)
      if (!info) return
      session.edit(drawingId, handleId, info.point)
      event.preventDefault()
    }
    const cleanup = (): void => {
      if (!active) return
      active = false; pointerCleanups.delete(cleanup)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', cleanup)
      window.removeEventListener('pointercancel', cleanup)
    }
    pointerCleanups.add(cleanup)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', cleanup)
    window.addEventListener('pointercancel', cleanup)
  }
  const trackEmptyPointer = (downEvent: PointerEvent): void => {
    const startX = downEvent.clientX, startY = downEvent.clientY, pointerId = downEvent.pointerId
    let moved = false
    const onMove = (event: PointerEvent): void => {
      if (event.pointerId === pointerId && (Math.abs(event.clientX - startX) > 4 || Math.abs(event.clientY - startY) > 4)) moved = true
    }
    const cleanup = (): void => {
      pointerCleanups.delete(cleanup)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', cleanup)
      window.removeEventListener('pointercancel', cleanup)
      if (!moved) session.select(undefined)
    }
    pointerCleanups.add(cleanup)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', cleanup)
    window.addEventListener('pointercancel', cleanup)
  }
  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || event.isPrimary === false) return
    const target = event.target as Element | null
    if (!target || (target !== overlay && !(target instanceof Node && hostElement.contains(target)))) return
    if (typeof hostElement.focus === 'function') hostElement.focus({ preventScroll: true })
    const state = session.store.state()
    if (state.activeToolId !== '') {
      event.preventDefault(); event.stopPropagation()
      const info = panePoint(event.clientX, event.clientY, false)
      if (info) session.addAnchor(info.point)
      return
    }
    const info = panePoint(event.clientX, event.clientY, false)
    if (!info) return
    const selected = state.selection ? state.drawings.find((drawing) => drawing.id === state.selection?.drawingId) : undefined
    if (selected && selected.visible && !selected.locked) {
      const handleHit = hitTestDrawingHandle(host, selected, session.registry, info.x, info.y, DEFAULT_HANDLE_RADIUS)
      if (handleHit) {
        event.preventDefault(); event.stopPropagation()
        session.select(handleHit)
        if (handleHit.handleId) beginDrag(handleHit.drawingId, handleHit.handleId)
        return
      }
    }
    const tolerance = priceToleranceForPixels(host, info.x, info.y, DRAWING_HIT_TOLERANCE_PIXELS)
    const hit = hitTestChartContext(host, session.store, info.x, info.y, { tolerance, handleRadius: DEFAULT_HANDLE_RADIUS, candles })
    if (hit) {
      event.preventDefault(); event.stopPropagation()
      session.select(hit)
      return
    }
    trackEmptyPointer(event)
  }
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
    const target = event.target
    if (target instanceof HTMLElement && (target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
    const state = session.store.state(), selectedId = state.selection?.drawingId
    const action = drawingKeyAction(event.key, { activeToolId: state.activeToolId, selectedDrawingId: selectedId })
    if (!action) return
    if (action === 'cancel-tool') session.cancelActiveTool()
    else if (action === 'clear-selection') session.select(undefined)
    else if (selectedId) session.deleteDrawing(selectedId)
    event.preventDefault()
  }
  const syncSession = (): void => {
    const snapshot = session.snapshot()
    setAnalysisDrawingState(instanceId, snapshot.drawings, snapshot.selection, snapshot.activeToolId, snapshot.view)
    overlay.style.pointerEvents = snapshot.activeToolId !== '' ? 'auto' : 'none'
    overlay.style.cursor = snapshot.activeToolId !== '' ? 'crosshair' : ''
    redraw()
  }

  const disposeHost = connectDrawingHost(host, session.store)
  const disposeError = host.onError?.((message) => session.reportError(message))
  const unsubscribeSession = session.subscribe(syncSession)
  const unsubscribeView = options.subscribeView?.(() => redraw())
  let resizeObserver: ResizeObserver | null = null
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => redraw())
    resizeObserver.observe(hostElement)
    const pane = paneElement()
    if (pane) resizeObserver.observe(pane)
  }
  overlay.addEventListener('pointerdown', onPointerDown, true)
  hostElement.addEventListener('pointerdown', onPointerDown, true)
  const keyboardRoot = hostElement.parentElement ?? hostElement
  keyboardRoot.addEventListener('keydown', onKeyDown)
  syncSession()

  const runtime: ChartDrawingRuntime = {
    instanceId, registry: session.registry, store: session.store, session,
    setActiveTool(toolId) { session.setActiveTool(toolId) },
    cancelActiveTool() { session.cancelActiveTool() },
    setColors(next) { colors = next; redraw() },
    setCandles(next) { candles = next; redraw() },
    redraw,
    select(selection) { session.select(selection) },
    edit(drawingId, handleId, point) { session.edit(drawingId, handleId, point) },
    setVisible(drawingId, visible) { session.setVisible(drawingId, visible) },
    setLocked(drawingId, locked) { session.setLocked(drawingId, locked) },
    updateSetting(drawingId, key, value) { session.updateSetting(drawingId, key, value) },
    deleteDrawing(drawingId) { session.deleteDrawing(drawingId) },
    reset() { session.reset() },
    restore() { session.restore() },
    dispose() {
      if (disposed) return
      disposed = true
      for (const cleanup of [...pointerCleanups]) cleanup()
      keyboardRoot.removeEventListener('keydown', onKeyDown)
      overlay.removeEventListener('pointerdown', onPointerDown, true)
      hostElement.removeEventListener('pointerdown', onPointerDown, true)
      unsubscribeView?.()
      resizeObserver?.disconnect()
      unsubscribeSession()
      disposeError?.()
      disposeHost()
      overlay.style.pointerEvents = 'none'
      overlay.style.cursor = ''
      const ctx = overlay.getContext('2d')
      if (ctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, overlay.width, overlay.height) }
      overlay.dataset.drawingReady = 'false'
    },
  }
  return runtime
}
