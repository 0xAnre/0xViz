import type {
  AnalysisPoint, AnalysisSeries, AnalysisSettings, Candle, Drawing, DrawingPoint, DrawingTool, IndicatorOutput, ModuleIdentity,
} from '../../../contracts/index.ts'
import { resolveDrawingStyle, type DrawingRenderStyle, type DrawingThemeColors } from '../render.ts'

/** Anchored VWAP drawing tool contract implementation and chart calculation helpers. */
export const ANCHORED_VWAP_IDENTITY: ModuleIdentity = { id: 'anchored-vwap', displayName: 'Anchored VWAP', version: '0.1.0', author: '0xViz' }
export const ANCHORED_VWAP_HANDLE_ID = 'anchor'
export const ANCHORED_VWAP_DEFAULT_SETTINGS: AnalysisSettings = {
  color: 'var(--chart-drawing)', width: 2, opacity: 1, bandColor: 'var(--chart-accent)', bandOpacity: 0.25, bandMultiplier: 1, showBands: true,
}
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const typicalPrice = (candle: Candle): number => (candle.high + candle.low + candle.close) / 3
const asAnchor = (point: DrawingPoint | undefined): DrawingPoint => {
  if (!point || !isFiniteNumber(point.time) || !isFiniteNumber(point.price)) throw new Error('Anchored VWAP requires a finite anchor point.')
  return point
}
function asCandle(value: Candle): Candle {
  const { openTime, high, low, close, volume } = value
  if (![openTime, high, low, close, volume].every(Number.isFinite)) throw new Error('Anchored VWAP requires finite candle timestamps, prices and volume.')
  if (volume < 0) throw new Error('Anchored VWAP requires non-negative candle volume.')
  return value
}
function resolveMultiplier(settings: AnalysisSettings): number {
  const value = settings.bandMultiplier ?? 1
  if (!isFiniteNumber(value) || value < 0) throw new Error('Anchored VWAP bandMultiplier must be a non-negative finite number.')
  return value
}
/**
 * Computes anchored VWAP and volume-weighted population standard-deviation bands from the first candle at or after
 * the anchor timestamp. Formula and zero-volume semantics align with Time-Based VWAP (#30); anchored VWAP never resets.
 */
export function anchoredVwapOutput(drawing: Pick<Drawing, 'points' | 'settings'>, candles: readonly Candle[]): IndicatorOutput {
  const anchor = asAnchor(drawing.points[0]), multiplier = resolveMultiplier(drawing.settings)
  const byTime = new Map<number, Candle>()
  for (const item of candles) { const candle = asCandle(item); byTime.set(candle.openTime, candle) }
  const vwap: AnalysisPoint[] = [], upper: AnalysisPoint[] = [], lower: AnalysisPoint[] = []
  let sumWeight = 0, mean = 0, m2 = 0
  for (const candle of [...byTime.values()].sort((left, right) => left.openTime - right.openTime)) {
    if (candle.openTime < anchor.time) continue
    const weight = candle.volume
    if (weight > 0) {
      const price = typicalPrice(candle), newWeight = sumWeight + weight, delta = price - mean
      mean += (weight / newWeight) * delta
      m2 += weight * delta * (price - mean)
      sumWeight = newWeight
    }
    if (sumWeight === 0) continue
    const band = Math.sqrt(Math.max(0, m2 / sumWeight)) * multiplier
    vwap.push({ time: candle.openTime, value: mean }); upper.push({ time: candle.openTime, value: mean + band }); lower.push({ time: candle.openTime, value: mean - band })
  }
  const series: AnalysisSeries[] = [{ key: 'vwap', points: vwap }, { key: 'upper', points: upper }, { key: 'lower', points: lower }]
  return { series }
}
export interface AnchoredVwapRenderStyle { readonly line: DrawingRenderStyle; readonly bands: DrawingRenderStyle | undefined }
/** Theme-aware line and band styles; bands are omitted when the showBands setting is false. */
export function anchoredVwapStyles(drawing: Drawing, colors: DrawingThemeColors): AnchoredVwapRenderStyle {
  const line = resolveDrawingStyle(drawing, colors), bands = drawing.settings.showBands !== false
    ? resolveDrawingStyle({ ...drawing, settings: { ...drawing.settings, color: drawing.settings.bandColor ?? 'var(--chart-accent)', opacity: drawing.settings.bandOpacity ?? 0.25 } }, colors)
    : undefined
  return { line, bands }
}
/** Chart-space line/band hit test using the latest computed value at or before the pointer time; hidden bands and unrendered single-point series are excluded. */
export function hitTestAnchoredVwap(drawing: Drawing, candles: readonly Candle[], point: DrawingPoint, tolerance: number): boolean {
  if (!isFiniteNumber(point.time) || !isFiniteNumber(point.price) || !isFiniteNumber(tolerance) || tolerance < 0) return false
  const anchor = drawing.points[0]
  if (!anchor || point.time < anchor.time) return false
  const showBands = drawing.settings.showBands !== false
  for (const series of anchoredVwapOutput(drawing, candles).series) {
    if (series.points.length < 2 || (!showBands && series.key !== 'vwap')) continue
    let value: number | undefined
    for (const candidate of series.points) { if (candidate.time <= point.time) value = candidate.value; else break }
    if (value !== undefined && Math.abs(value - point.price) <= tolerance) return true
  }
  return false
}
/** Anchored VWAP drawing tool: one anchor point, theme-aware line/band settings and a single editable anchor handle. */
export const anchoredVwapTool: DrawingTool = {
  identity: ANCHORED_VWAP_IDENTITY, anchorCount: 1, defaultSettings: ANCHORED_VWAP_DEFAULT_SETTINGS,
  create(id, points, settings) { return { id, toolId: ANCHORED_VWAP_IDENTITY.id, points: points.map(({ time, price }) => ({ time, price })), settings: { ...(settings ?? ANCHORED_VWAP_DEFAULT_SETTINGS) }, visible: true, locked: false } },
  handles(drawing) { const anchor = drawing.points[0]; return anchor ? [{ id: ANCHORED_VWAP_HANDLE_ID, point: anchor }] : [] },
  hitTest(drawing, point, tolerance) { const anchor = drawing.points[0]; return anchor !== undefined && point.time >= anchor.time && Math.abs(point.price - anchor.price) <= tolerance },
  edit(drawing, handleId, point) { return handleId !== ANCHORED_VWAP_HANDLE_ID || !isFiniteNumber(point.time) || !isFiniteNumber(point.price) ? drawing : { ...drawing, points: [{ time: point.time, price: point.price }] } },
}
