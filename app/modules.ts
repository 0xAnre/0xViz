import type {
  ConnectorMetadata,
  DataCapability,
  DrawingToolMetadata,
  IndicatorMetadata,
  LayerMetadata,
  ModuleMetadata,
  ToolMetadata,
} from '../contracts/index.ts'
import { createModuleRegistry } from './registry.ts'

/** Metadata for the KPI Card Tool; no Tool implementation is imported here. */
const KPI_CARD: ToolMetadata = {
  id: 'kpi-card',
  displayName: 'KPI Card',
  type: 'tool',
  version: '0.1.0',
  author: '0xViz',
  capabilities: [{ dataType: 'trades', instruments: ['BTCUSDT'] }],
}

/** Metadata for the Candlestick Chart Tool; no Tool implementation is imported here. */
const CANDLESTICK_CHART: ToolMetadata = {
  id: 'candlestick-chart', displayName: 'Candlestick Chart', type: 'tool', version: '0.1.0', author: '0xViz',
  capabilities: [{ dataType: 'candles', instruments: ['BTCUSDT'] }],
}

/** Metadata for the Trades Table Tool; no Tool implementation is imported here. */
const TRADES_TABLE: ToolMetadata = { id: 'trades-table', displayName: 'Trades Table', type: 'tool', version: '0.1.0', author: '0xViz', capabilities: [{ dataType: 'trades', instruments: ['BTCUSDT'] }] }

/** Metadata for the Liquidations Table Tool; mirrors LIQUIDATIONS_TABLE_METADATA without importing the Tool implementation. */
const LIQUIDATIONS_TABLE: ToolMetadata = {
  id: 'liquidations-table',
  displayName: 'Liquidations Table',
  type: 'tool',
  version: '0.1.0',
  author: '0xViz',
  // Liquidations is a typed extended data capability; the Tool contract's base DataCapability union is widened here as in the Tool itself.
  capabilities: [{ dataType: 'liquidations', instruments: ['BTCUSDT'] }] as unknown as readonly DataCapability[],
}

/** Metadata for the Binance USD-M Connector; mirrors BINANCE_USDM_AVAILABLE_DATA and BINANCE_USDM_EXTENDED_AVAILABLE_DATA without importing the implementation. */
const BINANCE_USDM: ConnectorMetadata = {
  id: 'binance-usdm',
  displayName: 'Binance USD-M',
  type: 'connector',
  version: '0.1.0',
  author: '0xViz',
  capabilities: [{ dataType: 'trades', instruments: ['BTCUSDT'] }, { dataType: 'candles', instruments: ['BTCUSDT'] }],
  extendedCapabilities: [
    { dataType: 'orderBook', instruments: ['BTCUSDT'] },
    { dataType: 'openInterest', instruments: ['BTCUSDT'] },
    { dataType: 'fundingRate', instruments: ['BTCUSDT'] },
    { dataType: 'liquidations', instruments: ['BTCUSDT'] },
  ],
}

/** Metadata for the Hyperliquid Connector; mirrors HYPERLIQUID_AVAILABLE_DATA, ORDER_BOOK_DATA and ACCOUNT_FILLS_DATA. */
const HYPERLIQUID: ConnectorMetadata = {
  id: 'hyperliquid', displayName: 'Hyperliquid', type: 'connector', version: '0.1.0', author: '0xViz',
  capabilities: [{ dataType: 'trades', instruments: ['BTCUSDT'] }, { dataType: 'candles', instruments: ['BTCUSDT'] }],
  extendedCapabilities: [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }, { dataType: 'accountFills', instruments: ['BTC'] }],
}

/** Metadata for the Lighter Connector; mirrors LIGHTER_AVAILABLE_DATA, ORDER_BOOK_DATA, LIQUIDATIONS_DATA and ACCOUNT_FILLS_DATA. */
const LIGHTER: ConnectorMetadata = {
  id: 'lighter', displayName: 'Lighter', type: 'connector', version: '0.1.0', author: '0xViz',
  capabilities: [{ dataType: 'trades', instruments: ['BTCUSDT'] }],
  extendedCapabilities: [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }, { dataType: 'liquidations', instruments: ['BTCUSDT'] }, { dataType: 'accountFills', instruments: ['BTC'] }],
}

/** Metadata for the MarketLens Connector; mirrors MARKETLENS_PRICE_LEVELS_DATA for the fixed BTC instrument and all three profiles. */
const MARKETLENS: ConnectorMetadata = {
  id: 'marketlens', displayName: 'MarketLens Hyperliquid L4', type: 'connector', version: '0.1.0', author: '0xViz',
  capabilities: [],
  extendedCapabilities: [{ dataType: 'priceLevels', instruments: ['BTC'], profiles: ['liquidation', 'stop-loss', 'take-profit'] }],
}

/** Metadata for the Market Data Vault Connector; mirrors MDV_ORDER_BOOK_DATA. Archive window and API origin are construction options, not static metadata. */
const MDV: ConnectorMetadata = {
  id: 'mdv', displayName: 'Market Data Vault', type: 'connector', version: '0.1.0', author: '0xViz',
  capabilities: [],
  extendedCapabilities: [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }],
}

/** Metadata for the Polymarket Connector; confirmed CCXT capabilities are markets and orderBook. Outcome instruments load dynamically from market metadata at runtime, so no fixed instruments are declared. */
const POLYMARKET: ConnectorMetadata = {
  id: 'polymarket', displayName: 'Polymarket', type: 'connector', version: '0.1.0', author: '0xViz',
  capabilities: [],
  extendedCapabilities: [{ dataType: 'markets', instruments: [] }, { dataType: 'orderBook', instruments: [] }],
}

/** Indicator metadata; capability keys mirror each Indicator contract's data inputs and outputs without importing implementations. */
const CVD: IndicatorMetadata = { id: 'cvd', displayName: 'CVD', type: 'indicator', version: '0.1.0', author: '0xViz', capabilities: ['input:trades', 'output:cvd'] }
const EMA: IndicatorMetadata = { id: 'ema', displayName: 'EMA', type: 'indicator', version: '0.1.0', author: '0xViz', capabilities: ['input:candles', 'output:ema'] }
const ORDER_BOOK_IMBALANCE: IndicatorMetadata = { id: 'order-book-imbalance', displayName: 'Order Book Imbalance', type: 'indicator', version: '0.1.0', author: '0xViz', capabilities: ['input:orderBook', 'output:order-book-imbalance'] }
const ROLLING_VWAP: IndicatorMetadata = { id: 'rolling-vwap', displayName: 'Rolling VWAP', type: 'indicator', version: '0.1.0', author: '0xViz', capabilities: ['input:candles', 'output:rolling-vwap'] }
const ROLLING_VWAP_DISTANCE: IndicatorMetadata = { id: 'rolling-vwap-distance', displayName: 'Rolling VWAP Distance', type: 'indicator', version: '0.1.0', author: '0xViz', capabilities: ['input:candles', 'input:rolling-vwap', 'output:rolling-vwap-distance'] }
const RSI: IndicatorMetadata = { id: 'rsi', displayName: 'RSI', type: 'indicator', version: '0.1.0', author: '0xViz', capabilities: ['input:candles', 'output:rsi'] }
const TIME_BASED_VWAP: IndicatorMetadata = { id: 'time-based-vwap', displayName: 'Time-Based VWAP', type: 'indicator', version: '0.1.0', author: '0xViz', capabilities: ['input:candles', 'output:time-based-vwap'] }

/** Drawing Tool metadata; no DrawingTool implementation is imported here. */
const LINE: DrawingToolMetadata = { id: 'line', displayName: 'Line', type: 'drawing-tool', version: '0.1.0', author: '0xViz', capabilities: ['line'] }
const RECTANGLE: DrawingToolMetadata = { id: 'rectangle', displayName: 'Rectangle / Box', type: 'drawing-tool', version: '0.1.0', author: '0xViz', capabilities: ['rectangle'] }
const ANCHORED_VWAP: DrawingToolMetadata = { id: 'anchored-vwap', displayName: 'Anchored VWAP', type: 'drawing-tool', version: '0.1.0', author: '0xViz', capabilities: ['anchored-vwap'] }
const FIXED_RANGE_VOLUME_PROFILE: DrawingToolMetadata = { id: 'fixed-range-volume-profile', displayName: 'Fixed Range Volume Profile', type: 'drawing-tool', version: '0.1.0', author: '0xViz', capabilities: ['fixed-range-volume-profile'] }

/** Layer metadata for existing layer modules; capabilities name the data source or profile each layer uses, without importing layer code. */
const AGGREGATED_LIQUIDATIONS: LayerMetadata = { id: 'aggregated-liquidations', displayName: 'Aggregated Liquidations', type: 'layer', version: '0.1.0', author: '0xViz', capabilities: ['liquidations'] }
const LIQUIDATION_EVENT_MARKS: LayerMetadata = { id: 'liquidation-event-marks', displayName: 'Liquidation Event Marks', type: 'layer', version: '0.1.0', author: '0xViz', capabilities: ['liquidations'] }
const LIQUIDATION_LEVELS: LayerMetadata = { id: 'liquidation-levels', displayName: 'Liquidation Levels', type: 'layer', version: '0.1.0', author: '0xViz', capabilities: ['priceLevels', 'liquidation'] }
const STOP_LOSS_LEVELS: LayerMetadata = { id: 'stop-loss-levels', displayName: 'Stop Loss Levels', type: 'layer', version: '0.1.0', author: '0xViz', capabilities: ['priceLevels', 'stop-loss'] }
const TAKE_PROFIT_LEVELS: LayerMetadata = { id: 'take-profit-levels', displayName: 'Take Profit Levels', type: 'layer', version: '0.1.0', author: '0xViz', capabilities: ['priceLevels', 'take-profit'] }
const POSITION_MARKERS: LayerMetadata = { id: 'position-markers', displayName: 'Position Markers', type: 'layer', version: '0.1.0', author: '0xViz', capabilities: ['accountFills'] }

/**
 * Single explicit static registration table. Records are plain metadata; later
 * slices attach implementations under these stable IDs.
 */
export const MODULE_METADATA: readonly ModuleMetadata[] = [
  KPI_CARD, CANDLESTICK_CHART, TRADES_TABLE, LIQUIDATIONS_TABLE,
  BINANCE_USDM, HYPERLIQUID, LIGHTER, MARKETLENS, MDV, POLYMARKET,
  CVD, EMA, ORDER_BOOK_IMBALANCE, ROLLING_VWAP, ROLLING_VWAP_DISTANCE, RSI, TIME_BASED_VWAP,
  LINE, RECTANGLE, ANCHORED_VWAP, FIXED_RANGE_VOLUME_PROFILE,
  AGGREGATED_LIQUIDATIONS, LIQUIDATION_EVENT_MARKS, LIQUIDATION_LEVELS, STOP_LOSS_LEVELS, TAKE_PROFIT_LEVELS, POSITION_MARKERS,
]

/** Static metadata-only registry used by the application. */
export const moduleRegistry = createModuleRegistry(MODULE_METADATA)
