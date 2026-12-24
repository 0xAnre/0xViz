import type { Candle, Timeframe } from './candles.ts'
import type { DataSelection } from './module.ts'

/**
 * Identifies one shared merged candle series by source connector, instrument and timeframe.
 * The Shared Data Engine matches consumers by this key.
 */
export interface CandleSeriesRequest extends DataSelection {
  /** Candles are the data type of every candle series. */
  dataType: 'candles'
  /** Candle timeframe for the series. */
  timeframe: Timeframe
}

/** Stable serialized key used to share one candle series across consumers. */
export function candleSeriesKey(request: CandleSeriesRequest): string {
  return JSON.stringify([request.connectorId, request.dataType, request.instrument, request.timeframe])
}

/** Delivery callbacks for one active merged candle-series subscription. */
export interface CandleSeriesListener {
  /**
   * Called with the complete merged series sorted ascending by openTime whenever it changes:
   * once history and buffered live updates have merged, then after each live update.
   */
  onCandles(candles: readonly Candle[]): void
  /** Optional error notification; failures stay isolated to this series. */
  onError?(error: unknown): void
}

/** Handle for one active merged candle-series subscription. */
export interface CandleSeriesSubscription {
  /** Stops delivery and releases this consumer. Must be idempotent. */
  unsubscribe(): void
}

/**
 * Minimal merged-series subscription interface implemented by the Shared Data Engine
 * and consumed by Tools. Matching requests share one merged series and one upstream subscription.
 */
export interface CandleSeriesEngine {
  /**
   * Subscribes one consumer to the merged series identified by the request's source,
   * instrument and timeframe.
   */
  subscribeCandles(request: CandleSeriesRequest, listener: CandleSeriesListener): CandleSeriesSubscription
}
