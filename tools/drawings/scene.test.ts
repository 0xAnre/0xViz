/** Deterministic drawing scene/settings checks: geometry, outputs, styles, hit-testing and malformed isolation. */
import type { Drawing, DrawingPoint } from '../../contracts/index.ts'
import type { ChartDrawingHost } from '../chart/analysisHost.ts'
import { chartColors } from '../candlestick/chartModel.ts'
import { anchoredVwapTool } from './anchored-vwap/index.ts'
import { ANCHORED_VWAP_FIXTURE } from './anchored-vwap/referenceFixture.ts'
import { fixedRangeVolumeProfileTool } from './fixed-range-volume-profile/index.ts'
import { FRVP_FIXTURE } from './fixed-range-volume-profile/referenceFixture.ts'
import { lineTool } from './line/index.ts'
import { rectangleTool } from './rectangle/index.ts'
import {
  DRAWING_COLOR_TOKENS, buildDrawingScene, createDrawingStore, createDrawingToolRegistry, drawingSettingControls, hitTestChartContext,
  hitTestDrawingGeometry, summarizeDrawingScene, type DrawingSceneCommand,
} from './index.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (actual: unknown, expected: unknown, message: string) => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string) => eq(JSON.stringify(actual), JSON.stringify(expected), message)
const approx = (actual: number, expected: number, message: string) => check(Math.abs(actual - expected) < 1e-6, `${message} (expected ~${expected}, got ${actual})`)

const HOUR = 3_600_000, BASE = 1_704_067_200_000
const registry = createDrawingToolRegistry([lineTool, rectangleTool, anchoredVwapTool, fixedRangeVolumeProfileTool])
const colors = chartColors({
  background: '#fdf6e3', foreground: 'oklch(0.27 0.022 55)', mutedForeground: 'oklch(0.47 0.028 60)', up: 'oklch(0.5 0.11 152)', down: 'oklch(0.48 0.185 27.5)',
  series: ['oklch(0.34 0.04 60)', '#123456', 'oklch(0.55 0.09 50)', 'oklch(0.62 0.11 65)', 'oklch(0.58 0.1 40)'],
})
function makeHost(timeStart: number, timeSpan: number, low: number, high: number, width = 1000, height = 400): ChartDrawingHost {
  return {
    toPoint: (x, y) => ({ time: timeStart + Math.round((x / width) * timeSpan), price: high - (y / height) * (high - low) }),
    toPixel: (point) => ({ x: ((point.time - timeStart) / timeSpan) * width, y: ((high - point.price) / (high - low)) * height }),
    onClick: () => () => {}, setActiveTool() {},
  }
}

// Generic setting control metadata derived from supported setting keys.
check(DRAWING_COLOR_TOKENS.includes('var(--chart-drawing)') && DRAWING_COLOR_TOKENS.includes('var(--up)') && DRAWING_COLOR_TOKENS.includes('var(--chart-5)'), 'drawing color palette exposes theme tokens')
const lineControls = drawingSettingControls('line', lineTool.defaultSettings)
same(lineControls.map((control) => [control.key, control.kind, control.value]), [['color', 'color', 'var(--chart-drawing)'], ['width', 'select', 2], ['lineStyle', 'select', 'solid'], ['opacity', 'number', 1]], 'line controls expose color, width, line style and opacity defaults')
check(lineControls[0].options?.some((option) => option.value === 'var(--chart-drawing)' && option.label === 'chart-drawing') ?? false, 'color controls label theme tokens')
check(lineControls[1].options?.map((option) => option.value).join(',') === '1,2,3,4', 'width control offers 1-4 px')
same(lineControls[2].options, [{ label: 'Solid', value: 'solid' }, { label: 'Dotted', value: 'dotted' }], 'line style control offers solid and dotted options')
eq(drawingSettingControls('line', { ...lineTool.defaultSettings, lineStyle: 'dashed' })[2].value, 'solid', 'unknown line styles sanitize to solid in the control')
eq(drawingSettingControls('line', { color: 'var(--up)', width: 2, opacity: 1 })[2].value, 'solid', 'missing line styles fall back to solid in the control')
const rectangleControls = drawingSettingControls('rectangle', rectangleTool.defaultSettings)
same(rectangleControls.map((control) => [control.key, control.value]), [['color', 'var(--chart-2)'], ['opacity', 0.25]], 'rectangle controls omit line width and keep fill opacity')
const avwapControls = drawingSettingControls('anchored-vwap', { ...anchoredVwapTool.defaultSettings, color: '#123456', width: 99 })
check(avwapControls.map((control) => control.key).join(',') === 'color,width,opacity,bandColor,bandOpacity,bandMultiplier,showBands', 'anchored controls cover line, bands and multiplier keys')
check(avwapControls[0].options?.some((option) => option.value === '#123456') ?? false, 'custom color values remain selectable')
eq(avwapControls[1].value, 2, 'out-of-range width falls back safely')
same(avwapControls.find((control) => control.key === 'showBands'), { key: 'showBands', label: 'Show bands', kind: 'boolean', value: true }, 'band toggle renders as a boolean control')
const frvpControls = drawingSettingControls('fixed-range-volume-profile', fixedRangeVolumeProfileTool.defaultSettings)
same(frvpControls.map((control) => control.key), ['color', 'valueAreaColor', 'pocColor', 'levelColor', 'width', 'opacity', 'buckets', 'valueAreaPercent'], 'profile controls cover bar, value area, POC, levels and bucket settings')
same(drawingSettingControls('unknown-tool', { custom: 'value' }), [], 'unknown setting keys are omitted from generic controls')

// Line and rectangle scene geometry, styles, handles, visibility and pending anchors.
const lineHost = makeHost(BASE, 1000, 40_000, 46_000)
const A: DrawingPoint = { time: BASE, price: 42_000 }, B: DrawingPoint = { time: BASE + 1000, price: 44_000 }
const lineDrawing = lineTool.create('line-1', [A, B])
const lineScene = buildDrawingScene({ drawings: [lineDrawing], selection: { drawingId: 'line-1' }, registry, colors, host: lineHost })
const segment = lineScene.commands.find((command): command is Extract<DrawingSceneCommand, { kind: 'segment' }> => command.kind === 'segment')
check(segment, 'line produces a segment command')
approx(segment.x1, 0, 'line start maps to x'); approx(segment.y1, (4000 / 6000) * 400, 'line start maps to y')
approx(segment.x2, 1000, 'line end maps to x'); approx(segment.y2, (2000 / 6000) * 400, 'line end maps to y')
eq(segment.style.color, colors.series[0], 'line default token resolves through the theme palette')
same({ lineWidth: segment.style.lineWidth, opacity: segment.style.opacity, lineStyle: segment.style.lineStyle }, { lineWidth: 2, opacity: 1, lineStyle: 'solid' }, 'line style resolves width, opacity and the solid default')
const dottedLine = lineTool.create('line-dotted', [A, B], { ...lineTool.defaultSettings, lineStyle: 'dotted' })
const dottedSegment = buildDrawingScene({ drawings: [dottedLine], registry, colors, host: lineHost }).commands.find((command): command is Extract<DrawingSceneCommand, { kind: 'segment' }> => command.kind === 'segment')
check(dottedSegment?.style.lineStyle === 'dotted', 'dotted line settings carry through the segment scene style')
const lineSummary = summarizeDrawingScene(lineScene)
same({ segments: lineSummary.segments, handles: lineSummary.handles, errors: lineSummary.errors, seriesKeys: lineSummary.seriesKeys }, { segments: 1, handles: 2, errors: 0, seriesKeys: [] }, 'selected visible line renders segment and two handles')
const handleCommand = lineScene.commands.find((command) => command.kind === 'handle')
check(handleCommand?.kind === 'handle' && handleCommand.drawingId === 'line-1' && handleCommand.background === colors.background, 'handles use the theme background fill')
eq(summarizeDrawingScene(buildDrawingScene({ drawings: [lineDrawing], registry, colors, host: lineHost })).handles, 0, 'unselected drawings expose no handles')
eq(summarizeDrawingScene(buildDrawingScene({ drawings: [lineDrawing], selection: { drawingId: 'line-1' }, registry, colors, host: lineHost, pendingAnchors: [A] })).anchors, 1, 'pending anchor previews render an anchor marker')
eq(summarizeDrawingScene(buildDrawingScene({ drawings: [{ ...lineDrawing, locked: true }], selection: { drawingId: 'line-1' }, registry, colors, host: lineHost })).handles, 0, 'locked selected drawings hide handles')
same(buildDrawingScene({ drawings: [{ ...lineDrawing, visible: false }], selection: { drawingId: 'line-1' }, registry, colors, host: lineHost }).commands, [], 'hidden drawings are skipped')
same(buildDrawingScene({ drawings: [{ ...lineDrawing, points: [A] }], registry, colors, host: lineHost }), { commands: [], errors: [] }, 'malformed line geometry is skipped without an error')
const rectDrawing = rectangleTool.create('rectangle-1', [{ time: BASE, price: 42_000 }, { time: BASE + 1000, price: 45_000 }])
const rectScene = buildDrawingScene({ drawings: [rectDrawing], selection: { drawingId: 'rectangle-1' }, registry, colors, host: lineHost })
const rectCommand = rectScene.commands.find((command): command is Extract<DrawingSceneCommand, { kind: 'rect' }> => command.kind === 'rect')
check(rectCommand, 'rectangle produces a fill rectangle command')
approx(rectCommand.x, 0, 'rectangle x starts at left bound'); approx(rectCommand.y, (1000 / 6000) * 400, 'rectangle y starts at top bound')
approx(rectCommand.width, 1000, 'rectangle width spans time bounds'); approx(rectCommand.height, (3000 / 6000) * 400, 'rectangle height spans price bounds')
eq(rectCommand.style.color, colors.series[1], 'rectangle default token resolves to the second palette entry')
eq(rectCommand.style.opacity, 0.25, 'rectangle fill opacity resolves')
eq(rectCommand.style.lineStyle, 'solid', 'rectangle fill keeps the default solid scene style without stroke settings')
const rectSummary = summarizeDrawingScene(rectScene)
same({ rectangles: rectSummary.rectangles, handles: rectSummary.handles }, { rectangles: 1, handles: 4 }, 'selected rectangle renders fill and four corner handles')
same(buildDrawingScene({ drawings: [{ ...rectDrawing, points: [{ ...A }, { ...A }] }], registry, colors, host: lineHost }).errors, [], 'degenerate rectangle geometry skips without crashing')

// Anchored output overlay polylines, styles, handles and error isolation.
const vwapCase = ANCHORED_VWAP_FIXTURE.anchors[0], vwapCandles = ANCHORED_VWAP_FIXTURE.candles
const vwapStart = Math.min(vwapCase.point.time, vwapCandles[0].openTime) - HOUR, vwapHost = makeHost(vwapStart, 24 * HOUR, 41_000, 46_000)
const vwapDrawing = anchoredVwapTool.create('anchored-vwap-1', [vwapCase.point])
const vwapScene = buildDrawingScene({ drawings: [vwapDrawing], selection: { drawingId: 'anchored-vwap-1' }, registry, colors, host: vwapHost, candles: vwapCandles })
const vwapSummary = summarizeDrawingScene(vwapScene)
same({ polylines: vwapSummary.polylines, seriesKeys: vwapSummary.seriesKeys, handles: vwapSummary.handles, errors: vwapSummary.errors }, { polylines: 3, seriesKeys: ['vwap', 'upper', 'lower'], handles: 1, errors: 0 }, 'anchored output renders vwap and both band overlays plus anchor handle')
const polylines = vwapScene.commands.filter((command): command is Extract<DrawingSceneCommand, { kind: 'polyline' }> => command.kind === 'polyline')
check(polylines.every((line) => line.points.length === vwapCase.expected.vwap.length), 'overlay polylines map every computed output point')
eq(polylines.find((line) => line.seriesKey === 'vwap')?.style.color, colors.series[0], 'anchored line style resolves through the theme palette')
check(polylines.every((line) => line.style.lineStyle === 'solid'), 'anchored overlay polylines keep the solid line style default')
eq(polylines.find((line) => line.seriesKey === 'upper')?.style.color, colors.series[1], 'anchored band style resolves to the accent palette entry')
eq(polylines.find((line) => line.seriesKey === 'upper')?.style.opacity, 0.25, 'anchored band opacity resolves')
const vwapNoBands = anchoredVwapTool.create('anchored-vwap-2', [vwapCase.point], { ...anchoredVwapTool.defaultSettings, showBands: false })
same(summarizeDrawingScene(buildDrawingScene({ drawings: [vwapNoBands], registry, colors, host: vwapHost, candles: vwapCandles })).seriesKeys, ['vwap'], 'disabling bands keeps only the vwap overlay')
const badVwap: Drawing = { ...vwapDrawing, id: 'bad-vwap', settings: { ...vwapDrawing.settings, bandMultiplier: -1 } }
const mixed = buildDrawingScene({ drawings: [badVwap, lineDrawing], registry, colors, host: vwapHost, candles: vwapCandles })
check(mixed.errors.length === 1 && mixed.errors[0].drawingId === 'bad-vwap' && mixed.errors[0].message.includes('bandMultiplier'), 'malformed anchored settings report an isolated error')
eq(summarizeDrawingScene(mixed).segments, 1, 'sibling line still renders beside a malformed anchored drawing')
const malformedVwap = buildDrawingScene({ drawings: [{ ...vwapDrawing, points: [] }], registry, colors, host: vwapHost, candles: vwapCandles })
check(malformedVwap.errors.length === 1 && malformedVwap.commands.length === 0, 'incomplete anchored geometry reports an error instead of throwing')
const expectedTime = vwapCandles[5].openTime, expectedVwap = vwapCase.expected.vwap[5]
check(hitTestDrawingGeometry(vwapDrawing, registry, { time: expectedTime, price: expectedVwap }, 0.01, vwapCandles), 'anchored hit test uses the computed output line')
check(!hitTestDrawingGeometry(vwapDrawing, registry, { time: expectedTime, price: expectedVwap + 200 }, 0.01, vwapCandles), 'anchored hit test rejects points away from the output line')
check(hitTestDrawingGeometry(vwapDrawing, registry, { time: vwapCase.point.time, price: vwapCase.point.price }, 1), 'anchored contract hit test still covers the anchor without candle context')
check(!hitTestDrawingGeometry({ ...vwapDrawing, visible: false }, registry, { time: expectedTime, price: expectedVwap }, 0.01, vwapCandles), 'hidden anchored drawings are skipped by hit testing')
const coarseVwapPoint: DrawingPoint = { time: vwapCandles[1].openTime, price: vwapCase.point.price }
check(Math.abs(vwapCase.expected.vwap[1] - vwapCase.point.price) > 1, 'fixture anchor price lies away from the computed VWAP for the coarse-miss case')
check(hitTestDrawingGeometry(vwapDrawing, registry, coarseVwapPoint, 0), 'anchored contract hit test accepts the coarse anchor band without candle context')
check(!hitTestDrawingGeometry(vwapDrawing, registry, coarseVwapPoint, 0, vwapCandles), 'candle-context anchored hit test rejects coarse contract-band misses')
const hiddenUp = { time: vwapCandles[2].openTime, price: vwapCase.expected.upper[2] }, hiddenDown = { time: vwapCandles[2].openTime, price: vwapCase.expected.lower[2] }, visibleLine = { time: vwapCandles[2].openTime, price: vwapCase.expected.vwap[2] }
check(hitTestDrawingGeometry(vwapDrawing, registry, hiddenUp, 0.01, vwapCandles), 'visible anchored upper bands remain hit-testable')
check(hitTestDrawingGeometry(vwapDrawing, registry, hiddenDown, 0.01, vwapCandles), 'visible anchored lower bands remain hit-testable')
check(!hitTestDrawingGeometry(vwapNoBands, registry, hiddenUp, 0.01, vwapCandles), 'hidden anchored upper bands are not hit-testable')
check(!hitTestDrawingGeometry(vwapNoBands, registry, hiddenDown, 0.01, vwapCandles), 'hidden anchored lower bands are not hit-testable')
check(hitTestDrawingGeometry(vwapNoBands, registry, visibleLine, 0.01, vwapCandles), 'anchored VWAP line remains hit-testable when bands are hidden')
const zeroVwapCandles = vwapCandles.map((candle) => ({ ...candle, volume: 0 }))
check(!hitTestDrawingGeometry(vwapDrawing, registry, coarseVwapPoint, 0, zeroVwapCandles), 'zero-volume anchored outputs are unrendered and not hit-testable')
check(!hitTestDrawingGeometry(vwapDrawing, registry, { time: vwapCase.point.time, price: vwapCase.point.price }, 0, []), 'empty candle context leaves unrendered anchored drawings unselectable')
check(hitTestDrawingGeometry(lineDrawing, registry, { time: BASE + 500, price: 43_000 }, 1, vwapCandles), 'line geometry hit testing is preserved with candle context')

// Fixed range profile bars, levels, styles, handles and error isolation.
const frvpCase = FRVP_FIXTURE.cases[0], frvpCandles = FRVP_FIXTURE.candles
const frvpHost = makeHost(frvpCase.fromTime, frvpCase.toTime - frvpCase.fromTime, 41_800, 45_300)
const frvpDrawing = fixedRangeVolumeProfileTool.create('fixed-range-volume-profile-1', [
  { time: frvpCase.fromTime, price: 41_900 }, { time: frvpCase.toTime, price: 45_200 },
])
const frvpScene = buildDrawingScene({ drawings: [frvpDrawing], selection: { drawingId: 'fixed-range-volume-profile-1' }, registry, colors, host: frvpHost, candles: frvpCandles })
const frvpSummary = summarizeDrawingScene(frvpScene)
same({ bars: frvpSummary.bars, segments: frvpSummary.segments, handles: frvpSummary.handles, errors: frvpSummary.errors }, { bars: 24, segments: 3, handles: 2, errors: 0 }, 'profile renders 24 bucket bars, three POC/VAH/VAL levels and two range handles')
const bars = frvpScene.commands.filter((command): command is Extract<DrawingSceneCommand, { kind: 'bar' }> => command.kind === 'bar')
check(bars.some((bar) => bar.color === colors.up) && bars.some((bar) => bar.color === colors.series[0]) && bars.some((bar) => bar.color === colors.series[1]), 'profile bars resolve POC, value-area and base theme tokens')
eq(bars[0].opacity, 0.6, 'profile bar opacity resolves')
approx(bars[0].y, ((45_300 - Math.min(45_200, 41_900 + frvpCase.expected.bucketSize)) / (45_300 - 41_800)) * 400, 'bucket top maps from high price')
check(bars[0].width > 0 && bars[0].height > 0, 'profile buckets paint positive area')
const levels = frvpScene.commands.filter((command): command is Extract<DrawingSceneCommand, { kind: 'segment' }> => command.kind === 'segment')
check(levels.some((level) => level.style.color === colors.up) && levels.filter((level) => level.style.color === colors.text).length === 2, 'POC and VAH/VAL levels resolve theme styles')
check(levels.every((level) => level.style.lineStyle === 'solid'), 'profile level segments keep the solid line style default')
const badFrvp: Drawing = { ...frvpDrawing, id: 'bad-frvp', settings: { ...frvpDrawing.settings, buckets: 0 } }
const mixedFrvp = buildDrawingScene({ drawings: [badFrvp, lineDrawing], registry, colors, host: frvpHost, candles: frvpCandles })
check(mixedFrvp.errors.length === 1 && mixedFrvp.errors[0].drawingId === 'bad-frvp' && mixedFrvp.errors[0].message.includes('buckets'), 'malformed profile settings report an isolated error')
eq(summarizeDrawingScene(mixedFrvp).segments, 1, 'sibling line renders beside a malformed profile')
const collapsedFrvp = buildDrawingScene({ drawings: [{ ...frvpDrawing, points: [{ time: BASE, price: 100 }, { time: BASE, price: 200 }] }], registry, colors, host: frvpHost, candles: frvpCandles })
check(collapsedFrvp.errors.length === 1 && collapsedFrvp.errors[0].message.includes('positive time'), 'collapsed profile range reports an error without crashing')
check(hitTestDrawingGeometry(frvpDrawing, registry, { time: frvpCase.fromTime + 6 * HOUR, price: 43_000 }, 0.01, frvpCandles), 'profile hit test covers the computed range and price span')
check(!hitTestDrawingGeometry(frvpDrawing, registry, { time: frvpCase.fromTime - HOUR, price: 43_000 }, 0.01, frvpCandles), 'profile hit test rejects times outside the anchor range')
check(hitTestDrawingGeometry(frvpDrawing, registry, { time: frvpCase.fromTime, price: 45_100 }, 1), 'profile contract hit test covers the anchor band without candle context')
const coarseFrvp = fixedRangeVolumeProfileTool.create('frvp-coarse', [
  { time: frvpCase.fromTime, price: frvpCase.expected.lowPrice - 1_000 }, { time: frvpCase.toTime, price: frvpCase.expected.highPrice + 1_000 },
])
const coarseFrvpPoint: DrawingPoint = { time: frvpCase.fromTime + 6 * HOUR, price: frvpCase.expected.lowPrice - 500 }
check(hitTestDrawingGeometry(coarseFrvp, registry, coarseFrvpPoint, 0), 'profile contract band covers points without candle context')
check(!hitTestDrawingGeometry(coarseFrvp, registry, coarseFrvpPoint, 0, frvpCandles), 'candle-context profile hit test rejects anchor-band points outside the computed profile price span')
check(!hitTestDrawingGeometry({ ...frvpDrawing, visible: false }, registry, { time: frvpCase.fromTime + 6 * HOUR, price: 43_000 }, 0.01, frvpCandles), 'hidden profiles are skipped by candle-context hit testing')
const zeroFrvpCandles = frvpCandles.map((candle) => ({ ...candle, volume: 0 }))
check(!hitTestDrawingGeometry(frvpDrawing, registry, { time: frvpCase.fromTime + 6 * HOUR, price: 43_000 }, 1, zeroFrvpCandles), 'zero-volume profiles are unrendered and not hit-testable')
check(!hitTestDrawingGeometry(frvpDrawing, registry, { time: frvpCase.fromTime + 6 * HOUR, price: 43_000 }, 1, []), 'empty candle context leaves unrendered profiles unselectable')

// Context pointer hit testing: selected handles win, then topmost visible geometry; hidden layers skipped.
const store = createDrawingStore(registry)
store.setActiveTool('line'); store.create('line', [A, B])
same(hitTestChartContext(lineHost, store, 0, (4000 / 6000) * 400, { tolerance: 1, handleRadius: 4 }), { drawingId: 'line-1', handleId: 'endpoint-a' }, 'selected line handle wins over geometry')
store.select(undefined)
same(hitTestChartContext(lineHost, store, 500, ((46_000 - 43_000) / 6000) * 400, { tolerance: 1 }), { drawingId: 'line-1' }, 'topmost visible drawing wins geometry hit testing')
store.setVisible('line-1', false)
eq(hitTestChartContext(lineHost, store, 500, ((46_000 - 43_000) / 6000) * 400, { tolerance: 1 }), undefined, 'hidden drawings do not hit test')
const vwapStore = createDrawingStore(registry)
vwapStore.create('anchored-vwap', [vwapCase.point])
const vwapPixel = vwapHost.toPixel({ time: expectedTime, price: expectedVwap })!
check(vwapPixel !== undefined, 'fake host maps anchored output pixel')
same(hitTestChartContext(vwapHost, vwapStore, vwapPixel.x, vwapPixel.y, { tolerance: 1, candles: vwapCandles }), { drawingId: 'anchored-vwap-1' }, 'context pointer hit test uses anchored output geometry')
const coarseVwapStore = createDrawingStore(registry)
coarseVwapStore.create('anchored-vwap', [vwapCase.point])
const coarsePixel = vwapHost.toPixel(coarseVwapPoint)!
eq(hitTestChartContext(vwapHost, coarseVwapStore, coarsePixel.x, coarsePixel.y, { tolerance: 0, candles: vwapCandles }), undefined, 'context pointer hit test rejects coarse contract-band misses')
const hiddenBandStore = createDrawingStore(registry)
hiddenBandStore.create('anchored-vwap', [vwapCase.point], { ...anchoredVwapTool.defaultSettings, showBands: false })
const hiddenUpPixel = vwapHost.toPixel(hiddenUp)!
eq(hitTestChartContext(vwapHost, hiddenBandStore, hiddenUpPixel.x, hiddenUpPixel.y, { tolerance: 0.01, candles: vwapCandles }), undefined, 'context pointer hit test rejects hidden band geometry')
console.log(`PASS: drawing scene and settings checks (${checks} assertions)`)
