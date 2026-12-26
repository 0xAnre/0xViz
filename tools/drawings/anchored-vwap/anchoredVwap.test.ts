/** Deterministic anchored VWAP checks: reference fixture anchors, formula alignment, geometry, styles, lifecycle and persistence. */
import { DRAWING_RECORD_VERSION, type AnalysisSettings, type Candle, type Drawing, type DrawingPoint, type DrawingTool, type NumericTolerance } from '../../../contracts/index.ts'
import { createWorkspace } from '../../../workspace/core/index.ts'
import { applyWorkspaceDrawings, readWorkspaceDrawings } from '../../../workspace/drawings/index.ts'
import type { ChartDrawingHost } from '../../chart/analysisHost.ts'
import { chartColors } from '../../candlestick/chartModel.ts'
import { connectDrawingHost, createDrawingStore, createDrawingToolRegistry, drawingRenderPlan } from '../index.ts'
import { ANCHORED_VWAP_DEFAULT_SETTINGS, ANCHORED_VWAP_HANDLE_ID, anchoredVwapOutput, anchoredVwapStyles, anchoredVwapTool, hitTestAnchoredVwap } from './index.ts'
import { ANCHORED_VWAP_FIXTURE as fixture } from './referenceFixture.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => eq(JSON.stringify(actual), JSON.stringify(expected), message)
const throws = (action: () => unknown, message: string): void => { let threw = false; try { action() } catch { threw = true } check(threw, message) }
const within = (actual: number, expected: number, tolerance: NumericTolerance, message: string): number => {
  const error = Math.abs(actual - expected)
  check(error <= tolerance.absolute + tolerance.relative * Math.abs(expected), `${message} (|${actual} - ${expected}| = ${error})`)
  return error
}
const HOUR = 3_600_000, candles = fixture.candles, tolerance = fixture.tolerance
const settings = (extra: AnalysisSettings = {}): AnalysisSettings => ({ ...extra })
const makeCandle = (openTime: number, price: number, volume: number): Candle => ({ openTime, closeTime: openTime + HOUR, venue: 'fixture', symbol: 'BTCUSDT', timeframe: '1h', open: price, high: price, low: price, close: price, volume })

// Reference validation: every anchored case, output series and candle matches the recorded independent two-pass fixture.
let compared = 0, maxError = 0
for (const anchor of fixture.anchors) {
  const output = anchoredVwapOutput({ points: [anchor.point], settings: {} }, candles)
  same(output.series.map((series) => series.key), ['vwap', 'upper', 'lower'], `${anchor.id}: series keys follow Time-Based VWAP outputs`)
  for (const field of ['vwap', 'upper', 'lower'] as const) {
    const points = output.series.find((series) => series.key === field)!.points, expected = anchor.expected[field]
    eq(points.length, expected.length, `${anchor.id} ${field}: output length follows anchored candles`)
    for (let index = 0; index < points.length; index += 1) {
      eq(points[index].time, candles[anchor.startIndex + index].openTime, `${anchor.id} ${field}[${index}]: time is candle openTime`)
      maxError = Math.max(maxError, within(points[index].value, expected[index], tolerance, `${anchor.id} ${field}[${index}] matches reference`))
      compared += 1
    }
  }
}
eq(compared, fixture.anchors.reduce((sum, anchor) => sum + anchor.expected.vwap.length * 3, 0), 'reference comparison covers every anchor, series and candle')
check(maxError <= tolerance.absolute + tolerance.relative * 50_000, `recorded max absolute error ${maxError.toExponential(3)} is within tolerance`)

// Anchor semantics: first candle at or after the anchor timestamp, no calendar resets, multiplier scaling and parameter defaults.
const firstOut = anchoredVwapOutput({ points: [fixture.anchors[0].point], settings: {} }, candles)
const yearOut = anchoredVwapOutput({ points: [fixture.anchors[2].point], settings: {} }, candles)
check(Math.abs(firstOut.series[0].points[8].value - yearOut.series[0].points[0].value) > 1, 'anchored VWAP accumulates across UTC year/month/day boundaries without reset')
same(anchoredVwapOutput({ points: [{ time: 0, price: 1 }], settings: settings({ bandMultiplier: 1 }) }, candles).series[0].points, firstOut.series[0].points, 'anchors before the first candle start at the first candle')
same(anchoredVwapOutput({ points: [fixture.anchors[1].point], settings: settings({ bandMultiplier: 1, showBands: false }) }, candles).series[0].points, anchoredVwapOutput({ points: [fixture.anchors[1].point], settings: settings({}) }, candles).series[0].points, 'omitted multiplier defaults to 1 and showBands false keeps VWAP output identical at the mid anchor')
const doubled = anchoredVwapOutput({ points: [fixture.anchors[0].point], settings: settings({ bandMultiplier: 2 }) }, candles)
for (const index of [1, 3, 10]) {
  const width = firstOut.series[1].points[index].value - firstOut.series[0].points[index].value
  within(doubled.series[1].points[index].value - doubled.series[0].points[index].value, 2 * width, tolerance, `multiplier 2 doubles upper width at ${index}`)
  within(doubled.series[0].points[index].value - doubled.series[2].points[index].value, 2 * width, tolerance, `multiplier 2 doubles lower width at ${index}`)
}

// Warm-up, zero-volume, sorting/deduplication and rejected malformed inputs.
{
  const t0 = 1704067200000, drawing = { points: [{ time: t0, price: 100 }], settings: {} }
  eq(anchoredVwapOutput(drawing, []).series[0].points.length, 0, 'empty candle history emits no points')
  eq(anchoredVwapOutput(drawing, [makeCandle(t0, 100, 0)]).series[0].points.length, 0, 'zero cumulative anchored volume emits no point')
  const valid = anchoredVwapOutput(drawing, [makeCandle(t0 - HOUR, 90, 99), makeCandle(t0, 100, 0), makeCandle(t0 + HOUR, 110, 5), makeCandle(t0 + 2 * HOUR, 130, 0)])
  same(valid.series[0].points.map((point) => point.time), [t0 + HOUR, t0 + 2 * HOUR], 'anchor excludes earlier candles and zero-volume prefix; first positive volume is first valid output')
  within(valid.series[0].points[0].value, 110, tolerance, 'first positive anchored volume equals the first typical price')
  within(valid.series[0].points[1].value, 110, tolerance, 'zero-volume candle after positive volume emits unchanged VWAP')
  const duplicate = anchoredVwapOutput(drawing, [makeCandle(t0 + 2 * HOUR, 130, 5), makeCandle(t0, 100, 2), makeCandle(t0, 90, 6)])
  same(duplicate.series[0].points, anchoredVwapOutput(drawing, [makeCandle(t0, 90, 6), makeCandle(t0 + 2 * HOUR, 130, 5)]).series[0].points, 'out-of-order input sorts by openTime and duplicate timestamps keep the last candle')
  throws(() => anchoredVwapOutput({ points: [], settings: {} }, candles), 'missing anchor is rejected')
  throws(() => anchoredVwapOutput({ points: [{ time: Number.NaN, price: 1 }], settings: {} }, candles), 'non-finite anchor time is rejected')
  throws(() => anchoredVwapOutput({ points: [{ time: 1, price: Number.POSITIVE_INFINITY }], settings: {} }, candles), 'non-finite anchor price is rejected')
  throws(() => anchoredVwapOutput({ points: [fixture.anchors[0].point], settings: settings({ bandMultiplier: -1 }) }, candles), 'negative band multiplier is rejected')
  throws(() => anchoredVwapOutput({ points: [fixture.anchors[0].point], settings: settings({ bandMultiplier: 'bad' }) }, candles), 'non-numeric band multiplier is rejected')
  throws(() => anchoredVwapOutput({ points: [fixture.anchors[0].point], settings: {} }, [makeCandle(1, 100, -1)]), 'negative candle volume is rejected')
  throws(() => anchoredVwapOutput({ points: [fixture.anchors[0].point], settings: {} }, [makeCandle(1, Number.NaN, 1)]), 'non-finite candle price is rejected')
}

// Drawing Tool Contract hooks, geometry hit tests and theme-aware line/band styles.
const anchorPoint: DrawingPoint = fixture.anchors[1].point
same(anchoredVwapTool.identity, { id: 'anchored-vwap', displayName: 'Anchored VWAP', version: '0.1.0', author: '0xViz' }, 'exposes module identity')
eq(anchoredVwapTool.anchorCount, 1, 'declares one anchor point')
same(anchoredVwapTool.defaultSettings, ANCHORED_VWAP_DEFAULT_SETTINGS, 'default settings seed theme tokens, band multiplier and showBands')
const created = anchoredVwapTool.create('anchored-vwap-1', [anchorPoint])
same(created, { id: 'anchored-vwap-1', toolId: 'anchored-vwap', points: [anchorPoint], settings: ANCHORED_VWAP_DEFAULT_SETTINGS, visible: true, locked: false }, 'create captures anchor, contract defaults and flags')
check(created.points[0] !== anchorPoint && created.settings !== ANCHORED_VWAP_DEFAULT_SETTINGS, 'created drawing owns independent geometry and settings')
same(anchoredVwapTool.handles(created), [{ id: ANCHORED_VWAP_HANDLE_ID, point: anchorPoint }], 'exposes the editable anchor handle')
const movedPoint: DrawingPoint = { time: fixture.anchors[2].point.time, price: 45200 }, moved = anchoredVwapTool.edit(created, ANCHORED_VWAP_HANDLE_ID, movedPoint)
same(moved.points, [movedPoint], 'editing the anchor handle moves the anchor')
same(moved.settings, created.settings, 'anchor edit preserves settings and flags')
eq(anchoredVwapTool.edit(created, 'missing', movedPoint), created, 'unknown handles return the drawing unchanged')
eq(anchoredVwapTool.edit(created, ANCHORED_VWAP_HANDLE_ID, { time: Number.NaN, price: 1 }), created, 'non-finite handle edits are ignored')
check(anchoredVwapTool.hitTest(created, { time: anchorPoint.time + 1000, price: anchorPoint.price + 5 }, 10), 'contract hit test accepts anchor-price proximity at or after the anchor')
check(!anchoredVwapTool.hitTest(created, { time: anchorPoint.time - 1000, price: anchorPoint.price }, 10), 'contract hit test rejects points before the anchor')
check(!anchoredVwapTool.hitTest(created, { time: anchorPoint.time, price: anchorPoint.price + 50 }, 10), 'contract hit test rejects points outside price tolerance')
const midOutput = anchoredVwapOutput(created, candles)
check(hitTestAnchoredVwap(created, candles, { time: midOutput.series[0].points[1].time, price: midOutput.series[0].points[1].value + 1 }, 2), 'geometry hit test selects the VWAP line near a computed point')
check(hitTestAnchoredVwap(created, candles, { time: midOutput.series[1].points[2].time, price: midOutput.series[1].points[2].value }, 0.5), 'geometry hit test selects the upper band')
check(hitTestAnchoredVwap(created, candles, { time: midOutput.series[2].points[2].time, price: midOutput.series[2].points[2].value }, 0.5), 'geometry hit test selects the lower band')
check(!hitTestAnchoredVwap(created, candles, { time: midOutput.series[0].points[1].time, price: midOutput.series[0].points[1].value + 100 }, 2), 'geometry hit test rejects points away from line and bands')
check(!hitTestAnchoredVwap(created, candles, { time: anchorPoint.time - 1, price: midOutput.series[0].points[0].value }, 100), 'geometry hit test rejects points before the anchor')
const hiddenBandDrawing = { ...created, settings: settings({ showBands: false }) }
check(hitTestAnchoredVwap(hiddenBandDrawing, candles, { time: midOutput.series[0].points[2].time, price: midOutput.series[0].points[2].value }, 0.5), 'geometry hit test keeps the VWAP line hit-testable when bands are hidden')
check(!hitTestAnchoredVwap(hiddenBandDrawing, candles, { time: midOutput.series[1].points[2].time, price: midOutput.series[1].points[2].value }, 0.5), 'geometry hit test rejects the hidden upper band')
check(!hitTestAnchoredVwap(hiddenBandDrawing, candles, { time: midOutput.series[2].points[2].time, price: midOutput.series[2].points[2].value }, 0.5), 'geometry hit test rejects the hidden lower band')
const singleCandle = [candles[4]], singleOutput = anchoredVwapOutput(created, singleCandle)
eq(singleOutput.series[0].points.length, 1, 'single positive-volume candle emits one anchored reference point')
check(!hitTestAnchoredVwap(created, singleCandle, { time: singleOutput.series[0].points[0].time, price: singleOutput.series[0].points[0].value }, 1), 'unrendered single-point anchored output is not hit-testable')
const themeA = chartColors({ background: '#fdf6e3', foreground: 'oklch(0.27 0.022 55)', mutedForeground: 'oklch(0.47 0.028 60)', up: 'oklch(0.5 0.11 152)', down: 'oklch(0.48 0.185 27.5)', series: ['oklch(0.34 0.04 60)', '#123456', 'oklch(0.55 0.09 50)', 'oklch(0.62 0.11 65)', 'oklch(0.58 0.1 40)'] })
const themeB = chartColors({ background: '#111111', foreground: '#ffffff', mutedForeground: '#aaaaaa', up: '#00ff00', down: '#ff0000' })
const styleA = anchoredVwapStyles(created, themeA), styleB = anchoredVwapStyles(created, themeB)
same({ color: styleA.line.color, lineWidth: styleA.line.lineWidth, opacity: styleA.line.opacity }, { color: themeA.series[0], lineWidth: 2, opacity: 1 }, 'default line resolves --chart-drawing to the active series palette')
check(styleA.bands?.color === themeA.series[1] && styleA.bands.opacity === 0.25, 'default band resolves --chart-accent and bandOpacity')
check(styleA.line.color !== styleB.line.color && styleA.bands?.color !== styleB.bands?.color, 'theme switch changes resolved line and band colors')
const customStyle = anchoredVwapStyles({ ...created, settings: { color: 'var(--up)', bandColor: '#123456', opacity: 0.5, bandOpacity: 2, width: 99, showBands: false } }, themeA)
same({ color: customStyle.line.color, lineWidth: customStyle.line.lineWidth, opacity: customStyle.line.opacity }, { color: themeA.up, lineWidth: 2, opacity: 0.5 }, 'semantic token, width fallback and opacity settings resolve')
eq(customStyle.bands, undefined, 'showBands false omits the band style')
const rawBand = anchoredVwapStyles({ ...created, settings: { bandColor: '#abcdef', bandOpacity: -1, showBands: true } }, themeA)
same({ color: rawBand.bands?.color, opacity: rawBand.bands?.opacity }, { color: '#abcdef', opacity: 0 }, 'raw band color is preserved and band opacity clamps to 0')

// Lifecycle store, selection/edit guards, drawing render plan, persistence and workspace hooks.
const registry = createDrawingToolRegistry([anchoredVwapTool])
eq(registry.tools[0], anchoredVwapTool, 'registry installs the anchored VWAP tool')
const store = createDrawingStore(registry), first = store.create('anchored-vwap', [anchorPoint])
same(first, { id: 'anchored-vwap-1', toolId: 'anchored-vwap', points: [anchorPoint], settings: ANCHORED_VWAP_DEFAULT_SETTINGS, visible: true, locked: false }, 'store creation uses deterministic IDs, cloned geometry and defaults')
same(store.state().selection, { drawingId: 'anchored-vwap-1' }, 'creation selects the anchored VWAP drawing')
const beforeEdit = anchoredVwapOutput(store.state().drawings[0], candles).series[0].points[1].value
store.edit('anchored-vwap-1', ANCHORED_VWAP_HANDLE_ID, movedPoint)
eq(store.state().drawings[0].points[0].time, movedPoint.time, 'lifecycle edit moves the anchor through the tool contract')
check(anchoredVwapOutput(store.state().drawings[0], candles).series[0].points[0].value !== beforeEdit, 'anchor edit recomputes the anchored VWAP series')
store.updateSettings('anchored-vwap-1', { ...ANCHORED_VWAP_DEFAULT_SETTINGS, bandMultiplier: 2 })
eq(store.state().drawings[0].settings.bandMultiplier, 2, 'settings update stores the anchored VWAP band multiplier')
store.setVisible('anchored-vwap-1', false)
const hiddenSnapshot = JSON.stringify(store.state()); store.edit('anchored-vwap-1', ANCHORED_VWAP_HANDLE_ID, anchorPoint)
eq(JSON.stringify(store.state()), hiddenSnapshot, 'hidden drawings reject anchor edits')
store.setVisible('anchored-vwap-1', true); store.setLocked('anchored-vwap-1', true)
const lockedSnapshot = JSON.stringify(store.state()); store.edit('anchored-vwap-1', ANCHORED_VWAP_HANDLE_ID, anchorPoint)
eq(JSON.stringify(store.state()), lockedSnapshot, 'locked drawings reject anchor edits')
eq(drawingRenderPlan(store.state().drawings, { drawingId: 'anchored-vwap-1' }, registry, themeA)[0].handles.length, 0, 'locked selected drawing exposes no edit handles')
store.setLocked('anchored-vwap-1', false)
eq(drawingRenderPlan(store.state().drawings, { drawingId: 'anchored-vwap-1' }, registry, themeA)[0].handles.length, 1, 'unlocked selected drawing exposes the anchor handle')
store.updateSettings('anchored-vwap-1', ANCHORED_VWAP_DEFAULT_SETTINGS)
const persisted = store.persist(store.state().drawings)
eq(persisted[0].version, DRAWING_RECORD_VERSION, 'persisted record carries DrawingRecord version')
same(JSON.parse(JSON.stringify(persisted)), persisted, 'persisted anchored VWAP records are plain JSON')
same(store.restore(persisted), store.state().drawings, 'restore round-trips anchored VWAP drawings losslessly')
same(createDrawingStore(registry).hydrate(persisted), store.state().drawings, 'hydrate restores persisted anchored VWAP drawings')
const workspace = applyWorkspaceDrawings(createWorkspace('anchored-vwap-ws', 'Anchored VWAP', {}), 'chart-1', store.state().drawings)
same(readWorkspaceDrawings(workspace, 'chart-1'), persisted, 'workspace persistence hooks round-trip anchored VWAP records')
store.delete('anchored-vwap-1')
eq(store.state().drawings.length, 0, 'delete removes the anchored VWAP drawing'); eq(store.state().selection, undefined, 'delete clears selection')

// Chart drawing host binding: active tool propagation and creation into the store lifecycle.
let activeTool: DrawingTool | undefined, createdHandler: ((drawing: Drawing) => void) | undefined
const host: ChartDrawingHost = {
  toPoint: (x, y) => (y >= 0 ? { time: Math.round(x * 1000), price: y } : undefined), toPixel: (point) => ({ x: point.time / 1000, y: point.price }), onClick: () => () => {},
  setActiveTool(tool, onCreated) { activeTool = tool; createdHandler = onCreated },
}
const hostStore = createDrawingStore(registry), disposeHost = connectDrawingHost(host, hostStore)
hostStore.setActiveTool('anchored-vwap')
eq(activeTool, anchoredVwapTool, 'active tool propagates to the chart drawing host')
check(createdHandler !== undefined, 'host creation callback is bound'); if (createdHandler) createdHandler(anchoredVwapTool.create('host-1', [anchorPoint]))
same(hostStore.state().drawings, [first], 'chart host creation flows into the anchored VWAP store lifecycle')
disposeHost(); eq(activeTool, undefined, 'disposing the host connection resets the active drawing tool')
console.log(`PASS: anchored VWAP drawing checks (${checks} assertions)`)
