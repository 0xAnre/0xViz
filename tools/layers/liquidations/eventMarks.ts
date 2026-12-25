import type { ISeriesApi, ISeriesMarkersPluginApi, SeriesMarker, Time, UTCTimestamp } from 'lightweight-charts'
import type { Liquidation, LiquidationSide } from '../../../contracts/index.ts'
import { isValidLiquidation, type CandleOpenTime } from './aggregation.ts'

type LightweightChartsModule = typeof import('lightweight-charts')
export type LiquidationMarkersPlugin = ISeriesMarkersPluginApi<Time>
/** One mapped event mark at its corresponding candle open time and event price (UTC milliseconds). */
export interface LiquidationEventMark { readonly time: number; readonly price: number; readonly side: LiquidationSide }
export interface EventMarksResult { readonly marks: readonly LiquidationEventMark[]; readonly matched: number; readonly skipped: number }
export interface LiquidationTheme { readonly long: string; readonly short: string }
export const liquidationMarkerColor = (side: LiquidationSide, theme: LiquidationTheme): string => side === 'long' ? theme.long : theme.short
export const liquidationMarkerShape = (side: LiquidationSide): 'arrowDown' | 'arrowUp' => side === 'long' ? 'arrowDown' : 'arrowUp'
/** Maps each event into the candle interval containing it; events without a matching loaded candle are skipped. */
export function mapLiquidationEventMarks(events: readonly Liquidation[], candles: readonly CandleOpenTime[], intervalMs: number): EventMarksResult {
  const times = [...new Set(candles.map((candle) => candle.openTime).filter((time) => Number.isFinite(time)))].sort((left, right) => left - right)
  if (times.length === 0 || !Number.isFinite(intervalMs) || intervalMs <= 0) return { marks: [], matched: 0, skipped: events.length }
  const marks: LiquidationEventMark[] = []; let matched = 0, skipped = 0
  for (const event of events) {
    if (!isValidLiquidation(event)) { skipped += 1; continue }
    let low = 0, high = times.length - 1, found = -1
    while (low <= high) { const mid = (low + high) >> 1; if (times[mid] <= event.timestamp) { found = mid; low = mid + 1 } else high = mid - 1 }
    if (found < 0 || event.timestamp >= times[found] + intervalMs) { skipped += 1; continue }
    marks.push({ time: times[found], price: event.price, side: event.side }); matched += 1
  }
  marks.sort((left, right) => left.time - right.time || left.price - right.price || left.side.localeCompare(right.side))
  return { marks, matched, skipped }
}
/** Maps layer marks onto native Lightweight Charts price-anchored series markers. */
export function toSeriesMarkers(marks: readonly LiquidationEventMark[], theme: LiquidationTheme): SeriesMarker<Time>[] {
  return marks.map((mark) => ({ time: Math.floor(mark.time / 1000) as UTCTimestamp, position: 'atPriceMiddle', shape: liquidationMarkerShape(mark.side), color: liquidationMarkerColor(mark.side, theme), price: mark.price, size: 1 }))
}
export function updateLiquidationMarkers(plugin: Pick<LiquidationMarkersPlugin, 'setMarkers'>, marks: readonly LiquidationEventMark[], theme: LiquidationTheme, visible = true): void {
  plugin.setMarkers(visible ? toSeriesMarkers(marks, theme) : [])
}
/** Creates the native markers plugin for the candle price pane; callers own detach and visibility updates. */
export function applyLiquidationMarkers(lwc: LightweightChartsModule, priceSeries: ISeriesApi<'Candlestick'>, marks: readonly LiquidationEventMark[], theme: LiquidationTheme, visible = true): LiquidationMarkersPlugin {
  return lwc.createSeriesMarkers(priceSeries, visible ? toSeriesMarkers(marks, theme) : [])
}
