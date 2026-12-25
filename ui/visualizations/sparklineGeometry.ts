/**
 * Sparkline layout/path helpers adapted from Bklit UI's sparkline geometry
 * (https://github.com/bklit/bklit-ui), simplified and animation-free.
 * MIT License, Copyright (c) 2026 uixmat. See THIRD_PARTY_NOTICES.md.
 */
import { extent } from 'd3-array'
import { scaleBand, scaleLinear } from 'd3-scale'
import { area as d3Area, curveLinear, curveMonotoneX, curveStep, line as d3Line, type CurveFactory } from 'd3-shape'

export type SparklineVariant = 'line' | 'area' | 'bar'
export type SparklineCurve = 'linear' | 'monotone' | 'step'
export interface SparklinePoint { x: number; y: number; value: number }
export interface SparklineLayout {
  variant: SparklineVariant
  domain: [number, number]
  baselineY: number
  barCenters: number[]
  barWidth: number
  points: SparklinePoint[]
  linePath: string
  areaPath: string
  barsPath: string
}

export const SPARKLINE_WIDTH = 100
export const SPARKLINE_HEIGHT = 32
export interface SparklineLayoutOptions {
  variant: SparklineVariant
  curve?: SparklineCurve
  width?: number
  height?: number
}
const POINT_PADDING = { top: 2, right: 1.5, bottom: 2, left: 1.5 }
const BAR_PADDING = { top: 2, right: 0, bottom: 0, left: 0 }
const curves: Record<SparklineCurve, CurveFactory> = { linear: curveLinear, monotone: curveMonotoneX, step: curveStep }
const round = (value: number) => Math.round(value * 100) / 100
const isDefined = (point: SparklinePoint) => Number.isFinite(point.y)

/** Value domain; bars always include zero so bar heights read honestly. */
export function resolveSparklineDomain(values: readonly number[], includeZero = false): [number, number] {
  const [lo, hi] = extent(values) as [number | undefined, number | undefined]
  if (lo === undefined || hi === undefined) return [0, 1]
  const min = includeZero ? Math.min(lo, 0) : lo
  const max = includeZero ? Math.max(hi, 0) : hi
  if (min === max) return min === 0 && includeZero ? [0, 1] : [min - 1, max + 1]
  return [min, max]
}

const sharedLayouts = new WeakMap<readonly number[], Map<string, SparklineLayout>>()
const layoutKey = (options: SparklineLayoutOptions): string =>
  `${options.variant}|${options.curve ?? 'monotone'}|${options.width ?? SPARKLINE_WIDTH}|${options.height ?? SPARKLINE_HEIGHT}`

/**
 * Reuses one layout per distinct frozen value array and option set, so widgets sharing a
 * frozen snapshot (and its prices) share identical path work. Mutable arrays stay uncached.
 */
export function memoizedSparklineLayout(values: readonly number[], options: SparklineLayoutOptions): SparklineLayout {
  if (!Object.isFrozen(values)) return buildSparklineLayout(values, options)
  const key = layoutKey(options)
  let layouts = sharedLayouts.get(values)
  if (!layouts) { layouts = new Map(); sharedLayouts.set(values, layouts) }
  const cached = layouts.get(key)
  if (cached) return cached
  const layout = buildSparklineLayout(values, options)
  layouts.set(key, layout)
  return layout
}

export function buildSparklineLayout(
  values: readonly number[],
  options: SparklineLayoutOptions,
): SparklineLayout {
  const { variant, curve = 'monotone', width = SPARKLINE_WIDTH, height = SPARKLINE_HEIGHT } = options
  const domain = resolveSparklineDomain(values, variant === 'bar')
  const padding = variant === 'bar' ? BAR_PADDING : POINT_PADDING
  const innerWidth = Math.max(0, width - padding.left - padding.right)
  const yScale = scaleLinear().domain(domain).range([height - padding.bottom, padding.top])
  const baselineY = yScale(Math.min(Math.max(0, domain[0]), domain[1]))
  const band = variant === 'bar'
    ? scaleBand<number>().domain(values.map((_, index) => index)).range([padding.left, width - padding.right]).paddingInner(0.25)
    : undefined
  const barWidth = band?.bandwidth() ?? 0
  const barCenters = band ? values.map((_, index) => (band(index) ?? 0) + barWidth / 2) : []
  const points: SparklinePoint[] = values.map((value, index) => ({
    x: band ? barCenters[index] : values.length > 1 ? padding.left + (innerWidth * index) / (values.length - 1) : padding.left + innerWidth / 2,
    y: Number.isFinite(value) ? yScale(value) : Number.NaN,
    value,
  }))
  let barsPath = ''
  if (band) {
    for (const point of points) {
      if (!Number.isFinite(point.y)) continue
      const top = Math.min(point.y, baselineY)
      const bottom = Math.max(point.y, baselineY)
      if (bottom <= top) continue
      const x0 = round(point.x - barWidth / 2)
      const x1 = round(point.x + barWidth / 2)
      barsPath += `M${x0},${round(top)}H${x1}V${round(bottom)}H${x0}Z`
    }
  }
  const curveFactory = curves[curve]
  const linePath = variant === 'bar' ? '' : (d3Line<SparklinePoint>().defined(isDefined).x((p) => p.x).y((p) => p.y).curve(curveFactory)(points) ?? '')
  const areaPath = variant === 'area' ? (d3Area<SparklinePoint>().defined(isDefined).x((p) => p.x).y0(baselineY).y1((p) => p.y).curve(curveFactory)(points) ?? '') : ''
  return { variant, domain, baselineY, barCenters, barWidth, points, linePath, areaPath, barsPath }
}

/** Screen-reader summary, e.g. "4 points, from 10 to 30, up 200%". */
export function describeSparkline(values: readonly number[], format: (value: number) => string): string {
  const finite = values.filter(Number.isFinite)
  if (finite.length === 0) return 'No data'
  if (finite.length === 1) return `1 point: ${format(finite[0])}`
  const first = finite[0]
  const last = finite[finite.length - 1]
  let summary = `${finite.length} points, from ${format(first)} to ${format(last)}`
  if (first !== 0) {
    const change = ((last - first) / Math.abs(first)) * 100
    summary += change === 0 ? ', unchanged' : `, ${change > 0 ? 'up' : 'down'} ${Math.round(Math.abs(change))}%`
  }
  return summary
}
