import type { DataCapability, ModuleIdentity } from './module.ts'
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

/**
 * Connector contract: owns one source's transport, reconnects and normalisation.
 * Connectors never depend on Tools, Canvas or the engine.
 */
export interface Connector {
  /** Stable identity shared with the Connector's registry metadata record. */
  readonly identity: ModuleIdentity
  /** Declared data types and instruments this Connector can supply. */
  readonly availableData: readonly DataCapability[]
  /**
   * Subscribes to normalised Trades for one declared instrument.
   * Never called for an instrument outside `availableData`.
   */
  subscribeTrades(instrument: string, listener: TradesListener): TradesSubscription
}
