import type { AnalysisSettings, Drawing, DrawingHandle, DrawingPoint, DrawingTool } from '../../../contracts/index.ts'

export const RECTANGLE_TOOL_ID = 'rectangle'
/** Theme-token defaults: neutral fill token at the reference 25% fill opacity; no stroke width. */
export const RECTANGLE_DEFAULT_SETTINGS: AnalysisSettings = Object.freeze({ color: 'var(--chart-2)', opacity: 0.25 })

export interface RectangleBounds { readonly fromTime: number; readonly toTime: number; readonly lowPrice: number; readonly highPrice: number }

const finitePoint = (point: DrawingPoint | undefined): point is DrawingPoint => point !== undefined && Number.isFinite(point.time) && Number.isFinite(point.price)

function boundsFromPoints(a: DrawingPoint | undefined, b: DrawingPoint | undefined): RectangleBounds | undefined {
  if (!finitePoint(a) || !finitePoint(b)) return undefined
  const fromTime = Math.min(a.time, b.time), toTime = Math.max(a.time, b.time), lowPrice = Math.min(a.price, b.price), highPrice = Math.max(a.price, b.price)
  return fromTime < toTime && lowPrice < highPrice ? { fromTime, toTime, lowPrice, highPrice } : undefined
}

/** Tool geometry: normalized chart region from the two anchors, or undefined when degenerate/malformed. */
export function rectangleBounds(drawing: Drawing): RectangleBounds | undefined {
  return drawing.points.length === 2 ? boundsFromPoints(drawing.points[0], drawing.points[1]) : undefined
}

/** Contract hit test: region interior with inclusive edges and a price-axis tolerance band; time bounds stay exact. */
export function rectangleHitTest(drawing: Drawing, point: DrawingPoint, tolerance: number): boolean {
  const bounds = rectangleBounds(drawing)
  if (!bounds || !finitePoint(point) || !Number.isFinite(tolerance)) return false
  const band = Math.max(0, tolerance)
  return point.time >= bounds.fromTime && point.time <= bounds.toTime && point.price >= bounds.lowPrice - band && point.price <= bounds.highPrice + band
}

/** Reference corner handle set: NW, NE, SE, SW clockwise around the normalized region. */
function corners(bounds: RectangleBounds): readonly DrawingHandle[] {
  return [
    { id: 'corner-nw', point: { time: bounds.fromTime, price: bounds.highPrice } },
    { id: 'corner-ne', point: { time: bounds.toTime, price: bounds.highPrice } },
    { id: 'corner-se', point: { time: bounds.toTime, price: bounds.lowPrice } },
    { id: 'corner-sw', point: { time: bounds.fromTime, price: bounds.lowPrice } },
  ]
}

/** Reference resize semantics: move the two coordinates of the dragged corner, keep the opposite corner fixed. */
function resizedBounds(bounds: RectangleBounds, handleId: string, point: DrawingPoint): RectangleBounds | undefined {
  if (!finitePoint(point)) return undefined
  let { fromTime, toTime, lowPrice, highPrice } = bounds
  switch (handleId) {
    case 'corner-nw': fromTime = point.time; highPrice = point.price; break
    case 'corner-ne': toTime = point.time; highPrice = point.price; break
    case 'corner-se': toTime = point.time; lowPrice = point.price; break
    case 'corner-sw': fromTime = point.time; lowPrice = point.price; break
    default: return undefined
  }
  return boundsFromPoints({ time: fromTime, price: lowPrice }, { time: toTime, price: highPrice })
}

export const rectangleTool: DrawingTool = {
  identity: { id: RECTANGLE_TOOL_ID, displayName: 'Rectangle / Box', version: '0.1.0', author: '0xViz' },
  anchorCount: 2,
  defaultSettings: RECTANGLE_DEFAULT_SETTINGS,
  create(id, points, settings = RECTANGLE_DEFAULT_SETTINGS) {
    if (points.length !== 2 || !boundsFromPoints(points[0], points[1])) throw new Error('Rectangle requires two finite points spanning positive time and price ranges.')
    return { id, toolId: RECTANGLE_TOOL_ID, points: points.map((point) => ({ time: point.time, price: point.price })), settings: { ...settings }, visible: true, locked: false }
  },
  handles(drawing): readonly DrawingHandle[] {
    const bounds = rectangleBounds(drawing)
    return bounds ? corners(bounds) : []
  },
  hitTest: rectangleHitTest,
  edit(drawing, handleId, point) {
    const bounds = rectangleBounds(drawing)
    if (!bounds) return drawing
    const next = resizedBounds(bounds, handleId, point)
    if (!next) return drawing
    return { ...drawing, points: [{ time: next.fromTime, price: next.highPrice }, { time: next.toTime, price: next.lowPrice }] }
  },
}
