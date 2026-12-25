import type { AnalysisSeries, Candle, Liquidation, LiquidationSide, Timeframe } from '../../../contracts/index.ts'

/** Approved candle-interval durations in UTC milliseconds. */
export const TIMEFRAME_MS: Readonly<Record<Timeframe, number>> = { '1m': 60_000, '5m': 300_000, '15m': 900_000, '30m': 1_800_000, '1h': 3_600_000, '2h': 7_200_000, '4h': 14_400_000, '1d': 86_400_000, '1w': 604_800_000 }
const WEEK_ANCHOR_MS = 4 * 86_400_000 // Weekly candles open Monday 00:00 UTC (four days after the Thursday epoch); all other intervals are UTC epoch-aligned.
/** One candle-interval bucket; notional is quote-currency USDT per side. */
export interface LiquidationBucket { readonly time: number; readonly longNotional: number; readonly shortNotional: number }
export interface AggregationResult { readonly buckets: readonly LiquidationBucket[]; readonly accepted: number; readonly skipped: number }
export type CandleOpenTime = Pick<Candle, 'openTime'>
export const isLiquidationSide = (value: unknown): value is LiquidationSide => value === 'long' || value === 'short'
const finitePositive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0
/** Normalised runtime guard for malformed or partial liquidation events. */
export function isValidLiquidation(event: Liquidation | null | undefined): event is Liquidation {
  if (!event) return false
  return isLiquidationSide(event.side) && Number.isFinite(event.timestamp) && event.timestamp >= 0 && finitePositive(event.price) && finitePositive(event.notional)
}
/** Aggregates long/short notional per candle-interval bucket (1w opens Monday 00:00 UTC; all other intervals are UTC epoch-aligned), sorted ascending by bucket time. */
export function aggregateLiquidations(events: readonly Liquidation[], intervalMs: number): AggregationResult {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) return { buckets: [], accepted: 0, skipped: events.length }
  const buckets = new Map<number, { long: number; short: number }>(); let accepted = 0, skipped = 0
  for (const event of events) {
    if (!isValidLiquidation(event)) { skipped += 1; continue }
    const anchor = intervalMs === TIMEFRAME_MS['1w'] ? WEEK_ANCHOR_MS : 0, time = Math.floor((event.timestamp - anchor) / intervalMs) * intervalMs + anchor, sums = buckets.get(time) ?? { long: 0, short: 0 }
    if (event.side === 'long') sums.long += event.notional; else sums.short += event.notional
    buckets.set(time, sums); accepted += 1
  }
  return { buckets: [...buckets.entries()].sort(([left], [right]) => left - right).map(([time, sums]) => ({ time, longNotional: sums.long, shortNotional: sums.short })), accepted, skipped }
}
/** Long liquidations render below zero (forced sells), short liquidations above zero; magnitudes are USDT notional. */
export function toHistogramSeries(buckets: readonly LiquidationBucket[]): readonly AnalysisSeries[] {
  return [
    { key: 'long', points: buckets.flatMap((bucket) => bucket.longNotional > 0 ? [{ time: bucket.time, value: -bucket.longNotional }] : []) },
    { key: 'short', points: buckets.flatMap((bucket) => bucket.shortNotional > 0 ? [{ time: bucket.time, value: bucket.shortNotional }] : []) },
  ]
}
