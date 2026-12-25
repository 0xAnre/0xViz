/**
 * Open Interest Data contract for perpetual contracts, normalised across sources.
 * Units: timestamps are UTC milliseconds; openInterestAmount is base-asset quantity (BTC);
 * openInterestValue, when present, is quote-currency notional (USDT).
 */

/** One normalised open-interest observation for a perpetual contract. */
export interface OpenInterest {
  /** Observation time, milliseconds since Unix epoch (UTC). */
  timestamp: number
  /** Source venue identifier, e.g. 'binance-usdm'. */
  venue: string
  /** Instrument symbol, e.g. 'BTCUSDT'. */
  symbol: string
  /** Total outstanding open interest in base-asset units (BTC). */
  openInterestAmount: number
  /** Open interest notional value in quote currency (USDT), when the source supplies it. */
  openInterestValue?: number
}
