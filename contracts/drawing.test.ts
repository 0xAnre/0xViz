// Deterministic Drawing Tool Contract checks: lifecycle, interaction hooks and persistence serialization.
import type {
  Drawing, DrawingOperations, DrawingPoint, DrawingRecord, DrawingSelection, DrawingTool,
} from './index.ts'
import { DRAWING_RECORD_VERSION } from './index.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)

const identity = { id: 'line', displayName: 'Line', version: '0.1.0', author: '0xViz' }
const defaults = { color: 'var(--chart-drawing)', width: 2 }
const anchors: readonly DrawingPoint[] = [
  { time: 1_700_000_000_000, price: 42_000 },
  { time: 1_700_000_300_000, price: 42_500 },
]
const tool: DrawingTool = {
  identity, anchorCount: 2, defaultSettings: defaults,
  create(id, points, settings) { return { id, toolId: identity.id, points, settings: settings ?? defaults, visible: true, locked: false } },
  handles: (drawing) => drawing.points.map((point, index) => ({ id: `point-${index}`, point })),
  hitTest: (drawing, point, tolerance) => drawing.points.some((anchor) => Math.abs(anchor.price - point.price) <= tolerance),
  edit(drawing, handleId, point) {
    const index = Number(handleId.slice('point-'.length))
    return { ...drawing, points: drawing.points.map((anchor, current) => (current === index ? point : anchor)) }
  },
}
const created = tool.create('drawing-1', anchors)
same(created, { id: 'drawing-1', toolId: 'line', points: anchors, settings: defaults, visible: true, locked: false }, 'creation captures identity, anchors, settings and flags')
same(tool.handles(created), [{ id: 'point-0', point: anchors[0] }, { id: 'point-1', point: anchors[1] }], 'tool exposes editable handles')
check(tool.hitTest(created, { time: anchors[0].time, price: 42_001 }, 2), 'hit test accepts a point within tolerance')
check(!tool.hitTest(created, { time: anchors[0].time, price: 42_100 }, 2), 'hit test rejects a point outside tolerance')
const moved = tool.edit(created, 'point-1', { time: anchors[1].time, price: 42_600 })
equal(moved.points[1].price, 42_600, 'editing moves the dragged handle geometry')

let drawings: readonly Drawing[] = [created]
let selection: DrawingSelection | undefined
const patch = (drawingId: string, change: Partial<Drawing>): void => { drawings = drawings.map((drawing) => (drawing.id === drawingId ? { ...drawing, ...change } : drawing)) }
const operations: DrawingOperations = {
  create(toolId, points, settings) { const drawing = tool.create('drawing-2', points, settings); drawings = [...drawings, { ...drawing, toolId }]; return drawing },
  select: (next) => { selection = next },
  edit: (drawingId, handleId, point) => { drawings = drawings.map((drawing) => (drawing.id === drawingId ? tool.edit(drawing, handleId, point) : drawing)) },
  setVisible: (drawingId, visible) => patch(drawingId, { visible }),
  setLocked: (drawingId, locked) => patch(drawingId, { locked }),
  updateSettings: (drawingId, settings) => patch(drawingId, { settings }),
  delete: (drawingId) => { drawings = drawings.filter((drawing) => drawing.id !== drawingId) },
  persist: (list) => list.map((drawing): DrawingRecord => ({ version: DRAWING_RECORD_VERSION, ...drawing })),
  restore(records) {
    return records.map(({ version, ...drawing }) => { check(version === DRAWING_RECORD_VERSION, 'restore accepts the current drawing record version'); return drawing })
  },
}
operations.select({ drawingId: 'drawing-1' })
same(selection, { drawingId: 'drawing-1' }, 'selection records the selected drawing')
operations.select({ drawingId: 'drawing-1', handleId: 'point-1' })
equal(selection?.handleId, 'point-1', 'selection can track an active edit handle')
operations.edit('drawing-1', 'point-1', { time: anchors[1].time, price: 42_600 })
equal(drawings[0].points[1].price, 42_600, 'lifecycle edit updates drawing geometry')
operations.setVisible('drawing-1', false)
equal(drawings[0].visible, false, 'visibility hides a drawing without deleting it')
operations.setLocked('drawing-1', true)
equal(drawings[0].locked, true, 'locking marks the drawing locked')
operations.updateSettings('drawing-1', { color: 'var(--chart-accent)', width: 3 })
equal(drawings[0].settings.width, 3, 'settings update replaces drawing settings')
const persisted = operations.persist(drawings)
equal(persisted[0].version, DRAWING_RECORD_VERSION, 'persisted record carries the format version')
same(JSON.parse(JSON.stringify(persisted)), persisted, 'drawing records serialize as plain JSON without loss')
same(operations.restore(persisted), drawings, 'drawing persistence restores records losslessly')
const extra = operations.create('line', anchors)
equal(extra.id, 'drawing-2', 'creation adds a drawing instance')
operations.delete('drawing-2')
equal(drawings.length, 1, 'deletion removes the drawing')

console.log(`PASS: drawing contract checks (${checks} assertions)`)
