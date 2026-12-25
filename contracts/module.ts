import type { AccountFillsCapability } from './accountFills.ts'
import type { LiquidationCapability } from './liquidations.ts'
import type { OrderBookCapability } from './orderBook.ts'
import type { PriceLevelsCapability } from './priceLevels.ts'

/** Base data kinds declared by Tools and Connectors. */
export type DataType = 'trades' | 'candles'

/** Extended connector capability data types outside the base DataType union. */
export type ExtendedDataType =
  | 'orderBook'
  | 'liquidations'
  | 'openInterest'
  | 'fundingRate'
  | 'accountFills'
  | 'priceLevels'
  | 'markets'

/** A data type and the instruments a module supports or supplies for it. */
export interface DataCapability {
  dataType: DataType
  /** Instrument symbols, e.g. 'BTCUSDT'. */
  instruments: readonly string[]
}

/** Extended Open Interest capability declaration for a Connector. */
export interface OpenInterestCapability {
  readonly dataType: 'openInterest'
  readonly instruments: readonly string[]
}

/** Extended Funding Rate capability declaration for a Connector. */
export interface FundingRateCapability {
  readonly dataType: 'fundingRate'
  readonly instruments: readonly string[]
}

/** Extended Polymarket market-metadata capability; instruments are runtime-loaded outcome symbols. */
export interface PolymarketMarketsCapability {
  readonly dataType: 'markets'
  readonly instruments: readonly string[]
}

/** Extended capability record typed on Connector metadata outside the base DataCapability union. */
export type ExtendedConnectorCapability =
  | OrderBookCapability
  | LiquidationCapability
  | PriceLevelsCapability
  | AccountFillsCapability
  | OpenInterestCapability
  | FundingRateCapability
  | PolymarketMarketsCapability

/** Type of a registered module. */
export type ModuleType = 'tool' | 'connector' | 'indicator' | 'drawing-tool' | 'layer'

/** Stable identity shared by every registered module and its implementation contract. */
export interface ModuleIdentity {
  /** Unique module ID, e.g. 'kpi-card'; must be unique in the registry. */
  id: string
  /** Human-readable name shown in registry metadata listings. */
  displayName: string
  /** Module version. */
  version: string
  /** Module author. */
  author: string
}

interface ModuleMetadataBase extends ModuleIdentity {
  type: ModuleType
}

/** Tool metadata: capabilities are the data this Tool can display. */
export interface ToolMetadata extends ModuleMetadataBase {
  type: 'tool'
  capabilities: readonly DataCapability[]
}

/** Connector metadata: base DataCapability data plus typed extended capabilities this Connector can supply. */
export interface ConnectorMetadata extends ModuleMetadataBase {
  type: 'connector'
  capabilities: readonly DataCapability[]
  extendedCapabilities?: readonly ExtendedConnectorCapability[]
}

/** Indicator metadata; typed inputs, parameters and outputs live on the Indicator contract. */
export interface IndicatorMetadata extends ModuleMetadataBase {
  type: 'indicator'
  capabilities: readonly string[]
}

/** Drawing Tool metadata; lifecycle and interaction hooks live on the DrawingTool contract. */
export interface DrawingToolMetadata extends ModuleMetadataBase {
  type: 'drawing-tool'
  capabilities: readonly string[]
}

/** Layer metadata; rendering and data-source wiring live outside the static metadata record. */
export interface LayerMetadata extends ModuleMetadataBase {
  type: 'layer'
  capabilities: readonly string[]
}

/** One metadata record in the static module registry. */
export type ModuleMetadata =
  | ToolMetadata
  | ConnectorMetadata
  | IndicatorMetadata
  | DrawingToolMetadata
  | LayerMetadata

/** One selected Tool × Connector × Data instance binding. */
export interface DataSelection {
  /** Module ID of the Connector supplying the data. */
  connectorId: string
  /** Selected data type. */
  dataType: DataType
  /** Selected instrument symbol, e.g. 'BTCUSDT'. */
  instrument: string
}
