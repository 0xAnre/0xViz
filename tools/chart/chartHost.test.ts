/** Deterministic chart analysis host checks: menu state, panes, series mapping, drawing hooks, theme tokens and boundaries. */
// @ts-ignore project test harness lacks @types/node declarations
import { readFileSync } from 'node:fs'
import type { DrawingTool, Indicator, LayerAttachment, ModuleMetadata } from '../../contracts/index.ts'
import { chartColors, cssColorToRgb } from '../candlestick/chartModel.ts'
import { analysisMenuOptions, appendDrawingAnchor, chartMenuAvailability, editDrawingHandle, hitTestDrawings, indicatorDefaultSettings, movePaneLayer, orderedPaneSlots, paneIndexFor, seriesForDescriptor, subscribeChartViewRedraw, toAnalysisChartData, type ChartLayerSeries } from './chartHost.ts'
import { CHART_ANALYSIS_MODULES } from './analysisModules.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (a: unknown, b: unknown, m: string) => check(a === b, `${m} (expected ${String(b)}, got ${String(a)})`)
const same = (a: unknown, b: unknown, m: string) => eq(JSON.stringify(a), JSON.stringify(b), m)
same(chartMenuAvailability({ connector: false, instrument: false, timeframe: false }), { exchange: true, symbol: false, timeframe: false, indicators: false, tools: false }, 'blank chart enables Exchange only')
same(chartMenuAvailability({ connector: true, instrument: false, timeframe: false }), { exchange: true, symbol: true, timeframe: false, indicators: false, tools: false }, 'Exchange enables Symbol'); same(chartMenuAvailability({ connector: true, instrument: true, timeframe: false }), { exchange: true, symbol: true, timeframe: true, indicators: false, tools: false }, 'Symbol enables Timeframe')
same(chartMenuAvailability({ connector: true, instrument: true, timeframe: true }), { exchange: true, symbol: true, timeframe: true, indicators: true, tools: true }, 'Timeframe enables Indicators and Tools')
const identity = (id: string, displayName: string) => ({ id, displayName, version: '0.1.0', author: '0xViz' })
const ema = { identity: identity('ema', 'EMA'), inputs: [], parameters: [{ key: 'period', label: 'Period', type: 'number', defaultValue: 13 }, { key: 'mode', label: 'Mode', type: 'select', defaultValue: 'fast', options: ['fast', 'slow'] }], outputs: [{ key: 'value', label: 'EMA', kind: 'line' }], placement: 'overlay', createCalculation() { throw new Error('unused') } } satisfies Indicator
const drawingTool = {
  identity: identity('line', 'Line'), anchorCount: 2, defaultSettings: { color: 'var(--chart-1)', width: 2 },
  create: (id, points, settings) => ({ id, toolId: 'line', points, settings: settings ?? { color: 'var(--chart-1)', width: 2 }, visible: true, locked: false }),
  handles: (drawing) => drawing.points.map((point, index) => ({ id: `point-${index}`, point })),
  hitTest: (drawing, point, tolerance) => drawing.points.some((anchor) => Math.abs(anchor.price - point.price) <= tolerance),
  edit: (drawing, handleId, point) => ({ ...drawing, points: drawing.points.map((anchor, index) => (index === Number(handleId.slice(6)) ? point : anchor)) }),
} satisfies DrawingTool
const metadata: readonly ModuleMetadata[] = [{ type: 'indicator', capabilities: [], ...identity('ema', 'EMA') }, { type: 'drawing-tool', capabilities: [], ...identity('line', 'Line') }, { type: 'indicator', capabilities: [], ...identity('rsi', 'RSI') }]; const partial = { indicators: [ema], drawingTools: [drawingTool] }
const blocked = analysisMenuOptions('indicator', metadata, partial, false); same(blocked.map((option) => option.disabled), [true, true], 'no data selection disables every indicator item')
same(analysisMenuOptions('indicator', metadata, partial, true), [{ id: 'ema', label: 'EMA', disabled: false, reason: undefined }, { id: 'rsi', label: 'RSI', disabled: true, reason: 'Implementation is not installed.' }], 'registered implementations enable only installed items')
same(analysisMenuOptions('drawing-tool', metadata, partial, true), [{ id: 'line', label: 'Line', disabled: false, reason: undefined }], 'registered drawing tools enable their menu items'); same(analysisMenuOptions('indicator', metadata, CHART_ANALYSIS_MODULES, true).map((option) => option.disabled), [false, false], 'static registry implementations enable their metadata menu items')
same(indicatorDefaultSettings(ema), { period: 13, mode: 'fast' }, 'indicator settings seed parameter defaults')
const layer = (id: string, placement: LayerAttachment['placement'], extra: Partial<LayerAttachment> = {}): ChartLayerSeries => ({
  attachment: { id, moduleId: id, placement, settings: {}, visible: true, ...extra }, descriptors: [{ key: 'value', label: id.toUpperCase(), kind: placement === 'pane' ? 'histogram' : 'line' }],
  series: [{ key: 'value', points: [{ time: 1_700_000_060_000, value: 10 }, { time: 1_700_000_000_000, value: 5 }] }],
})
const overlay = layer('ema', 'overlay'), paneA = layer('rsi', 'pane', { paneOrder: 1 }), paneB = layer('liq', 'pane', { paneOrder: 2 }), baseLayers = [overlay, paneA, paneB]
same(orderedPaneSlots(baseLayers), [{ price: true }, { price: false, id: 'rsi' }, { price: false, id: 'liq' }], 'separate panes order below the price pane by paneOrder')
eq(paneIndexFor(baseLayers, 'rsi'), 1, 'pane index follows the price pane'); eq(paneIndexFor(baseLayers, 'ema'), -1, 'overlay shares the price pane and has no separate pane slot')
const reordered = movePaneLayer(baseLayers, 'liq', 'up'), abovePrice = movePaneLayer(reordered, 'liq', 'up')
same(orderedPaneSlots(reordered).map((slot) => (slot.price ? 'price' : slot.id)), ['price', 'liq', 'rsi'], 'moving a pane up swaps its order')
same(orderedPaneSlots(abovePrice).map((slot) => (slot.price ? 'price' : slot.id)), ['liq', 'price', 'rsi'], 'moving a pane up can place it above the price pane')
eq(abovePrice.find((item) => item.attachment.id === 'liq')?.attachment.paneOrder, -1, 'pane order decreases above the price pane')
same(toAnalysisChartData([{ time: 1_700_000_000_999, value: 42 }]), [{ time: 1_700_000_000, value: 42 }], 'analysis points map UTC milliseconds to chart seconds'); same(toAnalysisChartData([{ time: 1_700_000_000_000, value: 1 }, { time: 1_700_000_000_900, value: 2 }, { time: 1_700_000_001_000, value: 3 }]), [{ time: 1_700_000_000, value: 2 }, { time: 1_700_000_001, value: 3 }], 'analysis points sharing one chart second keep the latest value')
same(seriesForDescriptor(paneA, 'value').map((point) => point.value), [10, 5], 'layer series resolve by descriptor key')
const firstAnchor = appendDrawingAnchor(drawingTool, [], { time: 1_700_000_000_000, price: 42_000 }); check(!firstAnchor.complete && firstAnchor.anchors.length === 1, 'drawing host collects the first anchor')
const secondAnchor = appendDrawingAnchor(drawingTool, firstAnchor.anchors, { time: 1_700_000_300_000, price: 42_500 }); check(secondAnchor.complete && secondAnchor.anchors.length === 2, 'drawing host completes after the declared anchor count')
const drawing = drawingTool.create('line-1', secondAnchor.anchors, drawingTool.defaultSettings); same(hitTestDrawings([drawing], [drawingTool], { time: 1_700_000_000_000, price: 42_001 }, 2), { drawingId: 'line-1' }, 'drawing hit test selects within tolerance')
eq(hitTestDrawings([drawing], [drawingTool], { time: 1_700_000_000_000, price: 42_100 }, 2), undefined, 'drawing hit test ignores points outside tolerance')
eq(editDrawingHandle([drawing], [drawingTool], 'line-1', 'point-1', { time: 1_700_000_300_000, price: 42_600 })[0].points[1].price, 42_600, 'handle edit updates drawing geometry through the contract')
// View redraw subscription: horizontal events pass through, vertical price-scale changes coalesce one frame and cleanup releases everything.
{
  let rangeListener: (() => void) | undefined, sizeListener: (() => void) | undefined
  let attached: { updateAllViews(): void } | undefined, detached: { updateAllViews(): void } | undefined
  let scaleTop = 100, scaleBottom = 99, redraws = 0
  const frames: { callbacks: Map<number, () => void>; cancelled: number[]; next: number } = { callbacks: new Map(), cancelled: [], next: 1 }
  const target = {
    timeScale: {
      subscribeVisibleLogicalRangeChange(listener: () => void) { rangeListener = listener },
      unsubscribeVisibleLogicalRangeChange(listener: () => void) { if (rangeListener === listener) rangeListener = undefined },
      subscribeSizeChange(listener: () => void) { sizeListener = listener },
      unsubscribeSizeChange(listener: () => void) { if (sizeListener === listener) sizeListener = undefined },
    },
    series: {
      coordinateToPrice(coordinate: number) { return coordinate === 0 ? scaleTop : scaleBottom },
      attachPrimitive(primitive: { updateAllViews(): void }) { attached = primitive },
      detachPrimitive(primitive: { updateAllViews(): void }) { if (attached === primitive) { detached = primitive; attached = undefined } },
    },
  }
  const frame = {
    request(callback: () => void) { const handle = frames.next++; frames.callbacks.set(handle, callback); return handle },
    cancel(handle: number) { frames.cancelled.push(handle); frames.callbacks.delete(handle) },
  }
  const cleanup = subscribeChartViewRedraw(target, () => { redraws += 1 }, frame)
  check(attached !== undefined && rangeListener !== undefined && sizeListener !== undefined, 'view redraw subscribes to horizontal range/size and attaches the price-scale primitive')
  rangeListener?.(); eq(redraws, 1, 'horizontal logical-range listener still redraws directly')
  sizeListener?.(); eq(redraws, 2, 'time-scale size listener still redraws directly')
  attached?.updateAllViews(); eq(frames.callbacks.size, 0, 'unchanged vertical price mapping does not schedule a price-scale redraw')
  scaleTop = 110
  attached?.updateAllViews(); attached?.updateAllViews()
  same([frames.callbacks.size, frames.next], [1, 2], 'vertical price-scale changes coalesce into one animation frame')
  scaleBottom = 90; attached?.updateAllViews(); eq(frames.callbacks.size, 1, 'further scale changes reuse the pending animation frame')
  const pending = [...frames.callbacks.values()][0]; frames.callbacks.clear(); pending?.(); eq(redraws, 3, 'scheduled price-scale redraw invokes the listener once')
  scaleTop = 120; attached?.updateAllViews(); const pendingHandle = [...frames.callbacks.keys()][0]
  check(pendingHandle !== undefined, 'pending price-scale frame exists before cleanup')
  cleanup()
  check(rangeListener === undefined && sizeListener === undefined && attached === undefined, 'cleanup unsubscribes horizontal listeners and detaches the price-scale primitive')
  check(frames.cancelled.includes(pendingHandle ?? -1) && frames.callbacks.size === 0, 'cleanup cancels the pending price-scale animation frame')
  detached?.updateAllViews(); eq(redraws, 3, 'detached primitive notifications do not redraw after cleanup')
  cleanup(); check(frames.cancelled.length === 1, 'cleanup is idempotent')
}
const themed = chartColors({
  background: '#fdf6e3', foreground: 'oklch(0.27 0.022 55)', mutedForeground: 'oklch(0.47 0.028 60)', up: 'oklch(0.5 0.11 152)', down: 'oklch(0.48 0.185 27.5)',
  series: ['oklch(0.34 0.04 60)', '#123456', 'oklch(0.55 0.09 50)', 'oklch(0.62 0.11 65)', 'oklch(0.58 0.1 40)'],
})
check(themed.series.length === 5 && themed.series[0].startsWith('rgb(') && themed.series[1] === 'rgb(18, 52, 86)', 'semantic --chart-* tokens resolve into the analysis palette')
check(new Set(themed.series).size >= 4 && themed.paneSeparator.endsWith(', 0.35)') && themed.paneSeparatorHover.endsWith(', 0.2)'), 'palette stays distinct and pane separators derive from theme tokens'); check(cssColorToRgb('oklch(70.8% 0 0)') === cssColorToRgb('oklch(0.708 0 0)') && cssColorToRgb('oklch(87% .005 56.366)') === cssColorToRgb('oklch(0.87 0.005 56.366)'), 'production percentage-normalized oklch tokens resolve like decimal tokens')
const hostSource = readFileSync(new URL('./analysisHost.ts', import.meta.url), 'utf8')
check(!hostSource.replace(/import type[\s\S]*?from 'lightweight-charts'\n/, '').includes("from 'lightweight-charts'"), 'analysis host has no static runtime chart-library import')
check(hostSource.includes('pane.moveTo(') && hostSource.includes('.setHeight(') && hostSource.includes('pane.addSeries(') && !/\b(?:ema|rsi|vwap|liquidation)\b/i.test(hostSource), 'analysis host uses generic native pane APIs with no per-feature conditions')
check(hostSource.includes('import.meta.env.DEV') && hostSource.includes('__vizChartTestHarness') && hostSource.includes('drawing: chartDrawingHost'), 'preview harness and drawing hooks are DEV-only/generic')
same(CHART_ANALYSIS_MODULES.indicators.map((indicator) => indicator.identity.id), ['cvd', 'ema', 'order-book-imbalance', 'rolling-vwap', 'rolling-vwap-distance', 'rsi', 'time-based-vwap'], 'static registration table installs every indicator in metadata order')
same(CHART_ANALYSIS_MODULES.drawingTools.map((tool) => tool.identity.id), ['line', 'rectangle', 'anchored-vwap', 'fixed-range-volume-profile'], 'static registration table installs all four drawing tools')
console.log(`PASS: chart analysis host checks (${checks} assertions)`)
