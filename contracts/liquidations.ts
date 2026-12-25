/**
 * Liquidations Data contract for completed forced-liquidation events, normalised across sources.
 * Units: timestamps UTC ms; price quote currency per base unit (USDT per BTC);
 * quantity base-asset units (BTC); notional quote-currency value (USDT).
 */
/** Side of the liquidated position: a forced SELL order closes a long, a forced BUY closes a short. */
export type LiquidationSide = 'long' | 'short'
/** One normalised completed liquidation event. */
export interface Liquidation {
  /** Execution time, milliseconds since Unix epoch (UTC). */
  timestamp: number
  /** Source venue identifier, e.g. 'binance-usdm'. */
  venue: string
  /** Instrument symbol, e.g. 'BTCUSDT'. */
  symbol: string
  /** Side of the liquidated position. */
  side: LiquidationSide
  /** Liquidation execution price in quote currency (USDT) per base unit (BTC). */
  price: number
  /** Liquidated base quantity (BTC). */
  quantity: number
  /** Positive quote-currency notional value (USDT) of the liquidated quantity. */
  notional: number
}
/** Extended capability declaration for a Liquidations source (outside the base DataType union). */
export interface LiquidationCapability {
  readonly dataType: 'liquidations'
  readonly instruments: readonly string[]
}
