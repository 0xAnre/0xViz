/**
 * Funding Rate Data contract for perpetual contracts, normalised across sources.
 * Units: timestamps are UTC milliseconds; fundingRate is a decimal fraction per funding
 * interval (0.0001 = 0.01%).
 */

/** One normalised funding-rate observation for a perpetual contract. */
export interface FundingRate {
  /** Observation time, milliseconds since Unix epoch (UTC). */
  timestamp: number
  /** Source venue identifier, e.g. 'binance-usdm'. */
  venue: string
  /** Instrument symbol, e.g. 'BTCUSDT'. */
  symbol: string
  /** Funding rate for the funding interval as a decimal fraction (0.0001 = 0.01%). */
  fundingRate: number
  /** Next funding settlement time, milliseconds since Unix epoch (UTC), when the source supplies it. */
  nextFundingTime?: number
}
