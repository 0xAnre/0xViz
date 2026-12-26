import type { Candle, Timeframe } from './candles.ts'
import type { Liquidation, LiquidationCapability } from './liquidations.ts'
import type { DataCapability, ModuleIdentity } from './module.ts'
import type { OrderBook, OrderBookCapability } from './orderBook.ts'
import type { PriceLevelProfile, PriceLevelsCapability, PriceLevelsSnapshot } from './priceLevels.ts'
import type { Trade } from './trades.ts'

/** Normalised Trades delivery callbacks for one active subscription. */
export interface TradesListener {
  /** Called once per normalised trade in arrival order. */
  onTrade(trade: Trade): void
  /** Optional transport error notification; reconnection is Connector-owned. */
  onError?(error: unknown): void
}

/** Handle for one active Trades subscription. */
export interface TradesSubscription {
  /** Stops delivery and releases this subscription. Must be idempotent. */
  unsubscribe(): void
}

/** Normalised Candles delivery callbacks for one active candle subscription. */
export interface CandlesListener {
  /**
   * Called once per normalised candle update in arrival order.
   * The same openTime may repeat while a live candle evolves.
   */
  onCandle(candle: Candle): void
  /** Optional transport error notification; reconnection is Connector-owned. */
  onError?(error: unknown): void
}

/** Handle for one active Candles subscription. */
export interface CandlesSubscription {
  /** Stops delivery and releases this subscription. Must be idempotent. */
  unsubscribe(): void
}

/** Normalised Liquidations delivery callbacks for one active subscription. */
export interface LiquidationsListener {
  /** Called once per normalised liquidation event in arrival order. */
  onLiquidation(liquidation: Liquidation): void
  /** Optional transport error notification; reconnection is Connector-owned. */
  onError?(error: unknown): void
}
/** Handle for one active Liquidations subscription. */
export interface LiquidationsSubscription {
  /** Stops delivery and releases this subscription. Must be idempotent. */
  unsubscribe(): void
}

/** Normalised Order Book delivery callbacks for one active subscription. */
export interface OrderBookListener {
  /** Called once per normalised full order book snapshot in arrival order. */
  onOrderBook(orderBook: OrderBook): void
  /** Optional transport error notification; reconnection is Connector-owned. */
  onError?(error: unknown): void
}
/** Handle for one active Order Book subscription. */
export interface OrderBookSubscription {
  /** Stops delivery and releases this subscription. Must be idempotent. */
  unsubscribe(): void
}

/** Normalised Price Levels callbacks for one active subscription; unsubscribe is idempotent. */
export interface PriceLevelsListener { onPriceLevels(snapshot: PriceLevelsSnapshot): void; onError?(error: unknown): void }
export interface PriceLevelsSubscription { unsubscribe(): void }

/**
 * Optional older-page request for candle history; omitted callers still receive the latest window.
 * An older page contains only candles strictly older than `before`, so the engine can prepend it.
 */
export interface CandleHistoryPageRequest {
  /** Exclusive upper openTime boundary in epoch milliseconds; only candles with openTime < before qualify. */
  before: number
  /** Maximum number of older candles to return for this page; a positive safe integer. */
  limit: number
}

/**
 * Connector contract: owns one source's transport, reconnects and normalisation.
 * Connectors never depend on Tools, Canvas or the engine.
 */
export interface Connector {
  /** Stable identity shared with the Connector's registry metadata record. */
  readonly identity: ModuleIdentity
  /** Declared data types and instruments this Connector can supply. */
  readonly availableData: readonly DataCapability[]
  /** Declared extended Order Book capabilities and instruments this Connector can supply. */
  readonly orderBookAvailableData?: readonly OrderBookCapability[]
  /** Declared extended Liquidations capabilities and instruments this Connector can supply. */
  readonly liquidationAvailableData?: readonly LiquidationCapability[]
  /** Declared extended Price Levels capabilities, instruments and supported profiles. */
  readonly priceLevelsAvailableData?: readonly PriceLevelsCapability[]
  /**
   * Subscribes to normalised Trades for one declared instrument.
   * Never called for an instrument outside `availableData`.
   */
  subscribeTrades(instrument: string, listener: TradesListener): TradesSubscription
  /**
   * Required when this Connector declares a 'candles' capability.
   * Fetches normalised history sorted ascending by openTime with one candle per openTime.
   * With an `older` page request, returns at most `older.limit` candles strictly older than
   * `older.before`; without it, the latest history window is unchanged. Rejects when history
   * cannot be loaded; never returns synthetic candles.
   */
  fetchCandleHistory?(instrument: string, timeframe: Timeframe, older?: CandleHistoryPageRequest): Promise<readonly Candle[]>
  /**
   * Required when this Connector declares a 'candles' capability.
   * Subscribes to normalised live candle updates for one declared instrument and timeframe.
   */
  subscribeCandles?(instrument: string, timeframe: Timeframe, listener: CandlesListener): CandlesSubscription
  /** Required when this Connector declares an 'orderBook' capability; subscribes to normalised full order book snapshots. */
  subscribeOrderBook?(instrument: string, listener: OrderBookListener): OrderBookSubscription
  /** Required when this Connector declares a 'liquidations' capability; subscribes to normalised live liquidation events. */
  subscribeLiquidations?(instrument: string, listener: LiquidationsListener): LiquidationsSubscription
  /** Required when this Connector declares a 'priceLevels' capability; subscribes to one normalised profile stream. */
  subscribePriceLevels?(instrument: string, profile: PriceLevelProfile, listener: PriceLevelsListener): PriceLevelsSubscription
}
