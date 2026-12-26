import type { AnalysisSettings, Drawing, DrawingHandle, DrawingPoint, DrawingTool } from '../../../contracts/index.ts'
import { DEFAULT_DRAWING_LINE_STYLE } from '../render.ts'

export const LINE_TOOL_ID = 'line'
/** Theme-token defaults: primary drawing stroke, 2 px width, full opacity, solid stroke. */
export const LINE_DEFAULT_SETTINGS: AnalysisSettings = Object.freeze({ color: 'var(--chart-drawing)', width: 2, opacity: 1, lineStyle: DEFAULT_DRAWING_LINE_STYLE })

export interface LineEndpoints { readonly start: DrawingPoint; readonly end: DrawingPoint }

const finitePoint = (point: DrawingPoint | undefined): point is DrawingPoint => point !== undefined && Number.isFinite(point.time) && Number.isFinite(point.price)
const samePoint = (a: DrawingPoint, b: DrawingPoint): boolean => a.time === b.time && a.price === b.price

/** Tool geometry: the two anchors in click order, or undefined when malformed. */
export function lineEndpoints(drawing: Drawing): LineEndpoints | undefined {
  const [start, end] = drawing.points
  return drawing.points.length === 2 && finitePoint(start) && finitePoint(end) ? { start, end } : undefined
}

/** Contract hit test: price distance from the segment at the point's time; tolerance is chart price units. */
export function lineHitTest(drawing: Drawing, point: DrawingPoint, tolerance: number): boolean {
  const geometry = lineEndpoints(drawing)
  if (!geometry || !finitePoint(point) || !Number.isFinite(tolerance)) return false
  const { start, end } = geometry, band = Math.max(0, tolerance)
  if (start.time === end.time) return point.time === start.time && point.price >= Math.min(start.price, end.price) - band && point.price <= Math.max(start.price, end.price) + band
  const from = start.time <= end.time ? start : end, to = start.time <= end.time ? end : start
  if (point.time < from.time || point.time > to.time) return false
  const expected = from.price + ((point.time - from.time) / (to.time - from.time)) * (to.price - from.price)
  return Math.abs(point.price - expected) <= band
}

export const lineTool: DrawingTool = {
  identity: { id: LINE_TOOL_ID, displayName: 'Line', version: '0.1.0', author: '0xViz' },
  anchorCount: 2,
  defaultSettings: LINE_DEFAULT_SETTINGS,
  create(id, points, settings = LINE_DEFAULT_SETTINGS) {
    if (points.length !== 2 || !finitePoint(points[0]) || !finitePoint(points[1])) throw new Error('Line requires two finite chart points.')
    if (samePoint(points[0], points[1])) throw new Error('Line endpoints must be distinct.')
    return { id, toolId: LINE_TOOL_ID, points: points.map((point) => ({ time: point.time, price: point.price })), settings: { ...settings }, visible: true, locked: false }
  },
  handles(drawing): readonly DrawingHandle[] {
    const geometry = lineEndpoints(drawing)
    return geometry ? [{ id: 'endpoint-a', point: geometry.start }, { id: 'endpoint-b', point: geometry.end }] : []
  },
  hitTest: lineHitTest,
  edit(drawing, handleId, point) {
    const index = handleId === 'endpoint-a' ? 0 : handleId === 'endpoint-b' ? 1 : -1
    if (index < 0 || !lineEndpoints(drawing) || !finitePoint(point)) return drawing
    if (samePoint(point, drawing.points[1 - index])) return drawing
    return { ...drawing, points: drawing.points.map((current, position) => (position === index ? { time: point.time, price: point.price } : current)) }
  },
}
