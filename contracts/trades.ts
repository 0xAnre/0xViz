/**
 * Trades Data contract for Binance USD-M BTCUSDT perpetual public trades.
 * Units: timestamps are UTC milliseconds; price is USDT per BTC; quantity is BTC.
 */
export type TradeSide = 'buy' | 'sell'

/** One normalised public trade from a Trades stream. */
export interface Trade {
  /** Exchange trade time, milliseconds since Unix epoch (UTC). */
  timestamp: number
  /** Source venue identifier, e.g. 'binance-usdm'. */
  venue: string
  /** Instrument symbol, e.g. 'BTCUSDT'. */
  symbol: string
  /** Execution price in quote currency (USDT) per base unit (BTC). */
  price: number
  /** Executed base quantity (BTC). */
  quantity: number
  /** Aggressor side: the taker's direction. */
  side: TradeSide
  /** Venue trade identifier; kept as a string to avoid integer precision loss. */
  tradeId: string
}
