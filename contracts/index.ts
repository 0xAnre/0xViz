/** Shared contract barrel; importing it typechecks every contract module. */
export type { Candle, Timeframe } from './candles.ts'
export { TIMEFRAMES } from './candles.ts'
export type {
  CandleSeriesEngine,
  CandleSeriesListener,
  CandleSeriesRequest,
  CandleSeriesSubscription,
} from './candleSeries.ts'
export { candleSeriesKey } from './candleSeries.ts'
export type {
  CandlesListener,
  CandlesSubscription,
  Connector,
  TradesListener,
  TradesSubscription,
} from './connector.ts'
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
