import type { AnalysisSettings, Candle, Drawing, DrawingHandle, DrawingPoint, DrawingTool, ModuleIdentity } from '../../../contracts/index.ts'
import { resolveDrawingStyle, type DrawingRenderStyle, type DrawingThemeColors } from '../render.ts'

/** Fixed Range Volume Profile (FRVP): drawing contract hooks, selected-range profile calculation and theme-aware render styles. */
export const FRVP_IDENTITY: ModuleIdentity = { id: 'fixed-range-volume-profile', displayName: 'Fixed Range Volume Profile', version: '0.1.0', author: '0xViz' }
export const FRVP_START_HANDLE_ID = 'range-start', FRVP_END_HANDLE_ID = 'range-end'
/** Theme-token defaults: base/value-area histogram colors, POC and VAH/VAL level colors, width/opacity, bucket count and 70% value area. */
export const FRVP_DEFAULT_SETTINGS: AnalysisSettings = Object.freeze({ color: 'var(--chart-2)', valueAreaColor: 'var(--chart-1)', pocColor: 'var(--up)', levelColor: 'var(--foreground)', width: 2, opacity: 0.6, buckets: 24, valueAreaPercent: 70 })
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const finitePoint = (point: DrawingPoint | undefined): point is DrawingPoint => point !== undefined && isFiniteNumber(point.time) && isFiniteNumber(point.price)
export interface FixedRangeVolumeProfileRange { readonly fromTime: number; readonly toTime: number }
function orderedRangePoints(points: readonly DrawingPoint[]): readonly [DrawingPoint, DrawingPoint] | undefined {
  if (points.length !== 2) return undefined
  const [first, second] = points
  if (!finitePoint(first) || !finitePoint(second) || first.time === second.time) return undefined
  return first.time < second.time ? [first, second] : [second, first]
}
/** Normalized chart time range from the two anchors, or undefined when malformed, non-finite or collapsed. */
export const fixedRangeVolumeProfileRange = (drawing: Pick<Drawing, 'points'>): FixedRangeVolumeProfileRange | undefined => {
  const ordered = orderedRangePoints(drawing.points); return ordered ? { fromTime: ordered[0].time, toTime: ordered[1].time } : undefined
}
function resolveProfileSettings(settings: AnalysisSettings): { buckets: number; valueAreaPercent: number } {
  const buckets = settings.buckets ?? 24, valueAreaPercent = settings.valueAreaPercent ?? 70
  if (!isFiniteNumber(buckets) || !Number.isInteger(buckets) || buckets < 1) throw new Error('Fixed Range Volume Profile buckets must be a positive integer.')
  if (!isFiniteNumber(valueAreaPercent) || valueAreaPercent <= 0 || valueAreaPercent > 100) throw new Error('Fixed Range Volume Profile valueAreaPercent must be in (0, 100].')
  return { buckets, valueAreaPercent }
}
export interface FixedRangeVolumeProfileBucket { readonly index: number; readonly lowPrice: number; readonly highPrice: number; readonly volume: number; readonly inValueArea: boolean; readonly isPoc: boolean }
export interface FixedRangeVolumeProfileResult { readonly range: FixedRangeVolumeProfileRange; readonly candleCount: number; readonly lowPrice: number; readonly highPrice: number; readonly totalVolume: number; readonly bucketSize: number; readonly buckets: readonly FixedRangeVolumeProfileBucket[]; readonly pocIndex: number; readonly pocPrice: number; readonly valueAreaLowIndex: number; readonly valueAreaHighIndex: number; readonly valueAreaVolume: number; readonly val: number; readonly vah: number }
function asCandle(value: Candle): Candle {
  if (![value.openTime, value.high, value.low, value.volume].every(isFiniteNumber)) throw new Error('Fixed Range Volume Profile requires finite candle timestamps, highs, lows and volume.')
  if (value.volume < 0) throw new Error('Fixed Range Volume Profile requires non-negative candle volume.')
  if (value.high < value.low) throw new Error('Fixed Range Volume Profile requires candle high greater than or equal to low.')
  return value
}
/** Selected-range profile: dedupe by openTime (last wins), sorted inclusive range, uniform candle high-low allocation into equal-width low/high buckets; undefined without positive selected volume. */
export function fixedRangeVolumeProfileOutput(drawing: Pick<Drawing, 'points' | 'settings'>, candles: readonly Candle[]): FixedRangeVolumeProfileResult | undefined {
  const ordered = orderedRangePoints(drawing.points); if (!ordered) throw new Error('Fixed Range Volume Profile requires two finite anchors spanning positive time.')
  const range: FixedRangeVolumeProfileRange = { fromTime: ordered[0].time, toTime: ordered[1].time }, settings = resolveProfileSettings(drawing.settings), byTime = new Map<number, Candle>()
  for (const item of candles) { const candle = asCandle(item); byTime.set(candle.openTime, candle) }
  const selected = [...byTime.values()].filter((candle) => candle.openTime >= range.fromTime && candle.openTime <= range.toTime).sort((left, right) => left.openTime - right.openTime); if (selected.length === 0) return undefined
  let lowPrice = Number.POSITIVE_INFINITY, highPrice = Number.NEGATIVE_INFINITY, totalVolume = 0
  for (const candle of selected) { lowPrice = Math.min(lowPrice, candle.low); highPrice = Math.max(highPrice, candle.high); totalVolume += candle.volume }; if (totalVolume <= 0) return undefined
  const flat = highPrice === lowPrice, bucketCount = flat ? 1 : settings.buckets, bucketSize = flat ? 0 : (highPrice - lowPrice) / bucketCount, volumes = new Array<number>(bucketCount).fill(0)
  for (const candle of selected) {
    if (candle.volume === 0) continue
    if (candle.high === candle.low) { volumes[flat ? 0 : Math.min(bucketCount - 1, Math.floor((candle.high - lowPrice) / bucketSize))] += candle.volume; continue }
    const span = candle.high - candle.low
    for (let index = 0; index < bucketCount; index += 1) {
      const bucketLow = lowPrice + index * bucketSize, bucketHigh = index === bucketCount - 1 ? highPrice : lowPrice + (index + 1) * bucketSize, overlap = Math.min(candle.high, bucketHigh) - Math.max(candle.low, bucketLow)
      if (overlap > 0) volumes[index] += candle.volume * overlap / span
    }
  }
  let pocIndex = 0; for (let index = 1; index < bucketCount; index += 1) if (volumes[index] > volumes[pocIndex]) pocIndex = index
  const targetVolume = totalVolume * settings.valueAreaPercent / 100; let valueAreaLowIndex = pocIndex, valueAreaHighIndex = pocIndex, valueAreaVolume = volumes[pocIndex]
  while (valueAreaVolume < targetVolume && (valueAreaLowIndex > 0 || valueAreaHighIndex < bucketCount - 1)) {
    const upper = valueAreaHighIndex < bucketCount - 1 ? volumes[valueAreaHighIndex + 1] : Number.NEGATIVE_INFINITY, lower = valueAreaLowIndex > 0 ? volumes[valueAreaLowIndex - 1] : Number.NEGATIVE_INFINITY
    if (upper >= lower) { valueAreaHighIndex += 1; valueAreaVolume += volumes[valueAreaHighIndex] } else { valueAreaLowIndex -= 1; valueAreaVolume += volumes[valueAreaLowIndex] }
  }
  const bucketLow = (index: number): number => lowPrice + index * bucketSize, bucketHigh = (index: number): number => (index === bucketCount - 1 ? highPrice : lowPrice + (index + 1) * bucketSize)
  const buckets = volumes.map((volume, index): FixedRangeVolumeProfileBucket => ({ index, lowPrice: bucketLow(index), highPrice: bucketHigh(index), volume, inValueArea: index >= valueAreaLowIndex && index <= valueAreaHighIndex, isPoc: index === pocIndex }))
  return { range, candleCount: selected.length, lowPrice, highPrice, totalVolume, bucketSize, buckets, pocIndex, pocPrice: (bucketLow(pocIndex) + bucketHigh(pocIndex)) / 2, valueAreaLowIndex, valueAreaHighIndex, valueAreaVolume, val: bucketLow(valueAreaLowIndex), vah: bucketHigh(valueAreaHighIndex) }
}
/** Contract hit test without candle context: inclusive anchor time range and anchor price band with price tolerance. */
function frvpRangeHitTest(drawing: Drawing, point: DrawingPoint, tolerance: number): boolean {
  const ordered = orderedRangePoints(drawing.points); if (!ordered || !finitePoint(point) || !isFiniteNumber(tolerance)) return false
  const [start, end] = ordered, band = Math.max(0, tolerance)
  return point.time >= start.time && point.time <= end.time && point.price >= Math.min(start.price, end.price) - band && point.price <= Math.max(start.price, end.price) + band
}
/** Geometry hit test with candle context: inclusive range time and computed profile price span with price tolerance. */
export function hitTestFixedRangeVolumeProfile(drawing: Pick<Drawing, 'points' | 'settings'>, candles: readonly Candle[], point: DrawingPoint, tolerance: number): boolean {
  if (!finitePoint(point) || !isFiniteNumber(tolerance) || tolerance < 0) return false
  const profile = fixedRangeVolumeProfileOutput(drawing, candles); if (!profile) return false
  const band = Math.max(0, tolerance)
  return point.time >= profile.range.fromTime && point.time <= profile.range.toTime && point.price >= profile.lowPrice - band && point.price <= profile.highPrice + band
}
export interface FixedRangeVolumeProfileStyles { readonly bar: DrawingRenderStyle; readonly valueAreaBar: DrawingRenderStyle; readonly poc: DrawingRenderStyle; readonly level: DrawingRenderStyle }
/** Theme-aware histogram/value-area/POC/VAH/VAL styles; missing color settings fall back to theme tokens. */
export function fixedRangeVolumeProfileStyles(drawing: Drawing, colors: DrawingThemeColors): FixedRangeVolumeProfileStyles {
  const withColor = (color: unknown, fallback: string): DrawingRenderStyle => resolveDrawingStyle({ ...drawing, settings: { ...drawing.settings, color: typeof color === 'string' && color ? color : fallback } }, colors)
  return { bar: resolveDrawingStyle(drawing, colors), valueAreaBar: withColor(drawing.settings.valueAreaColor, 'var(--chart-drawing)'), poc: withColor(drawing.settings.pocColor, 'var(--chart-accent)'), level: withColor(drawing.settings.levelColor, 'var(--foreground)') }
}
/** FRVP drawing tool: two time-range anchors, theme-aware profile/level styles and editable range start/end handles. */
export const fixedRangeVolumeProfileTool: DrawingTool = {
  identity: FRVP_IDENTITY, anchorCount: 2, defaultSettings: FRVP_DEFAULT_SETTINGS,
  create(id, points, settings = FRVP_DEFAULT_SETTINGS) {
    const ordered = orderedRangePoints(points); if (!ordered) throw new Error('Fixed Range Volume Profile requires two finite anchors spanning positive time.')
    return { id, toolId: FRVP_IDENTITY.id, points: ordered.map(({ time, price }) => ({ time, price })), settings: { ...settings }, visible: true, locked: false }
  },
  handles(drawing): readonly DrawingHandle[] { const ordered = orderedRangePoints(drawing.points); return ordered ? [{ id: FRVP_START_HANDLE_ID, point: ordered[0] }, { id: FRVP_END_HANDLE_ID, point: ordered[1] }] : [] },
  hitTest: frvpRangeHitTest,
  edit(drawing, handleId, point) {
    const ordered = orderedRangePoints(drawing.points); if (!ordered || !finitePoint(point)) return drawing
    const [start, end] = ordered
    if (handleId === FRVP_START_HANDLE_ID && point.time < end.time) return { ...drawing, points: [{ time: point.time, price: point.price }, { time: end.time, price: end.price }] }
    if (handleId === FRVP_END_HANDLE_ID && point.time > start.time) return { ...drawing, points: [{ time: start.time, price: start.price }, { time: point.time, price: point.price }] }
    return drawing
  },
}
