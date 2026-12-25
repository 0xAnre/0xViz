/**
 * Simplified 0xViz-owned Sparkline adapted from Bklit UI's Line/Area/Bar
 * sparkline pattern (https://github.com/bklit/bklit-ui), without animation or hover.
 * MIT License, Copyright (c) 2026 uixmat. See THIRD_PARTY_NOTICES.md.
 */
import { SPARKLINE_HEIGHT, SPARKLINE_WIDTH, memoizedSparklineLayout, describeSparkline, type SparklineCurve, type SparklineVariant } from './sparklineGeometry'

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
export const formatCompactValue = (value: number): string => compact.format(value)

export interface SparklineProps {
  values: readonly number[]
  variant?: SparklineVariant
  curve?: SparklineCurve
  height?: number
  color?: string
  format?: (value: number) => string
  ariaLabel?: string
  className?: string
}

/** Pure presentational, responsive (SVG viewBox) Line, Area or Bar sparkline. */
export function Sparkline({
  values, variant = 'line', curve = 'monotone', height = SPARKLINE_HEIGHT, color = 'var(--chart-1)',
  format = formatCompactValue, ariaLabel, className,
}: SparklineProps) {
  const layout = memoizedSparklineLayout(values, { variant, curve, width: SPARKLINE_WIDTH, height })
  const classes = className ? `block w-full ${className}` : 'block w-full'
  return (
    <svg
      role="img" aria-label={ariaLabel ?? describeSparkline(values, format)}
      viewBox={`0 0 ${SPARKLINE_WIDTH} ${height}`} preserveAspectRatio="none" width="100%" height={height}
      className={classes} data-sparkline={variant}
    >
      {variant === 'bar' && layout.barsPath ? <path d={layout.barsPath} fill={color} /> : null}
      {variant === 'area' && layout.areaPath ? <path d={layout.areaPath} fill={color} fillOpacity={0.18} /> : null}
      {variant !== 'bar' && layout.linePath ? (
        <path d={layout.linePath} fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      ) : null}
    </svg>
  )
}
