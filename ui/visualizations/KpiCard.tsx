/**
 * Simplified 0xViz-owned KPI Card adapted from Bklit UI's stat-card / KPI
 * sparkline recipe (https://github.com/bklit/bklit-ui), without hover or animation.
 * MIT License, Copyright (c) 2026 uixmat. See THIRD_PARTY_NOTICES.md.
 */
import { Sparkline, formatCompactValue } from './Sparkline'
import type { SparklineVariant } from './sparklineGeometry'

export const formatPercentChange = (change: number): string => `${change > 0 ? '+' : ''}${change.toFixed(1)}%`

export interface KpiCardProps {
  label: string
  value: number
  change?: number
  format?: (value: number) => string
  formatChange?: (change: number) => string
  /** Numeric series for the Sparkline; omitted or empty renders no chart. */
  values?: readonly number[]
  sparklineVariant?: SparklineVariant
  sparklineColor?: string
  className?: string
}

/** Pure presentational KPI Card: label, value, optional change and Sparkline variant. */
export function KpiCard({
  label, value, change, format = formatCompactValue, formatChange = formatPercentChange,
  values, sparklineVariant = 'line', sparklineColor = 'var(--chart-1)', className,
}: KpiCardProps) {
  const changeValue = typeof change === 'number' && Number.isFinite(change) ? change : undefined
  const tone = changeValue === undefined || changeValue === 0 ? 'text-muted-foreground' : changeValue > 0 ? 'text-up' : 'text-down'
  const card = 'flex flex-col gap-2 rounded-lg bg-card p-3 text-card-foreground ring-1 ring-foreground/10'
  return (
    <section className={className ? `${card} ${className}` : card} aria-label={`${label} KPI`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs text-muted-foreground">{label}</span>
        {changeValue !== undefined ? (
          <span className={`shrink-0 text-xs tabular-nums ${tone}`} data-kpi-change="">{formatChange(changeValue)}</span>
        ) : null}
      </div>
      <span className="text-2xl font-semibold leading-none tracking-tight tabular-nums" data-kpi-value="">{format(value)}</span>
      {values && values.length > 0 ? <Sparkline values={values} variant={sparklineVariant} color={sparklineColor} format={format} /> : null}
    </section>
  )
}
