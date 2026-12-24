/** Data kinds declared by registered modules. */
export type DataType = 'trades' | 'candles'

/** A data type and the instruments a module supports or supplies for it. */
export interface DataCapability {
  dataType: DataType
  /** Instrument symbols, e.g. 'BTCUSDT'. */
  instruments: readonly string[]
}

/** Type of a registered module. */
export type ModuleType = 'tool' | 'connector' | 'indicator' | 'drawing-tool'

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

/** Connector metadata: capabilities are the data this Connector can supply. */
export interface ConnectorMetadata extends ModuleMetadataBase {
  type: 'connector'
  capabilities: readonly DataCapability[]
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

/** One metadata record in the static module registry. */
export type ModuleMetadata =
  | ToolMetadata
  | ConnectorMetadata
  | IndicatorMetadata
  | DrawingToolMetadata

/** One selected Tool × Connector × Data instance binding. */
export interface DataSelection {
  /** Module ID of the Connector supplying the data. */
  connectorId: string
  /** Selected data type. */
  dataType: DataType
  /** Selected instrument symbol, e.g. 'BTCUSDT'. */
  instrument: string
}
