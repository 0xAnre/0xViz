/**
 * Candles Data contract for Binance USD-M BTCUSDT perpetual candles.
 * Units: timestamps are UTC milliseconds; prices are USDT per BTC; volume is BTC.
 */

/** Approved candle timeframes from one minute to one week. */
export type Timeframe = '1m' | '5m' | '15m' | '30m' | '1h' | '2h' | '4h' | '1d' | '1w'

/** Approved candle timeframes in ascending duration order. */
export const TIMEFRAMES: readonly Timeframe[] = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '1d',
  '1w',
]

/** One normalised candle interval from a Candles source. */
export interface Candle {
  /** Candle open time, milliseconds since Unix epoch (UTC); identifies the candle within a series. */
  openTime: number
  /** Candle close time, milliseconds since Unix epoch (UTC). */
  closeTime: number
  /** Source venue identifier, e.g. 'binance-usdm'. */
  venue: string
  /** Instrument symbol, e.g. 'BTCUSDT'. */
  symbol: string
  /** Candle timeframe. */
  timeframe: Timeframe
  /** Opening price in quote currency (USDT) per base unit (BTC). */
  open: number
  /** Highest price in quote currency (USDT) per base unit (BTC). */
  high: number
  /** Lowest price in quote currency (USDT) per base unit (BTC). */
  low: number
  /** Closing price in quote currency (USDT) per base unit (BTC). */
  close: number
  /** Base volume (BTC) traded during the candle interval. */
  volume: number
}
