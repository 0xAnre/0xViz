/** Deterministic chart drawing runtime checks: registration, store loop, persistence, host/analysis integration and boundaries. */
// @ts-ignore project test harness lacks @types/node declarations
import { readFileSync } from 'node:fs'
import type { Drawing, DrawingPoint, DrawingTool } from '../../contracts/index.ts'
import { MODULE_METADATA } from '../../app/modules.ts'
import type { ChartDrawingHost } from './analysisHost.ts'
import { attachAnalysisLayer, chartAnalysisState, setAnalysisDrawingState } from './analysisHost.ts'
import { CHART_ANALYSIS_MODULES } from './analysisModules.ts'
import { analysisMenuOptions, type ChartLayerSeries } from './chartHost.ts'
import {
  DEFAULT_DRAWING_COLORS, DRAWING_STATUS_LABELS, createChartDrawingSession, drawingKeyAction, drawingStorageKey, paintDrawingCommands,
  priceToleranceForPixels, type DrawingKeyValueStorage,
} from './drawingRuntime.ts'
import { buildDrawingScene, connectDrawingHost, createDrawingToolRegistry } from '../drawings/index.ts'
import { lineTool } from '../drawings/line/index.ts'
import { rectangleTool } from '../drawings/rectangle/index.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (actual: unknown, expected: unknown, message: string) => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string) => eq(JSON.stringify(actual), JSON.stringify(expected), message)

interface MemoryStorage extends DrawingKeyValueStorage {
  readonly map: Map<string, string>
  failReads: boolean; failWrites: boolean; failRemoves: boolean
}
function memoryStorage(): MemoryStorage {
  const map = new Map<string, string>()
  const storage: MemoryStorage = {
    map, failReads: false, failWrites: false, failRemoves: false,
    getItem(key) { if (storage.failReads) throw new Error('read failed'); return map.get(key) ?? null },
    setItem(key, value) { if (storage.failWrites) throw new Error('write failed'); map.set(key, value) },
    removeItem(key) { if (storage.failRemoves) throw new Error('remove failed'); map.delete(key) },
  }
  return storage
}

// Registration and menu options preserve INT-3A indicator integration.
same(CHART_ANALYSIS_MODULES.drawingTools.map((tool) => tool.identity.id), ['line', 'rectangle', 'anchored-vwap', 'fixed-range-volume-profile'], 'all four drawing tools register in metadata order')
same(CHART_ANALYSIS_MODULES.indicators.map((indicator) => indicator.identity.id), ['cvd', 'ema', 'order-book-imbalance', 'rolling-vwap', 'rolling-vwap-distance', 'rsi', 'time-based-vwap'], 'drawing registration preserves all seven indicators')
const toolOptions = analysisMenuOptions('drawing-tool', MODULE_METADATA, CHART_ANALYSIS_MODULES, true)
check(toolOptions.length === 4 && toolOptions.every((option) => !option.disabled && option.reason === undefined), 'Tools menu enables all four implemented drawing tools when chart data is ready')
check(toolOptions.every((option) => MODULE_METADATA.some((record) => record.type === 'drawing-tool' && record.id === option.id && record.displayName === option.label)), 'drawing options derive labels from registry metadata')
check(analysisMenuOptions('drawing-tool', MODULE_METADATA, CHART_ANALYSIS_MODULES, false).every((option) => option.disabled && option.reason === 'Select Exchange, Symbol and Timeframe first.'), 'Tools menu stays disabled until chart data selection is complete')
const indicatorOptions = analysisMenuOptions('indicator', MODULE_METADATA, CHART_ANALYSIS_MODULES, true)
check(indicatorOptions.length === 7 && indicatorOptions.every((option) => !option.disabled), 'Indicators menu still enables all seven installed indicators')
same(DRAWING_STATUS_LABELS, { idle: 'Idle', drawing: 'Drawing', ready: 'Ready', error: 'Error' }, 'drawing status labels cover every state')

// Lifecycle: tool activation, one-anchor and two-anchor creation, selection, persistence and restore across sessions.
const storage = memoryStorage(), scope = 'chart-a', storageKey = drawingStorageKey(scope)
const T0 = 1_704_067_200_000, p1: DrawingPoint = { time: T0, price: 42_000 }, p2: DrawingPoint = { time: T0 + 60_000, price: 42_500 }, p3: DrawingPoint = { time: T0 + 120_000, price: 43_000 }
const session = createChartDrawingSession({ scopeId: scope, storage })
same(session.snapshot(), { drawings: [], selection: undefined, activeToolId: '', pendingAnchors: [], view: { status: 'idle', message: '', pendingAnchors: 0, persisted: 0 } }, 'session starts empty and idle')
session.setActiveTool('line')
check(session.activeToolId() === 'line' && session.snapshot().view.status === 'drawing' && session.snapshot().view.message.includes('2 anchors'), 'activating a tool sets drawing state and anchor prompt')
const firstAnchor = session.addAnchor(p1)
check(firstAnchor?.complete === false && session.pendingAnchors().length === 1 && session.snapshot().view.pendingAnchors === 1, 'first anchor is pending and counted in status')
check(session.snapshot().view.message.includes('1 more anchor'), 'pending prompt counts remaining anchors')
const secondAnchor = session.addAnchor(p2)
check(secondAnchor?.complete === true && secondAnchor.drawing?.id === 'line-1', 'second anchor completes line creation with deterministic id')
eq(session.activeToolId(), '', 'completed creation clears the active tool')
same(session.snapshot().selection, { drawingId: 'line-1' }, 'creation selects the new drawing')
eq(session.snapshot().view.status, 'ready', 'creation reports ready status')
check(session.snapshot().view.message.includes('Created Line (line-1)'), 'creation status names the created drawing')
eq(session.snapshot().view.persisted, 1, 'store listener persists each creation as a versioned record')
session.setActiveTool('rectangle'); session.addAnchor(p2); session.addAnchor(p3)
session.setActiveTool('anchored-vwap'); const avwapStep = session.addAnchor(p1)
session.setActiveTool('fixed-range-volume-profile'); session.addAnchor(p1); session.addAnchor(p3)
same(session.snapshot().drawings.map((drawing) => drawing.id), ['line-1', 'rectangle-1', 'anchored-vwap-1', 'fixed-range-volume-profile-1'], 'all four tools create drawings through one session')
check(avwapStep?.complete === true && session.activeToolId() === '', 'one-anchor tool completes on the first anchor')
const saved = session.persist()
eq(saved.length, 4, 'persist returns all drawing records')
check(saved.every((record) => record.version === 1) && JSON.stringify(JSON.parse(JSON.stringify(saved))) === JSON.stringify(saved), 'persisted records are versioned plain JSON')
eq(JSON.parse(storage.map.get(storageKey) ?? '[]').length, 4, 'storage scope contains the persisted drawings')
const reloaded = createChartDrawingSession({ scopeId: scope, storage })
same(reloaded.snapshot().drawings, session.snapshot().drawings, 'reload restores all drawings losslessly from chart scope storage')
eq(reloaded.snapshot().view.status, 'ready', 'restored session reports ready status')
check(reloaded.snapshot().view.message.includes('Restored 4 saved drawing(s)'), 'restore status counts saved drawings')
eq(reloaded.snapshot().view.persisted, 4, 'restore reports persisted count')
eq(reloaded.snapshot().selection, undefined, 'restore does not invent a selection')

// Selection, visibility, lock, settings merge, geometry edit, delete and reset controls.
reloaded.select({ drawingId: 'line-1' })
same(reloaded.snapshot().selection, { drawingId: 'line-1' }, 'drawing selection updates snapshot')
reloaded.updateSetting('line-1', 'color', 'var(--up)')
same(reloaded.snapshot().drawings.find((drawing) => drawing.id === 'line-1')?.settings, { color: 'var(--up)', width: 2, opacity: 1, lineStyle: 'solid' }, 'settings edit merges one key while preserving other settings')
reloaded.setVisible('line-1', false)
eq(reloaded.snapshot().drawings.find((drawing) => drawing.id === 'line-1')?.visible, false, 'visibility toggle hides a drawing')
const hiddenSnapshot = JSON.stringify(reloaded.snapshot().drawings)
reloaded.edit('line-1', 'endpoint-b', { time: p3.time, price: 43_500 })
eq(JSON.stringify(reloaded.snapshot().drawings), hiddenSnapshot, 'hidden drawings reject geometry edits')
reloaded.setVisible('line-1', true); reloaded.setLocked('line-1', true)
eq(reloaded.snapshot().drawings.find((drawing) => drawing.id === 'line-1')?.locked, true, 'lock toggle marks a drawing locked')
const lockedSnapshot = JSON.stringify(reloaded.snapshot().drawings)
reloaded.edit('line-1', 'endpoint-b', { time: p3.time, price: 43_500 })
eq(JSON.stringify(reloaded.snapshot().drawings), lockedSnapshot, 'locked drawings reject geometry edits')
reloaded.updateSetting('line-1', 'opacity', 0.5)
eq(reloaded.snapshot().drawings.find((drawing) => drawing.id === 'line-1')?.settings.opacity, 0.5, 'locked drawings still allow settings updates')
reloaded.setLocked('line-1', false); reloaded.edit('line-1', 'endpoint-b', { time: p3.time, price: 43_500 })
eq(reloaded.snapshot().drawings.find((drawing) => drawing.id === 'line-1')?.points[1].price, 43_500, 'unlocked drawings accept handle edits')
reloaded.deleteDrawing('line-1')
eq(reloaded.snapshot().drawings.length, 3, 'delete removes one drawing')
eq(reloaded.snapshot().selection, undefined, 'deleting the selected drawing clears selection')
eq(JSON.parse(storage.map.get(storageKey) ?? '[]').length, 3, 'deletion persists the reduced drawing set')
reloaded.select({ drawingId: 'rectangle-1' }); reloaded.deleteSelected()
eq(reloaded.snapshot().drawings.length, 2, 'deleteSelected removes the selected drawing')
reloaded.reset()
eq(reloaded.snapshot().drawings.length, 0, 'reset clears chart drawings')
eq(reloaded.snapshot().selection, undefined, 'reset clears selection')
eq(reloaded.activeToolId(), '', 'reset clears the active tool')
eq(reloaded.snapshot().view.status, 'idle', 'reset returns status to idle')
check(reloaded.snapshot().view.message.includes('Drawings cleared.'), 'reset reports cleared status')
eq(reloaded.snapshot().view.persisted, 0, 'reset clears persisted count')
eq(storage.getItem(storageKey), null, 'reset removes the chart scope storage key')

// Malformed persisted data, missing/invalid anchors and unknown tools stay isolated without crashing the chart.
const malformedStorage = memoryStorage()
malformedStorage.map.set(drawingStorageKey('malformed-records'), JSON.stringify([
  saved[0], { ...saved[0], version: 99 }, { ...saved[0], id: '' }, { ...saved[0], points: [{ time: Number.NaN, price: 1 }] }, { ...saved[0], settings: { constructor: 'forbidden' } }, saved[0],
]))
const malformedRecords = createChartDrawingSession({ scopeId: 'malformed-records', storage: malformedStorage })
same(malformedRecords.snapshot().drawings.map((drawing) => drawing.id), ['line-1'], 'malformed, unknown-version and duplicate records are dropped on restore')
const brokenStorage = memoryStorage(); brokenStorage.map.set(drawingStorageKey('broken-json'), '{broken')
const brokenSession = createChartDrawingSession({ scopeId: 'broken-json', storage: brokenStorage })
check(brokenSession.snapshot().view.status === 'error' && brokenSession.snapshot().view.message.includes('could not be restored'), 'broken stored JSON reports an error without throwing')
eq(brokenSession.snapshot().drawings.length, 0, 'broken stored JSON restores an empty drawing set')
brokenSession.setActiveTool('line'); brokenSession.addAnchor(p1); brokenSession.addAnchor(p2)
eq(brokenSession.snapshot().drawings.length, 1, 'chart drawing continues working after a restore error')
const errorSession = createChartDrawingSession({ scopeId: 'errors', storage: memoryStorage() })
errorSession.setActiveTool('line'); errorSession.addAnchor(p1)
const invalidLine = errorSession.addAnchor({ ...p1 })
check(invalidLine?.complete === true && invalidLine.drawing === undefined && errorSession.snapshot().drawings.length === 0, 'malformed line anchors do not create a drawing')
check(errorSession.snapshot().view.status === 'error' && errorSession.snapshot().view.message.includes('distinct'), 'malformed creation reports an isolated error')
eq(errorSession.activeToolId(), 'line', 'active tool remains armed for retry after an error')
errorSession.addAnchor(p1); const retried = errorSession.addAnchor(p2)
check(retried?.drawing?.id === 'line-1' && errorSession.snapshot().view.status === 'ready', 'retry after a malformed attempt succeeds and clears the error')
errorSession.setActiveTool('rectangle')
const nonFinite = errorSession.addAnchor({ time: Number.NaN, price: 1 })
check(nonFinite?.complete === false && errorSession.snapshot().view.message.includes('finite') && errorSession.snapshot().drawings.length === 1, 'non-finite anchors report an error and leave sibling drawings intact')
errorSession.cancelActiveTool(); eq(errorSession.activeToolId(), '', 'cancel clears the active tool')
eq(errorSession.createDrawing('missing-tool', [p1]), undefined, 'unknown drawing tools cannot create drawings')
check(errorSession.snapshot().view.status === 'error' && errorSession.snapshot().view.message.includes('not installed'), 'unknown tool reports an isolated error')
const readFailureStorage = memoryStorage(); readFailureStorage.failReads = true
const readFailure = createChartDrawingSession({ scopeId: 'read-fail', storage: readFailureStorage })
check(readFailure.snapshot().view.status === 'error' && readFailure.snapshot().drawings.length === 0, 'storage read failure reports an error with an empty store')
readFailureStorage.failReads = false; commitLine(readFailure)
function commitLine(target: ReturnType<typeof createChartDrawingSession>): void {
  target.setActiveTool('line'); target.addAnchor(p1); target.addAnchor(p2)
  eq(target.snapshot().drawings.length, 1, 'session recovers after storage read failure')
}
const writeFailureStorage = memoryStorage(); writeFailureStorage.failWrites = true
const writeFailure = createChartDrawingSession({ scopeId: 'write-fail', storage: writeFailureStorage })
writeFailure.setActiveTool('line'); writeFailure.addAnchor(p1); const savedInMemory = writeFailure.addAnchor(p2)
check(savedInMemory?.drawing?.id === 'line-1' && writeFailure.snapshot().drawings.length === 1, 'save failure still keeps the drawing in memory')
check(writeFailure.snapshot().view.status === 'error' && writeFailure.snapshot().view.message.includes('could not be saved'), 'save failure stays visible as a status error')
writeFailureStorage.failWrites = false; writeFailure.setVisible('line-1', false)
eq(writeFailure.snapshot().view.status, 'ready', 'a later successful save clears the save error')
const removeFailureStorage = memoryStorage(); removeFailureStorage.failRemoves = true
const removeFailure = createChartDrawingSession({ scopeId: 'remove-fail', storage: removeFailureStorage }); commitLine(removeFailure)
removeFailure.reset()
check(removeFailure.snapshot().view.status === 'error' && removeFailure.snapshot().view.message.includes('could not be cleared'), 'reset storage failure reports an error instead of throwing')

// Host connection, anchor creation flow, shared analysis sync, keyboard actions and pixel tolerance.
let activeTool: DrawingTool | undefined, createdHandler: ((drawing: Drawing) => void) | undefined
const host: ChartDrawingHost = {
  toPoint: (x, y) => ({ time: T0 + Math.round(x * 1000), price: y }),
  toPixel: (point) => ({ x: (point.time - T0) / 1000, y: point.price }), onClick: () => () => {},
  setActiveTool(tool, onCreated) { activeTool = tool; createdHandler = onCreated },
}
const hostSession = createChartDrawingSession({ scopeId: 'host-sync', storage: memoryStorage() })
const disposeHost = connectDrawingHost(host, hostSession.store)
hostSession.setActiveTool('line')
check(activeTool !== undefined && activeTool.identity.id === 'line', 'active tool propagates through connectDrawingHost')
check(createdHandler, 'host creation callback is bound')
createdHandler!({ id: 'host-99', toolId: 'line', points: [p1, p2], settings: { color: '#123456', width: 3, opacity: 1 }, visible: true, locked: false })
same(hostSession.snapshot().drawings.map((drawing) => [drawing.id, drawing.toolId]), [['line-1', 'line']], 'host completion flows into store lifecycle with deterministic id')
same(hostSession.snapshot().selection, { drawingId: 'line-1' }, 'host completion selects the stored drawing')
disposeHost(); hostSession.cancelActiveTool()
eq(activeTool, undefined, 'disposing resets the host active tool')
const syncId = 'drawing-sync-test', layer: ChartLayerSeries = {
  attachment: { id: 'ema-1', moduleId: 'ema', placement: 'overlay', settings: { period: 13 }, visible: true },
  descriptors: [{ key: 'value', label: 'EMA', kind: 'line' }], series: [{ key: 'value', points: [{ time: T0, value: 42_000 }] }],
}
attachAnalysisLayer(syncId, layer)
const snap = hostSession.snapshot()
setAnalysisDrawingState(syncId, snap.drawings, snap.selection, snap.activeToolId, snap.view)
const synced = chartAnalysisState(syncId)
same(synced.drawings, snap.drawings, 'drawing snapshot mirrors into shared analysis state')
same(synced.selection, snap.selection, 'drawing selection mirrors into shared analysis state')
same(synced.drawingView, snap.view, 'drawing status view mirrors into shared analysis state')
eq(synced.activeDrawingToolId, snap.activeToolId, 'drawing active tool mirrors into shared analysis state')
eq(synced.layers.length, 1, 'drawing sync preserves existing indicator layers')
eq(synced.layers[0], layer, 'drawing sync leaves indicator layer instances untouched')
eq(drawingKeyAction('Escape', { activeToolId: 'line', selectedDrawingId: 'line-1' }), 'cancel-tool', 'Escape cancels active tool before selection')
eq(drawingKeyAction('Escape', { activeToolId: '', selectedDrawingId: 'line-1' }), 'clear-selection', 'Escape clears selection when no tool is active')
eq(drawingKeyAction('Escape', { activeToolId: '' }), undefined, 'Escape with nothing active is a no-op')
eq(drawingKeyAction('Delete', { activeToolId: '', selectedDrawingId: 'line-1' }), 'delete-selection', 'Delete targets the selected drawing')
eq(drawingKeyAction('Backspace', { activeToolId: '' }), undefined, 'Backspace without selection is a no-op')
eq(drawingKeyAction('Enter', { activeToolId: 'line', selectedDrawingId: 'line-1' }), undefined, 'unrelated keys do not act on drawings')
hostSession.select({ drawingId: 'line-1' }); hostSession.deleteSelected()
eq(hostSession.snapshot().drawings.length, 0, 'deleteSelected removes the selected drawing')
const priceHost = { toPoint: (_x: number, y: number) => ({ time: T0, price: 1000 - y * 10 }) }
eq(priceToleranceForPixels(priceHost, 0, 10, 6), 60, 'pixel hit tolerance converts to price units from the host scale')

// Canvas painting applies resolved line style dash patterns while solid strokes and fills stay undashed.
function fakeCanvasContext() {
  const dashes: number[][] = [], strokes: { style: string; width: number; dash: number[] }[] = []
  let currentDash: number[] = []
  const ctx = {
    globalAlpha: 1, strokeStyle: '', fillStyle: '', lineWidth: 1, lineJoin: 'miter',
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {}, fillRect() {},
    setLineDash(segments: number[]) { currentDash = [...segments]; dashes.push(currentDash) },
    stroke() { strokes.push({ style: String(ctx.strokeStyle), width: ctx.lineWidth, dash: [...currentDash] }) },
  }
  return { ctx, dashes, strokes }
}
const paintHost = { toPoint: () => ({ time: T0, price: 0 }), toPixel: (point: DrawingPoint) => ({ x: (point.time - T0) / 1000, y: 42_500 - point.price }) }
const paintRegistry = createDrawingToolRegistry([lineTool, rectangleTool])
const paintScene = buildDrawingScene({
  drawings: [
    lineTool.create('line-dotted', [p1, p2], { color: '#ffffff', width: 2, opacity: 1, lineStyle: 'dotted' }),
    lineTool.create('line-solid', [p1, p2]), rectangleTool.create('rectangle-solid', [p1, p2]),
  ],
  registry: paintRegistry, colors: DEFAULT_DRAWING_COLORS, host: paintHost,
})
const painted = fakeCanvasContext()
paintDrawingCommands(painted.ctx as unknown as CanvasRenderingContext2D, paintScene.commands)
same(painted.dashes, [[2, 3], []], 'dotted line strokes use the [2, 3] dash pattern while solid lines stay undashed')
same(painted.strokes.map((stroke) => stroke.dash), [[2, 3], []], 'painted strokes apply the dash pattern for dotted lines only')
eq(painted.strokes.length, 2, 'two line strokes paint while the rectangle fills without extra stroke calls')
const polylineScene = [
  { kind: 'polyline' as const, drawingId: 'p-dotted', seriesKey: 'vwap', points: [{ x: 0, y: 0 }, { x: 10, y: 10 }], style: { color: '#ffffff', lineWidth: 2, opacity: 1, lineStyle: 'dotted' as const } },
  { kind: 'polyline' as const, drawingId: 'p-solid', seriesKey: 'vwap', points: [{ x: 0, y: 0 }, { x: 10, y: 10 }], style: { color: '#ffffff', lineWidth: 2, opacity: 1, lineStyle: 'solid' as const } },
]
const paintedPolylines = fakeCanvasContext()
paintDrawingCommands(paintedPolylines.ctx as unknown as CanvasRenderingContext2D, polylineScene)
same(paintedPolylines.strokes.map((stroke) => stroke.dash), [[2, 3], []], 'polyline strokes honor resolved dotted and solid line styles')

// Boundary checks: lazy library loading, no direct WebSocket, generic host/UI, expected integration hooks.
const runtimeSource = readFileSync(new URL('./drawingRuntime.ts', import.meta.url), 'utf8')
check(!/(?:from|import\()\s*['"](?:lightweight-charts|ccxt)/.test(runtimeSource), 'drawing runtime has no static chart-library or CCXT import')
check(!/\bWebSocket\b/.test(runtimeSource), 'drawing runtime opens no direct WebSocket')
check(runtimeSource.includes('connectDrawingHost(') && runtimeSource.includes('buildDrawingScene(') && runtimeSource.includes('hitTestChartContext(') && runtimeSource.includes('setAnalysisDrawingState('), 'drawing runtime reuses drawing host, scene renderer, hit testing and analysis sync')
check(runtimeSource.includes('addEventListener(\'pointerdown\'') && runtimeSource.includes('addEventListener(\'keydown\'') && runtimeSource.includes('ResizeObserver') && runtimeSource.includes('DRAWING_STORAGE_PREFIX'), 'drawing runtime wires pointer, keyboard, resize and scoped persistence boundaries')
const analysisHostSource = readFileSync(new URL('./analysisHost.ts', import.meta.url), 'utf8')
check(analysisHostSource.includes('setAnalysisDrawingState(') && analysisHostSource.includes('onError(listener)') && analysisHostSource.includes('Drawing creation failed.'), 'analysis host exposes drawing sync and isolated creation errors')
check(!/\b(?:ema|rsi|vwap|liquidation)\b/i.test(analysisHostSource), 'analysis host stays feature-agnostic after drawing integration')
console.log(`PASS: chart drawing runtime checks (${checks} assertions)`)
