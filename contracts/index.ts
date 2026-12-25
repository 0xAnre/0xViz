/** Shared contract barrel; importing it typechecks every contract module. */
export type {
  AccountFill, AccountFillSide, AccountFillsCapability, AccountFillsConnector, AccountFillsListener, AccountFillsSubscription,
} from './accountFills.ts'
export { ACCOUNT_FILLS_INSTRUMENT, normalisePublicWalletAddress } from './accountFills.ts'
export type {
  AnalysisPoint, AnalysisSeries, AnalysisSeriesDescriptor, AnalysisSeriesKind,
  AnalysisSettings, ChartPlacement, LayerAttachment, NumericTolerance,
  ReferenceDataset, ValidationRecord,
} from './analysis.ts'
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
  LiquidationsListener,
  LiquidationsSubscription,
  OrderBookListener,
  OrderBookSubscription,
  PriceLevelsListener,
  PriceLevelsSubscription,
  TradesListener,
  TradesSubscription,
} from './connector.ts'
export type {
  Drawing, DrawingHandle, DrawingOperations, DrawingPoint, DrawingRecord, DrawingSelection, DrawingTool,
} from './drawing.ts'
export { DRAWING_RECORD_VERSION } from './drawing.ts'
export type { FundingRate } from './fundingRate.ts'
export type {
  Indicator, IndicatorCalculation, IndicatorInput, IndicatorOutput,
  IndicatorParameterDefinition, IndicatorParameters, IndicatorValue,
} from './indicator.ts'
export type { Liquidation, LiquidationCapability, LiquidationSide } from './liquidations.ts'
export type {
  ConnectorMetadata,
  DataCapability,
  DataSelection,
  DataType,
  DrawingToolMetadata,
  ExtendedConnectorCapability,
  ExtendedDataType,
  FundingRateCapability,
  IndicatorMetadata,
  LayerMetadata,
  ModuleIdentity,
  ModuleMetadata,
  ModuleType,
  OpenInterestCapability,
  PolymarketMarketsCapability,
  ToolMetadata,
} from './module.ts'
export type { OpenInterest } from './openInterest.ts'
export type { OrderBook, OrderBookCapability, OrderBookLevel } from './orderBook.ts'
export type { PolymarketInstrument, PolymarketMarket } from './polymarket.ts'
export type { PriceLevel, PriceLevelProfile, PriceLevelSide, PriceLevelsCapability, PriceLevelsSnapshot } from './priceLevels.ts'
export type { Tool, ToolSize, ToolViewProps } from './tool.ts'
export type { Trade, TradeSide } from './trades.ts'
