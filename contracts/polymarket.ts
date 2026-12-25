/**
 * Polymarket market and outcome-instrument metadata contract for prediction-market sources.
 * Units: timestamps are UTC milliseconds.
 */

/** One tradable outcome-token instrument of a Polymarket market. */
export interface PolymarketInstrument {
  /** Outcome instrument handle used for selection, e.g. 'WILL_TRUMP_VISIT_CHINA_BY_OCTOBER_31:YES'. */
  symbol: string
  /** CLOB outcome token ID; venue-native identifier kept as a string to avoid precision loss. */
  tokenId: string
  /** Human-readable outcome label, e.g. 'Yes' or 'No'. */
  label: string
}

/** Normalised metadata for one Polymarket market and its outcome instruments. */
export interface PolymarketMarket {
  /** Polymarket condition ID (bytes32 hex) uniquely identifying the market. */
  conditionId: string
  /** Market slug as published by Polymarket. */
  slug: string
  /** Human-readable market question. */
  question: string
  /** Outcome-token instruments in source outcome order. */
  outcomes: readonly PolymarketInstrument[]
  /** True while the market accepts orders. */
  active: boolean
  /** True once the market is resolved. */
  resolved: boolean
  /** Market end time, milliseconds since Unix epoch (UTC), when the source supplies it. */
  endTime?: number
}
