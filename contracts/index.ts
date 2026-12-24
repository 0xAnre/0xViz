/** Shared contract barrel; importing it typechecks every contract module. */
export type { Connector, TradesListener, TradesSubscription } from './connector.ts'
export type {
  ConnectorMetadata,
  DataCapability,
  DataSelection,
  DataType,
  DrawingToolMetadata,
  IndicatorMetadata,
  ModuleIdentity,
  ModuleMetadata,
  ModuleType,
  ToolMetadata,
} from './module.ts'
export type { Tool, ToolSize, ToolViewProps } from './tool.ts'
export type { Trade, TradeSide } from './trades.ts'
