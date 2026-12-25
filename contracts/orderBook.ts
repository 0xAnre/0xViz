/**
 * Order Book Data contract for full resting bid/ask snapshots.
 * Units: timestamps UTC ms; price USDT per BTC; quantity BTC.
 */
export interface OrderBookLevel {
  price: number
  quantity: number
}
/** One normalised full snapshot; bids descend and asks ascend from best price; a newer snapshot replaces the book. */
export interface OrderBook {
  timestamp: number
  venue: string
  symbol: string
  bids: readonly OrderBookLevel[]
  asks: readonly OrderBookLevel[]
}
/** Extended capability declaration for an Order Book source (outside the base DataType union). */
export interface OrderBookCapability {
  readonly dataType: 'orderBook'
  readonly instruments: readonly string[]
}
