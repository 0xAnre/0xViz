/** Deterministic Line drawing tool checks: `node tools/drawings/line/line.test.ts`. */
import { DRAWING_RECORD_VERSION, type Drawing, type DrawingPoint, type DrawingTool } from '../../../contracts/index.ts'
import { createWorkspace } from '../../../workspace/core/index.ts'
import { applyWorkspaceDrawings, readWorkspaceDrawings } from '../../../workspace/drawings/index.ts'
import type { ChartDrawingHost } from '../../chart/analysisHost.ts'
import { chartColors } from '../../candlestick/chartModel.ts'
import { connectDrawingHost, createDrawingStore, createDrawingToolRegistry, drawingRenderPlan, hitTestChartPointer, resolveDrawingStyle } from '../index.ts'
import { LINE_DEFAULT_SETTINGS, LINE_TOOL_ID, lineEndpoints, lineHitTest, lineTool } from './index.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (a: unknown, b: unknown, m: string) => check(a === b, `${m} (expected ${String(b)}, got ${String(a)})`)
const same = (a: unknown, b: unknown, m: string) => eq(JSON.stringify(a), JSON.stringify(b), m)
const throws = (action: () => void, m: string) => { let threw = false; try { action() } catch { threw = true } check(threw, m) }

const A: DrawingPoint = { time: 1_700_000_000_000, price: 42_000 }, B: DrawingPoint = { time: 1_700_000_300_000, price: 42_500 }, ANCHORS: readonly DrawingPoint[] = [A, B], BASE = A.time
same(lineTool.identity, { id: 'line', displayName: 'Line', version: '0.1.0', author: '0xViz' }, 'line identity matches the Drawing Tool convention'); eq(LINE_TOOL_ID, 'line', 'line exports its tool ID'); eq(lineTool.anchorCount, 2, 'line needs two anchors'); same(LINE_DEFAULT_SETTINGS, { color: 'var(--chart-drawing)', width: 2, opacity: 1, lineStyle: 'solid' }, 'line defaults use theme-token stroke settings with a solid stroke style')
const drawing = lineTool.create('line-1', ANCHORS)
same(drawing, { id: 'line-1', toolId: 'line', points: ANCHORS, settings: LINE_DEFAULT_SETTINGS, visible: true, locked: false }, 'line creation captures identity, anchors, defaults and flags')
check(drawing.points !== ANCHORS && drawing.points[0] !== A && drawing.settings !== LINE_DEFAULT_SETTINGS, 'line creation owns copied geometry and settings')
same(lineTool.create('line-2', ANCHORS, { color: 'var(--up)', width: 4, opacity: 0.5 }).settings, { color: 'var(--up)', width: 4, opacity: 0.5 }, 'explicit line settings replace defaults')
throws(() => lineTool.create('bad', [A]), 'line rejects wrong anchor counts'); throws(() => lineTool.create('bad', [A, { time: Number.NaN, price: 1 }]), 'line rejects non-finite anchors'); throws(() => lineTool.create('bad', [A, { ...A }]), 'line rejects identical endpoints')
same(lineTool.handles(drawing), [{ id: 'endpoint-a', point: A }, { id: 'endpoint-b', point: B }], 'line exposes endpoint handles in anchor order'); same(lineEndpoints(drawing), { start: A, end: B }, 'line geometry exposes both endpoints'); same(lineTool.handles({ ...drawing, points: [A] }), [], 'malformed line geometry exposes no handles')
check(lineTool.hitTest(drawing, A, 1), 'line endpoint hits within tolerance'); check(lineTool.hitTest(drawing, { time: A.time + 150_000, price: 42_250 }, 1), 'line midpoint hits the interpolated price'); check(lineHitTest(drawing, { time: A.time + 150_000, price: 42_252 }, 2), 'line tolerance is inclusive at the band edge'); check(!lineTool.hitTest(drawing, { time: A.time + 150_000, price: 42_252.01 }, 2), 'line rejects points beyond tolerance')
check(!lineTool.hitTest(drawing, { time: A.time - 1, price: A.price }, 1) && !lineTool.hitTest(drawing, { time: B.time + 1, price: B.price }, 1), 'line rejects points outside the segment time span')
const vertical = lineTool.create('line-vertical', [{ time: A.time, price: 42_000 }, { time: A.time, price: 42_500 }])
check(lineTool.hitTest(vertical, { time: A.time, price: 42_250 }, 1) && !lineTool.hitTest(vertical, { time: A.time + 1, price: 42_250 }, 1), 'vertical line hits only on its time with price tolerance')
check(!lineTool.hitTest(drawing, { time: A.time, price: Number.NaN }, 1) && !lineTool.hitTest({ ...drawing, points: [] }, A, 1), 'line hit test rejects invalid points and malformed geometry')
const edited = lineTool.edit(drawing, 'endpoint-b', { time: B.time, price: 42_800 })
same(lineTool.handles(edited), [{ id: 'endpoint-a', point: A }, { id: 'endpoint-b', point: { time: B.time, price: 42_800 } }], 'line handle edit moves the chosen endpoint'); eq(drawing.points[1].price, 42_500, 'line edit leaves the original drawing unchanged')
check(lineTool.edit(drawing, 'missing', { time: B.time, price: 42_800 }) === drawing && lineTool.edit(drawing, 'endpoint-a', { time: Number.NaN, price: 1 }) === drawing && lineTool.edit(drawing, 'endpoint-a', B) === drawing, 'line ignores unknown handles, invalid points and collapsed endpoints')

const registry = createDrawingToolRegistry([lineTool]), store = createDrawingStore(registry)
let activeTool: DrawingTool | undefined, onHostCreated: ((created: Drawing) => void) | undefined
const host: ChartDrawingHost = {
  toPoint: (x, y) => (y >= 0 ? { time: BASE + Math.round(x * 1000), price: y } : undefined), toPixel: (point) => ({ x: (point.time - BASE) / 1000, y: point.price }),
  onClick: () => () => {}, setActiveTool(tool, onCreated) { activeTool = tool; onHostCreated = onCreated },
}
store.setActiveTool('line'); const created = store.create('line', ANCHORS)
eq(created.id, 'line-1', 'line store creation uses deterministic IDs'); same(store.state().selection, { drawingId: 'line-1' }, 'line creation selects the new drawing'); eq(store.state().activeToolId, 'line', 'line active tool is stored')
const connected = createDrawingStore(registry), dispose = connectDrawingHost(host, connected); connected.setActiveTool('line'); eq(activeTool, lineTool, 'line active tool propagates to the drawing host'); check(onHostCreated, 'drawing host receives the line creation callback')
const hostCreated = onHostCreated; hostCreated(lineTool.create('host-77', ANCHORS))
same(connected.state().drawings.map((item) => [item.id, item.toolId, item.points.length]), [['line-1', 'line', 2]], 'line host anchor completion flows into store creation'); same(connected.state().selection, { drawingId: 'line-1' }, 'line host creation selects the drawing'); dispose(); eq(activeTool, undefined, 'disposing resets the host active tool')

store.select(undefined); same(hitTestChartPointer(host, store, 150, 42_250, { tolerance: 1, handleRadius: 2 }), { drawingId: 'line-1' }, 'line body hit selects behind the pointer')
store.select({ drawingId: 'line-1' }); same(hitTestChartPointer(host, store, 0, 42_000, { tolerance: 1, handleRadius: 2 }), { drawingId: 'line-1', handleId: 'endpoint-a' }, 'selected line handle wins over geometry')
store.setVisible('line-1', false); eq(store.state().drawings[0].visible, false, 'line can be hidden'); const hiddenSnapshot = JSON.stringify(store.state()); store.edit('line-1', 'endpoint-a', { time: A.time, price: 41_000 }); eq(JSON.stringify(store.state()), hiddenSnapshot, 'hidden lines reject geometry edits'); eq(hitTestChartPointer(host, store, 150, 42_250, { tolerance: 1 }), undefined, 'hidden lines are skipped by hit testing')
store.setVisible('line-1', true); store.setLocked('line-1', true); const lockedSnapshot = JSON.stringify(store.state()); store.edit('line-1', 'endpoint-a', { time: A.time, price: 41_000 }); eq(JSON.stringify(store.state()), lockedSnapshot, 'locked lines reject geometry edits'); same(hitTestChartPointer(host, store, 0, 42_000, { tolerance: 1, handleRadius: 2 }), { drawingId: 'line-1' }, 'locked lines remain selectable by geometry without handles')
const themeA = chartColors({ background: '#fdf6e3', foreground: 'oklch(0.27 0.022 55)', mutedForeground: 'oklch(0.47 0.028 60)', up: 'oklch(0.5 0.11 152)', down: 'oklch(0.48 0.185 27.5)', series: ['oklch(0.34 0.04 60)', '#123456', 'oklch(0.55 0.09 50)', 'oklch(0.62 0.11 65)', 'oklch(0.58 0.1 40)'] })
const themeB = chartColors({ background: '#111111', foreground: '#ffffff', mutedForeground: '#aaaaaa', up: '#00ff00', down: '#ff0000' })
const defaultStyle = resolveDrawingStyle(store.state().drawings[0], themeA); eq(defaultStyle.color, themeA.series[0], 'line default token resolves through the active theme palette'); same({ lineWidth: defaultStyle.lineWidth, opacity: defaultStyle.opacity, lineStyle: defaultStyle.lineStyle }, { lineWidth: 2, opacity: 1, lineStyle: 'solid' }, 'line default width, opacity and solid line style resolve')
store.updateSettings('line-1', { color: 'var(--up)', width: 3, opacity: 0.5, lineStyle: 'dotted' }); const styled = resolveDrawingStyle(store.state().drawings[0], themeA); eq(styled.color, themeA.up, 'line settings resolve semantic theme tokens'); check(resolveDrawingStyle(store.state().drawings[0], themeB).color !== styled.color, 'theme switch changes resolved line color'); same({ lineWidth: styled.lineWidth, opacity: styled.opacity, lineStyle: styled.lineStyle }, { lineWidth: 3, opacity: 0.5, lineStyle: 'dotted' }, 'line width, opacity and dotted line style settings resolve')
const legacyStyle = resolveDrawingStyle({ ...store.state().drawings[0], settings: { ...store.state().drawings[0].settings, lineStyle: 'dashed' } }, themeA); eq(legacyStyle.lineStyle, 'solid', 'retired or unknown line styles sanitize to solid'); eq(resolveDrawingStyle({ ...store.state().drawings[0], settings: { color: 'var(--up)' } }, themeA).lineStyle, 'solid', 'drawings without a stored line style fall back to solid')
same(drawingRenderPlan(store.state().drawings, { drawingId: 'line-1' }, registry, themeA).map((item) => [item.drawing.id, item.handles.length]), [['line-1', 0]], 'locked selected line stays painted without handles')
store.setLocked('line-1', false); store.edit('line-1', 'endpoint-b', { time: B.time, price: 42_600 }); eq(store.state().drawings[0].points[1].price, 42_600, 'unlocked line geometry edits commit')
same(drawingRenderPlan(store.state().drawings, { drawingId: 'line-1' }, registry, themeA)[0].handles.map((handle) => handle.id), ['endpoint-a', 'endpoint-b'], 'selected unlocked line exposes endpoint handles')
store.setVisible('line-1', false); same(drawingRenderPlan(store.state().drawings, { drawingId: 'line-1' }, registry, themeA), [], 'hidden line is omitted from the render plan'); store.setVisible('line-1', true)
const persisted = store.persist(store.state().drawings); eq(persisted[0].version, DRAWING_RECORD_VERSION, 'line persistence uses the drawing record version'); eq(persisted[0].settings.lineStyle, 'dotted', 'line style persists with the drawing record'); same(JSON.parse(JSON.stringify(persisted)), persisted, 'persisted line records are plain JSON'); same(store.restore(persisted), store.state().drawings, 'line restore round-trips drawings losslessly')
const workspace = applyWorkspaceDrawings(createWorkspace('ws-line', 'Line Workspace', { keep: true }), 'chart-1', store.state().drawings); same(readWorkspaceDrawings(workspace, 'chart-1'), persisted, 'line drawings persist through Workspace chart scopes'); same(createDrawingStore(registry).hydrate(readWorkspaceDrawings(workspace, 'chart-1')), store.state().drawings, 'line drawings hydrate into a fresh store')
store.select({ drawingId: 'line-1' }); store.delete('line-1'); same(store.state().drawings, [], 'line delete removes the drawing'); eq(store.state().selection, undefined, 'deleting the selected line clears selection')
console.log(`PASS: line drawing tool checks (${checks} assertions)`)
