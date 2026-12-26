import type { Candle, Drawing, DrawingPoint, DrawingSelection } from '../../contracts/index.ts'
import type { ChartDrawingHost } from '../chart/analysisHost.ts'
import {
  ANCHORED_VWAP_IDENTITY, anchoredVwapOutput, anchoredVwapStyles, hitTestAnchoredVwap,
} from './anchored-vwap/index.ts'
import {
  FRVP_IDENTITY, fixedRangeVolumeProfileOutput, fixedRangeVolumeProfileStyles, hitTestFixedRangeVolumeProfile,
} from './fixed-range-volume-profile/index.ts'
import { DEFAULT_HANDLE_RADIUS, hitTestDrawingHandle } from './host.ts'
import { lineEndpoints } from './line/index.ts'
import { rectangleBounds } from './rectangle/index.ts'
import { drawingRenderPlan, type DrawingLineStyle, type DrawingRenderStyle, type DrawingThemeColors } from './render.ts'
import type { DrawingToolRegistry } from './registry.ts'
import type { DrawingStore } from './store.ts'

/** Pixel coordinate resolved through the chart drawing host for one chart-plane point. */
export interface DrawingScenePixel { readonly x: number; readonly y: number }
export interface DrawingSceneHost { toPixel(point: DrawingPoint): DrawingScenePixel | undefined }
export interface DrawingSceneStyle { readonly color: string; readonly lineWidth: number; readonly opacity: number; readonly lineStyle: DrawingLineStyle }
export interface DrawingSceneError { readonly drawingId?: string; readonly message: string }

/** Canvas-neutral drawing render commands produced only from existing tool geometry/output/style helpers. */
export type DrawingSceneCommand =
  | { readonly kind: 'segment'; readonly drawingId: string; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number; readonly style: DrawingSceneStyle }
  | { readonly kind: 'rect'; readonly drawingId: string; readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly style: DrawingSceneStyle }
  | { readonly kind: 'polyline'; readonly drawingId: string; readonly seriesKey: string; readonly points: readonly DrawingScenePixel[]; readonly style: DrawingSceneStyle }
  | { readonly kind: 'bar'; readonly drawingId: string; readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly color: string; readonly opacity: number }
  | { readonly kind: 'handle'; readonly drawingId: string; readonly handleId: string; readonly x: number; readonly y: number; readonly color: string; readonly background: string }
  | { readonly kind: 'anchor-preview'; readonly x: number; readonly y: number; readonly color: string }

export interface DrawingSceneInput {
  readonly drawings: readonly Drawing[]
  readonly selection?: DrawingSelection
  readonly pendingAnchors?: readonly DrawingPoint[]
  readonly registry: DrawingToolRegistry
  readonly colors: DrawingThemeColors & { readonly background?: string }
  readonly host: DrawingSceneHost
  readonly candles?: readonly Candle[]
}
export interface DrawingSceneResult {
  readonly commands: readonly DrawingSceneCommand[]
  readonly errors: readonly DrawingSceneError[]
}
export interface DrawingSceneSummary {
  readonly segments: number
  readonly rectangles: number
  readonly polylines: number
  readonly bars: number
  readonly handles: number
  readonly anchors: number
  readonly errors: number
  readonly seriesKeys: readonly string[]
}

const styleOf = (style: DrawingRenderStyle): DrawingSceneStyle => ({ color: style.color, lineWidth: style.lineWidth, opacity: style.opacity, lineStyle: style.lineStyle })
const handleBackground = (colors: DrawingThemeColors): string => {
  const background = colors.background
  return background && background !== 'transparent' ? background : '#111111'
}
/** Builds deterministic canvas commands; malformed drawings are isolated and never block sibling tools. */
export function buildDrawingScene(input: DrawingSceneInput): DrawingSceneResult {
  const commands: DrawingSceneCommand[] = [], errors: DrawingSceneError[] = []
  const candles = input.candles ?? [], plan = drawingRenderPlan(input.drawings, input.selection, input.registry, input.colors)
  const background = handleBackground(input.colors)
  for (const item of plan) {
    const { drawing, style, handles } = item
    try {
      if (drawing.toolId === 'line' || drawing.toolId === 'rectangle') {
        if (drawing.toolId === 'line') {
          const geometry = lineEndpoints(drawing)
          if (geometry) {
            const start = input.host.toPixel(geometry.start), end = input.host.toPixel(geometry.end)
            if (start && end) commands.push({ kind: 'segment', drawingId: drawing.id, x1: start.x, y1: start.y, x2: end.x, y2: end.y, style: styleOf(style) })
          }
        } else {
          const bounds = rectangleBounds(drawing)
          if (bounds) {
            const nw = input.host.toPixel({ time: bounds.fromTime, price: bounds.highPrice }), se = input.host.toPixel({ time: bounds.toTime, price: bounds.lowPrice })
            if (nw && se) commands.push({ kind: 'rect', drawingId: drawing.id, x: Math.min(nw.x, se.x), y: Math.min(nw.y, se.y), width: Math.abs(se.x - nw.x), height: Math.abs(se.y - nw.y), style: styleOf(style) })
          }
        }
      } else if (drawing.toolId === ANCHORED_VWAP_IDENTITY.id) {
        const output = anchoredVwapOutput(drawing, candles), styles = anchoredVwapStyles(drawing, input.colors)
        for (const series of output.series) {
          const seriesStyle = series.key === 'vwap' ? styles.line : styles.bands
          if (!seriesStyle) continue
          const points = series.points.map((point) => input.host.toPixel({ time: point.time, price: point.value })).filter((point): point is DrawingScenePixel => point !== undefined)
          if (points.length >= 2) commands.push({ kind: 'polyline', drawingId: drawing.id, seriesKey: series.key, points, style: styleOf(seriesStyle) })
        }
      } else if (drawing.toolId === FRVP_IDENTITY.id) {
        const profile = fixedRangeVolumeProfileOutput(drawing, candles), styles = fixedRangeVolumeProfileStyles(drawing, input.colors)
        if (profile) {
          const midPrice = (profile.lowPrice + profile.highPrice) / 2
          const start = input.host.toPixel({ time: profile.range.fromTime, price: midPrice }), end = input.host.toPixel({ time: profile.range.toTime, price: midPrice })
          if (start && end) {
            const x0 = Math.min(start.x, end.x), x1 = Math.max(start.x, end.x), span = Math.max(1, x1 - x0)
            const maxVolume = Math.max(...profile.buckets.map((bucket) => bucket.volume))
            for (const bucket of profile.buckets) {
              const top = input.host.toPixel({ time: profile.range.fromTime, price: bucket.highPrice }), bottom = input.host.toPixel({ time: profile.range.fromTime, price: bucket.lowPrice })
              if (!top || !bottom) continue
              const color = bucket.isPoc ? styles.poc.color : bucket.inValueArea ? styles.valueAreaBar.color : styles.bar.color
              const fraction = maxVolume > 0 ? bucket.volume / maxVolume : 0
              commands.push({ kind: 'bar', drawingId: drawing.id, x: x0, y: Math.min(top.y, bottom.y), width: span * fraction * 0.9, height: Math.max(1, Math.abs(bottom.y - top.y)), color, opacity: styles.bar.opacity })
            }
            const levels: readonly (readonly [number, DrawingRenderStyle])[] = [[profile.pocPrice, styles.poc], [profile.vah, styles.level], [profile.val, styles.level]]
            for (const [price, levelStyle] of levels) {
              const level = input.host.toPixel({ time: profile.range.fromTime, price })
              if (!level) continue
              commands.push({ kind: 'segment', drawingId: drawing.id, x1: x0, y1: level.y, x2: x1, y2: level.y, style: styleOf(levelStyle) })
            }
          }
        }
      }
      for (const handle of handles) {
        const pixel = input.host.toPixel(handle.point)
        if (pixel) commands.push({ kind: 'handle', drawingId: drawing.id, handleId: handle.id, x: pixel.x, y: pixel.y, color: style.color, background })
      }
    } catch (error) {
      errors.push({ drawingId: drawing.id, message: error instanceof Error && error.message ? error.message : 'Malformed drawing.' })
    }
  }
  for (const anchor of input.pendingAnchors ?? []) {
    const pixel = input.host.toPixel(anchor)
    if (pixel) commands.push({ kind: 'anchor-preview', x: pixel.x, y: pixel.y, color: input.colors.text })
  }
  return { commands, errors }
}

/** Compact aggregate used for deterministic tests and preview diagnostics. */
export function summarizeDrawingScene(scene: DrawingSceneResult): DrawingSceneSummary {
  const seriesKeys: string[] = []
  for (const command of scene.commands) if (command.kind === 'polyline' && !seriesKeys.includes(command.seriesKey)) seriesKeys.push(command.seriesKey)
  return {
    segments: scene.commands.filter((command) => command.kind === 'segment').length,
    rectangles: scene.commands.filter((command) => command.kind === 'rect').length,
    polylines: scene.commands.filter((command) => command.kind === 'polyline').length,
    bars: scene.commands.filter((command) => command.kind === 'bar').length,
    handles: scene.commands.filter((command) => command.kind === 'handle').length,
    anchors: scene.commands.filter((command) => command.kind === 'anchor-preview').length,
    errors: scene.errors.length,
    seriesKeys,
  }
}

/** Context-aware geometry hit test: candle outputs are authoritative when candle context is supplied; contract hitTest applies only without candle context or when output computation throws. */
export function hitTestDrawingGeometry(
  drawing: Drawing, registry: DrawingToolRegistry, point: DrawingPoint, tolerance: number, candles?: readonly Candle[],
): boolean {
  if (!drawing.visible) return false
  const tool = registry.forDrawing(drawing)
  if (!tool) return false
  if (candles !== undefined && drawing.toolId === ANCHORED_VWAP_IDENTITY.id) {
    try { return hitTestAnchoredVwap(drawing, candles, point, tolerance) } catch { /* fall back to contract hit test when output computation throws */ }
  }
  if (candles !== undefined && drawing.toolId === FRVP_IDENTITY.id) {
    try { return hitTestFixedRangeVolumeProfile(drawing, candles, point, tolerance) } catch { /* fall back to contract hit test when output computation throws */ }
  }
  try {
    return tool.hitTest(drawing, point, tolerance)
  } catch {
    return false
  }
}

export interface DrawingContextHitOptions { readonly tolerance: number; readonly handleRadius?: number; readonly candles?: readonly Candle[] }
/** Pointer hit test for the chart plane: selected unlocked handles first, then topmost visible drawing geometry. */
export function hitTestChartContext(
  host: ChartDrawingHost, store: DrawingStore, x: number, y: number, options: DrawingContextHitOptions,
): DrawingSelection | undefined {
  const point = host.toPoint(x, y)
  if (!point) return undefined
  const state = store.state(), selected = state.selection ? state.drawings.find((drawing) => drawing.id === state.selection?.drawingId) : undefined
  if (selected) {
    const handle = hitTestDrawingHandle(host, selected, store.registry, x, y, options.handleRadius ?? DEFAULT_HANDLE_RADIUS)
    if (handle) return handle
  }
  for (let index = state.drawings.length - 1; index >= 0; index -= 1) {
    const drawing = state.drawings[index]
    if (hitTestDrawingGeometry(drawing, store.registry, point, options.tolerance, options.candles)) return { drawingId: drawing.id }
  }
  return undefined
}
