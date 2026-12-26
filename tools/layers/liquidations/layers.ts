import type { AnalysisSeriesDescriptor, LayerAttachment, Liquidation, LiquidationsSubscription } from '../../../contracts/index.ts'
import type { LiquidationsEngine, LiquidationsStreamRequest, StreamSettings } from '../../../engine/index.ts'
import type { ChartLayerSeries } from '../../chart/chartHost.ts'
import { aggregateLiquidations, toHistogramSeries, type AggregationResult, type CandleOpenTime, type LiquidationBucket } from './aggregation.ts'
import { mapLiquidationEventMarks, sanitizeLiquidationEventMarksSettings, type EventMarksResult, type LiquidationEventMark, type LiquidationTheme } from './eventMarks.ts'

export const AGGREGATED_LIQUIDATIONS_ID = 'aggregated-liquidations', LIQUIDATION_EVENT_MARKS_ID = 'liquidation-event-marks'
export const AGGREGATED_LIQUIDATIONS_NAME = 'Aggregated Liquidations', LIQUIDATION_EVENT_MARKS_NAME = 'Liquidation Event Marks'
/** Histogram series order maps the first series to long (down/red) and the second to short (up/green) semantic tokens. */
export const LIQUIDATION_DESCRIPTORS: readonly AnalysisSeriesDescriptor[] = [{ key: 'long', label: 'Long liquidations', kind: 'histogram' }, { key: 'short', label: 'Short liquidations', kind: 'histogram' }]
export interface LiquidationColors extends LiquidationTheme { readonly paneSeparator: string; readonly paneSeparatorHover: string; readonly lineWidth?: number }
export interface LiquidationAnalysisColors { readonly series: readonly string[]; readonly paneSeparator: string; readonly paneSeparatorHover: string; readonly lineWidth?: number }
/** Theme-aware semantic palette: long liquidations use the --long token, short liquidations the --short token. */
export function liquidationAnalysisColors(colors: LiquidationColors): LiquidationAnalysisColors {
  return { series: [colors.long, colors.short], paneSeparator: colors.paneSeparator, paneSeparatorHover: colors.paneSeparatorHover, ...(colors.lineWidth === undefined ? {} : { lineWidth: colors.lineWidth }) }
}
export interface LiquidationSource { readonly connectorId: string; readonly dataType: 'liquidations'; readonly instrument: string }
export type LiquidationLayerState = 'idle' | 'loading' | 'live' | 'error' | 'unavailable'
export interface LiquidationLayerStatus {
  readonly id: string; readonly label: string; readonly source: LiquidationSource; readonly status: LiquidationLayerState
  readonly message?: string; readonly eventCount: number; readonly pointCount: number; readonly skippedCount: number
}
export interface LiquidationEventMarksLayer { readonly attachment: LayerAttachment; readonly marks: readonly LiquidationEventMark[] }
export interface LiquidationLayersSnapshot {
  readonly aggregated: ChartLayerSeries; readonly eventMarks: LiquidationEventMarksLayer; readonly statuses: readonly [LiquidationLayerStatus, LiquidationLayerStatus]
  readonly buckets: readonly LiquidationBucket[]; readonly marks: EventMarksResult; readonly intervalMs: number
}
export interface LiquidationLayersOptions {
  readonly engine: LiquidationsEngine; readonly connectorId: string; readonly instrument: string; readonly intervalMs: number
  readonly settings?: StreamSettings; readonly candles?: readonly CandleOpenTime[]; readonly maxEvents?: number
  /** Saved Liquidation Event Marks settings (0xDeck defaults when absent); sanitized once per controller. */
  readonly eventMarksSettings?: unknown
}
export interface LiquidationLayersController {
  snapshot(): LiquidationLayersSnapshot; subscribe(listener: (snapshot: LiquidationLayersSnapshot) => void): () => void
  start(): void; stop(): void; setCandles(candles: readonly CandleOpenTime[]): void; setIntervalMs(intervalMs: number): void
}
/** One shared liquidations subscription feeds both layers; snapshots are immutable and computed once per update. */
export function createLiquidationLayers(options: LiquidationLayersOptions): LiquidationLayersController {
  const requestedMaxEvents = options.maxEvents, maxEvents = requestedMaxEvents !== undefined && Number.isFinite(requestedMaxEvents) && requestedMaxEvents >= 1 ? Math.floor(requestedMaxEvents) : 4096, source: LiquidationSource = { connectorId: options.connectorId, dataType: 'liquidations', instrument: options.instrument }
  const eventMarksSettings = sanitizeLiquidationEventMarksSettings(options.eventMarksSettings)
  const listeners = new Set<(snapshot: LiquidationLayersSnapshot) => void>()
  let intervalMs = options.intervalMs, candles = [...(options.candles ?? [])], events: Liquidation[] = [], started = false, error: string | undefined, unavailable: string | undefined, subscription: LiquidationsSubscription | undefined
  const invalidReason = (): string | undefined =>
    !options.connectorId.trim() || !options.instrument.trim() ? 'Select a connector and instrument for liquidations.' : !Number.isFinite(intervalMs) || intervalMs <= 0 ? 'Select a valid candle interval for liquidations.' : undefined
  const statusFor = (id: string, label: string, pointCount: number, skippedCount: number): LiquidationLayerStatus => {
    let status: LiquidationLayerState = started ? 'loading' : 'idle', message: string | undefined
    if (error !== undefined) { status = 'error'; message = error }
    else if (unavailable !== undefined) { status = 'unavailable'; message = unavailable }
    else if (started && events.length > 0 && id === LIQUIDATION_EVENT_MARKS_ID && candles.length === 0) { status = 'unavailable'; message = 'No candles loaded to place liquidation event marks.' }
    else if (started && events.length > 0) status = 'live'
    else if (started) message = 'Waiting for liquidation events…'
    return { id, label, source, status, ...(message === undefined ? {} : { message }), eventCount: events.length, pointCount, skippedCount }
  }
  const build = (): LiquidationLayersSnapshot => {
    const aggregation: AggregationResult = aggregateLiquidations(events, intervalMs), marks = mapLiquidationEventMarks(events, candles, intervalMs, eventMarksSettings), series = toHistogramSeries(aggregation.buckets)
    const aggregated: ChartLayerSeries = {
      attachment: { id: `${AGGREGATED_LIQUIDATIONS_ID}-1`, moduleId: AGGREGATED_LIQUIDATIONS_ID, placement: 'pane', settings: { intervalMs }, visible: true, paneOrder: 1 },
      descriptors: LIQUIDATION_DESCRIPTORS, series,
    }
    const eventMarks: LiquidationEventMarksLayer = {
      attachment: { id: `${LIQUIDATION_EVENT_MARKS_ID}-1`, moduleId: LIQUIDATION_EVENT_MARKS_ID, placement: 'overlay', settings: { intervalMs, ...eventMarksSettings }, visible: true }, marks: marks.marks,
    }
    const statuses = [
      statusFor(AGGREGATED_LIQUIDATIONS_ID, AGGREGATED_LIQUIDATIONS_NAME, series.reduce((total, item) => total + item.points.length, 0), aggregation.skipped),
      statusFor(LIQUIDATION_EVENT_MARKS_ID, LIQUIDATION_EVENT_MARKS_NAME, marks.marks.length, marks.skipped),
    ] as const
    return { aggregated, eventMarks, statuses, buckets: aggregation.buckets, marks, intervalMs }
  }
  let current = build()
  const publish = () => { current = build(); for (const listener of [...listeners]) { try { listener(current) } catch { /* subscriber failures must not break the shared stream */ } } }
  return {
    snapshot: () => current,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    start() {
      if (started) return
      started = true; error = undefined; unavailable = invalidReason()
      if (unavailable !== undefined) { publish(); return }
      publish()
      const request: LiquidationsStreamRequest = { connectorId: options.connectorId, dataType: 'liquidations', instrument: options.instrument, ...(options.settings === undefined ? {} : { settings: options.settings }) }
      subscription = options.engine.subscribeLiquidations(request, {
        onLiquidation: (liquidation) => {
          if (!started) return
          events.push(liquidation); if (events.length > maxEvents) events.splice(0, events.length - maxEvents)
          error = undefined; publish()
        },
        onError: (cause) => { if (!started) return; error = cause instanceof Error ? cause.message : 'Liquidation stream failed.'; publish() },
      })
    },
    stop() {
      if (!started) return
      const active = subscription; subscription = undefined; started = false; error = undefined; unavailable = undefined; events = []
      publish(); try { active?.unsubscribe() } catch { /* teardown stays isolated from the next subscription */ }
    },
    setCandles(next) { candles = [...next]; publish() },
    setIntervalMs(next) { intervalMs = next; if (started) unavailable = invalidReason(); publish() },
  }
}
