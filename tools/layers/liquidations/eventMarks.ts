import type { ISeriesApi, ISeriesMarkersPluginApi, SeriesMarker, Time, UTCTimestamp } from 'lightweight-charts'
import type { Liquidation, LiquidationSide } from '../../../contracts/index.ts'
import { isValidLiquidation, type CandleOpenTime } from './aggregation.ts'

type LightweightChartsModule = typeof import('lightweight-charts')
export type LiquidationMarkersPlugin = ISeriesMarkersPluginApi<Time>
/** One mapped event mark at its corresponding candle open time, event price (UTC milliseconds) and bounded native marker size. */
export interface LiquidationEventMark { readonly time: number; readonly price: number; readonly side: LiquidationSide; readonly notional: number; readonly size: number }
/** `matched`/`skipped` keep their meaning; `filtered` counts events hidden by the notional threshold or a side toggle. */
export interface EventMarksResult { readonly marks: readonly LiquidationEventMark[]; readonly matched: number; readonly skipped: number; readonly filtered: number }
export interface LiquidationTheme { readonly long: string; readonly short: string }
export const liquidationMarkerColor = (side: LiquidationSide, theme: LiquidationTheme): string => side === 'long' ? theme.long : theme.short
export const liquidationMarkerShape = (side: LiquidationSide): 'arrowDown' | 'arrowUp' => side === 'long' ? 'arrowDown' : 'arrowUp'
/** 0xDeck Liquidation Event Marks settings: notional filter, independent side toggles and the label notional threshold (USD). */
export interface LiquidationEventMarksSettings { readonly minNotionalUsd: number; readonly showLong: boolean; readonly showShort: boolean; readonly labelThresholdUsd: number }
/** 0xDeck defaults: draw events from $100k, both sides, persistent labels from $5M. */
export const DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS: LiquidationEventMarksSettings = { minNotionalUsd: 100_000, showLong: true, showShort: true, labelThresholdUsd: 5_000_000 }
/** Lowest accepted filter threshold; the size scale anchors here, so a threshold at or below zero would have no geometry. */
export const LIQUIDATION_EVENT_MARKS_MIN_THRESHOLD_USD = 1_000
/** Highest accepted threshold; well above any single BTCUSDT force order. */
export const LIQUIDATION_EVENT_MARKS_MAX_THRESHOLD_USD = 1_000_000_000
const readThreshold = (value: unknown, fallback: number, minimumUsd: number): number => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN
  return Number.isFinite(parsed) ? Math.min(LIQUIDATION_EVENT_MARKS_MAX_THRESHOLD_USD, Math.max(minimumUsd, Math.round(parsed))) : fallback
}
const readBoolean = (value: unknown, fallback: boolean): boolean => typeof value === 'boolean' ? value : fallback
/** Sanitizes one saved settings object: invalid numbers fall back per field, thresholds clamp into range and side toggles keep their default. */
export function sanitizeLiquidationEventMarksSettings(value: unknown): LiquidationEventMarksSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS }
  const record = value as Record<string, unknown>
  return {
    minNotionalUsd: readThreshold(record.minNotionalUsd, DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS.minNotionalUsd, LIQUIDATION_EVENT_MARKS_MIN_THRESHOLD_USD),
    showLong: readBoolean(record.showLong, DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS.showLong),
    showShort: readBoolean(record.showShort, DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS.showShort),
    labelThresholdUsd: readThreshold(record.labelThresholdUsd, DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS.labelThresholdUsd, 0),
  }
}
/** True when the event side is enabled by the two independent toggles. */
export const liquidationEventMarkSideVisible = (side: LiquidationSide, settings: LiquidationEventMarksSettings): boolean => side === 'long' ? settings.showLong : settings.showShort
/** Log decades the native marker size scale spans, as in 0xDeck: 1× (the filter anchor) to 100× the threshold. */
export const LIQUIDATION_EVENT_MARK_LOG_DECADES = 2
export const LIQUIDATION_EVENT_MARK_MIN_SIZE = 1
export const LIQUIDATION_EVENT_MARK_MAX_SIZE = 4
/** Log10 of `notional / threshold` clamped to `[0, ∞)`; non-finite or sub-anchor input anchors at 0. */
export function liquidationEventMarkLogDecades(notional: number, thresholdUsd: number): number {
  if (!Number.isFinite(notional) || !Number.isFinite(thresholdUsd) || notional <= 0 || thresholdUsd <= 0) return 0
  const decades = Math.log10(notional / thresholdUsd)
  return Number.isFinite(decades) && decades > 0 ? decades : 0
}
/** Bounded native series marker size: 1 at the filter anchor and 4 at ≥100× the anchor; native markers expose no length, thickness or opacity channel. */
export function liquidationEventMarkSize(notional: number, thresholdUsd: number): number {
  const capped = Math.min(1, liquidationEventMarkLogDecades(notional, thresholdUsd) / LIQUIDATION_EVENT_MARK_LOG_DECADES)
  return LIQUIDATION_EVENT_MARK_MIN_SIZE + (LIQUIDATION_EVENT_MARK_MAX_SIZE - LIQUIDATION_EVENT_MARK_MIN_SIZE) * capped
}
/** Maps each event into the candle interval containing it; events without a matching loaded candle are skipped and settings-hidden events are filtered. */
export function mapLiquidationEventMarks(events: readonly Liquidation[], candles: readonly CandleOpenTime[], intervalMs: number, settings?: unknown): EventMarksResult {
  const times = [...new Set(candles.map((candle) => candle.openTime).filter((time) => Number.isFinite(time)))].sort((left, right) => left - right)
  if (times.length === 0 || !Number.isFinite(intervalMs) || intervalMs <= 0) return { marks: [], matched: 0, skipped: events.length, filtered: 0 }
  const resolved = sanitizeLiquidationEventMarksSettings(settings)
  const marks: LiquidationEventMark[] = []; let matched = 0, skipped = 0, filtered = 0
  for (const event of events) {
    if (!isValidLiquidation(event)) { skipped += 1; continue }
    // Threshold and side toggles are a display filter over valid events; an event exactly at the threshold is drawn.
    if (event.notional < resolved.minNotionalUsd || !liquidationEventMarkSideVisible(event.side, resolved)) { filtered += 1; continue }
    let low = 0, high = times.length - 1, found = -1
    while (low <= high) { const mid = (low + high) >> 1; if (times[mid] <= event.timestamp) { found = mid; low = mid + 1 } else high = mid - 1 }
    if (found < 0 || event.timestamp >= times[found] + intervalMs) { skipped += 1; continue }
    marks.push({ time: times[found], price: event.price, side: event.side, notional: event.notional, size: liquidationEventMarkSize(event.notional, resolved.minNotionalUsd) }); matched += 1
  }
  marks.sort((left, right) => left.time - right.time || left.price - right.price || left.side.localeCompare(right.side))
  return { marks, matched, skipped, filtered }
}
/** Maps layer marks onto native Lightweight Charts price-anchored series markers, carrying the bounded notional-derived size. */
export function toSeriesMarkers(marks: readonly LiquidationEventMark[], theme: LiquidationTheme): SeriesMarker<Time>[] {
  return marks.map((mark) => ({ time: Math.floor(mark.time / 1000) as UTCTimestamp, position: 'atPriceMiddle', shape: liquidationMarkerShape(mark.side), color: liquidationMarkerColor(mark.side, theme), price: mark.price, size: mark.size }))
}
export function updateLiquidationMarkers(plugin: Pick<LiquidationMarkersPlugin, 'setMarkers'>, marks: readonly LiquidationEventMark[], theme: LiquidationTheme, visible = true): void {
  plugin.setMarkers(visible ? toSeriesMarkers(marks, theme) : [])
}
/** Creates the native markers plugin for the candle price pane; callers own detach and visibility updates. */
export function applyLiquidationMarkers(lwc: LightweightChartsModule, priceSeries: ISeriesApi<'Candlestick'>, marks: readonly LiquidationEventMark[], theme: LiquidationTheme, visible = true): LiquidationMarkersPlugin {
  return lwc.createSeriesMarkers(priceSeries, visible ? toSeriesMarkers(marks, theme) : [])
}
