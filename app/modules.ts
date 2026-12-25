import type { ConnectorMetadata, ModuleMetadata, ToolMetadata } from '../contracts/index.ts'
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

/** Metadata for the Binance USD-M Connector; no Connector implementation is imported here. */
const BINANCE_USDM: ConnectorMetadata = {
  id: 'binance-usdm',
  displayName: 'Binance USD-M',
  type: 'connector',
  version: '0.1.0',
  author: '0xViz',
  capabilities: [{ dataType: 'trades', instruments: ['BTCUSDT'] }, { dataType: 'candles', instruments: ['BTCUSDT'] }],
}

/**
 * Single explicit static registration table. Records are plain metadata; later
 * slices attach Tool and Connector implementations under these stable IDs.
 */
export const MODULE_METADATA: readonly ModuleMetadata[] = [KPI_CARD, CANDLESTICK_CHART, BINANCE_USDM, TRADES_TABLE]

/** Static metadata-only registry used by the application. */
export const moduleRegistry = createModuleRegistry(MODULE_METADATA)
