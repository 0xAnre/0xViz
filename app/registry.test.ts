/**
 * Deterministic metadata-only registry checks. Runs with Node 24 TypeScript
 * type stripping and no test dependency: `node app/registry.test.ts`.
 */
import type { ConnectorMetadata, ToolMetadata } from '../contracts/index.ts'
import { MODULE_METADATA, moduleRegistry } from './modules.ts'
import { createModuleRegistry } from './registry.ts'

let checks = 0

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}

function equal(actual: unknown, expected: unknown, message: string): void {
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
}

const EXPECTED_IDS = [
  'kpi-card', 'candlestick-chart', 'trades-table', 'liquidations-table',
  'binance-usdm', 'hyperliquid', 'lighter', 'marketlens', 'mdv', 'polymarket',
  'cvd', 'ema', 'order-book-imbalance', 'rolling-vwap', 'rolling-vwap-distance', 'rsi', 'time-based-vwap',
  'line', 'rectangle', 'anchored-vwap', 'fixed-range-volume-profile',
  'aggregated-liquidations', 'liquidation-event-marks', 'liquidation-levels', 'stop-loss-levels', 'take-profit-levels', 'position-markers',
]
equal(MODULE_METADATA.length, EXPECTED_IDS.length, 'static table holds every existing tool, connector, indicator, drawing tool and layer record')
check(EXPECTED_IDS.every((id) => moduleRegistry.get(id) !== undefined), 'every expected existing module ID is registered')
equal(moduleRegistry.list().length, EXPECTED_IDS.length, 'list() returns every record')
equal(moduleRegistry.list('tool').map((record) => record.id).join(','), 'kpi-card,candlestick-chart,trades-table,liquidations-table', 'list(tool) returns all four existing Tools')
equal(moduleRegistry.list('connector').map((record) => record.id).join(','), 'binance-usdm,hyperliquid,lighter,marketlens,mdv,polymarket', 'list(connector) returns the six existing Connectors')
equal(moduleRegistry.list('indicator').map((record) => record.id).join(','), 'cvd,ema,order-book-imbalance,rolling-vwap,rolling-vwap-distance,rsi,time-based-vwap', 'list(indicator) returns all seven Indicators')
equal(moduleRegistry.list('drawing-tool').map((record) => record.id).join(','), 'line,rectangle,anchored-vwap,fixed-range-volume-profile', 'list(drawing-tool) returns all four Drawing Tools')
equal(moduleRegistry.list('layer').map((record) => record.id).join(','), 'aggregated-liquidations,liquidation-event-marks,liquidation-levels,stop-loss-levels,take-profit-levels,position-markers', 'list(layer) returns all six Layers')
check(moduleRegistry.list('layer').every((record) => record.type === 'layer' && record.version === '0.1.0' && record.author === '0xViz' && record.capabilities.length > 0), 'Layer metadata records carry type, version, author and declared capabilities')
check(
  MODULE_METADATA.every((record) =>
    Object.values(record).every((value) => typeof value !== 'function'),
  ),
  'metadata records are plain data with no implementation hook',
)

equal(moduleRegistry.get('kpi-card')?.displayName, 'KPI Card', 'get(kpi-card) returns metadata')
equal(moduleRegistry.get('candlestick-chart')?.displayName, 'Candlestick Chart', 'get(candlestick-chart) returns metadata')
equal(moduleRegistry.get('trades-table')?.displayName, 'Trades Table', 'get(trades-table) returns metadata')
const liquidationsTable = moduleRegistry.get('liquidations-table')
check(liquidationsTable?.type === 'tool', 'get(liquidations-table) returns tool metadata')
const liquidationsCapability = liquidationsTable.capabilities[0] as unknown as { readonly dataType: string; readonly instruments: readonly string[] }
check(liquidationsTable.displayName === 'Liquidations Table' && liquidationsTable.version === '0.1.0' && liquidationsTable.author === '0xViz' && liquidationsTable.capabilities.length === 1 && liquidationsCapability.dataType === 'liquidations' && liquidationsCapability.instruments.join(',') === 'BTCUSDT', 'Liquidations Table metadata declares identity and the Liquidations BTCUSDT capability')
const binance = moduleRegistry.get('binance-usdm')
check(binance?.type === 'connector', 'get(binance-usdm) returns connector')
check(binance.capabilities.map((capability) => capability.dataType).join(',') === 'trades,candles' && binance.capabilities.every((capability) => capability.instruments.join(',') === 'BTCUSDT'), 'Binance USD-M base capabilities remain Trades and Candles BTCUSDT')
check((binance.extendedCapabilities ?? []).map((capability) => capability.dataType).join(',') === 'orderBook,openInterest,fundingRate,liquidations' && (binance.extendedCapabilities ?? []).every((capability) => capability.instruments.join(',') === 'BTCUSDT'), 'Binance USD-M extended capabilities mirror declared BTCUSDT derivative data')
const hyperliquid = moduleRegistry.get('hyperliquid')
check(hyperliquid?.type === 'connector' && hyperliquid.capabilities.map((capability) => capability.dataType).join(',') === 'trades,candles' && (hyperliquid.extendedCapabilities ?? []).some((capability) => capability.dataType === 'orderBook' && capability.instruments.includes('BTCUSDT')) && (hyperliquid.extendedCapabilities ?? []).some((capability) => capability.dataType === 'accountFills' && capability.instruments.includes('BTC')), 'Hyperliquid metadata declares base Trades/Candles plus Order Book and Account Fills extended capabilities')
const lighter = moduleRegistry.get('lighter')
check(lighter?.type === 'connector' && lighter.capabilities.map((capability) => capability.dataType).join(',') === 'trades' && (lighter.extendedCapabilities ?? []).map((capability) => capability.dataType).join(',') === 'orderBook,liquidations,accountFills', 'Lighter metadata keeps Trades base plus Order Book, Liquidations and Account Fills extended capabilities')
const marketlens = moduleRegistry.get('marketlens')
check(marketlens?.type === 'connector' && marketlens.capabilities.length === 0 && (marketlens.extendedCapabilities ?? []).some((capability) => capability.dataType === 'priceLevels' && capability.instruments.join(',') === 'BTC' && capability.profiles.join(',') === 'liquidation,stop-loss,take-profit'), 'MarketLens metadata declares BTC Price Levels capability with all profiles')
const mdv = moduleRegistry.get('mdv')
check(mdv?.type === 'connector' && mdv.capabilities.length === 0 && (mdv.extendedCapabilities ?? []).some((capability) => capability.dataType === 'orderBook' && capability.instruments.join(',') === 'BTCUSDT'), 'Market Data Vault metadata declares the BTCUSDT Order Book capability')
const polymarket = moduleRegistry.get('polymarket')
check(polymarket?.type === 'connector' && polymarket.capabilities.length === 0 && polymarket.extendedCapabilities?.every((capability) => capability.instruments.length === 0) === true && ['markets', 'orderBook'].every((dataType) => (polymarket.extendedCapabilities ?? []).some((capability) => capability.dataType === dataType)), 'Polymarket declares dynamic markets and orderBook capabilities without fixed instruments')
equal(moduleRegistry.get('time-based-vwap')?.type, 'indicator', 'get(time-based-vwap) returns indicator metadata')
equal(moduleRegistry.get('rectangle')?.displayName, 'Rectangle / Box', 'get(rectangle) returns drawing tool metadata')
equal(moduleRegistry.get('liquidation-levels')?.displayName, 'Liquidation Levels', 'get(liquidation-levels) returns layer metadata')
equal(moduleRegistry.get('missing'), undefined, 'unknown ID lookup returns undefined')

const compatible = moduleRegistry.checkCompatibility('kpi-card', 'binance-usdm')
equal(compatible.compatible, true, 'KPI Card is compatible with Binance USD-M Trades BTCUSDT')
check(compatible.reason.includes('trades:BTCUSDT'), 'compatible reason names matched data')

const tradesTableCompatible = moduleRegistry.checkCompatibility('trades-table', 'binance-usdm')
equal(tradesTableCompatible.compatible, true, 'Trades Table is compatible with Binance USD-M Trades BTCUSDT')
check(tradesTableCompatible.reason.includes('trades:BTCUSDT'), 'Trades Table compatible reason names matched data')

const candlesCompatible = moduleRegistry.checkCompatibility('candlestick-chart', 'binance-usdm')
equal(candlesCompatible.compatible, true, 'Candlestick Chart is compatible with Binance USD-M Candles BTCUSDT')
check(candlesCompatible.reason.includes('candles:BTCUSDT'), 'compatible reason names matched candle data')

const hyperliquidTrades = moduleRegistry.checkCompatibility('kpi-card', 'hyperliquid')
equal(hyperliquidTrades.compatible, true, 'KPI Card is compatible with Hyperliquid Trades BTCUSDT')
const lighterTrades = moduleRegistry.checkCompatibility('kpi-card', 'lighter')
equal(lighterTrades.compatible, true, 'KPI Card is compatible with Lighter Trades BTCUSDT')
const hyperliquidCandles = moduleRegistry.checkCompatibility('candlestick-chart', 'hyperliquid')
equal(hyperliquidCandles.compatible, true, 'Candlestick Chart is compatible with Hyperliquid Candles BTCUSDT')
const lighterCandles = moduleRegistry.checkCompatibility('candlestick-chart', 'lighter')
equal(lighterCandles.compatible, false, 'Candlestick Chart is incompatible with Lighter without Candles')
check(lighterCandles.reason.includes('supports no data type'), 'Lighter incompatibility reason names the missing shared data type')
const marketlensTrades = moduleRegistry.checkCompatibility('kpi-card', 'marketlens')
equal(marketlensTrades.compatible, false, 'KPI Card is incompatible with MarketLens Price Levels only')
const polymarketTrades = moduleRegistry.checkCompatibility('kpi-card', 'polymarket')
equal(polymarketTrades.compatible, false, 'KPI Card is incompatible with Polymarket markets and orderBook only')

const tool: ToolMetadata = {
  id: 'test-tool', displayName: 'Test Tool', type: 'tool', version: '1.0.0', author: 'test',
  capabilities: [{ dataType: 'trades', instruments: ['BTCUSDT'] }],
}
const otherConnector: ConnectorMetadata = {
  id: 'other-connector', displayName: 'Other Connector', type: 'connector', version: '1.0.0',
  author: 'test', capabilities: [{ dataType: 'trades', instruments: ['ETHUSDT'] }],
}
const emptyConnector: ConnectorMetadata = {
  ...otherConnector, id: 'empty-connector', capabilities: [],
}
const extendedConnector: ConnectorMetadata = {
  ...otherConnector, id: 'extended-connector', capabilities: [], extendedCapabilities: [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }],
}
const customRegistry = createModuleRegistry([tool, otherConnector, emptyConnector])

const instrumentMismatch = customRegistry.checkCompatibility('test-tool', 'other-connector')
equal(instrumentMismatch.compatible, false, 'instrument mismatch is incompatible')
check(
  instrumentMismatch.reason.includes('No common instrument'),
  'instrument mismatch states the reason',
)

const emptyResult = customRegistry.checkCompatibility('test-tool', 'empty-connector')
equal(emptyResult.compatible, false, 'connector without data is incompatible')
check(
  emptyResult.reason.includes('declares no available data'),
  'empty connector states the reason',
)
const extendedResult = createModuleRegistry([tool, extendedConnector]).checkCompatibility('test-tool', 'extended-connector')
equal(extendedResult.compatible, false, 'trades Tool is incompatible with an Order Book only Connector')
check(extendedResult.reason.includes('declares no available data'), 'extended-only connector declares no base Tool data capabilities')

equal(
  moduleRegistry.checkCompatibility('missing', 'binance-usdm').compatible,
  false,
  'missing tool is incompatible',
)
equal(
  moduleRegistry.checkCompatibility('binance-usdm', 'kpi-card').compatible,
  false,
  'non-tool in tool position is incompatible',
)
equal(
  moduleRegistry.checkCompatibility('kpi-card', 'kpi-card').compatible,
  false,
  'non-connector in connector position is incompatible',
)

let duplicateMessage = ''
try {
  createModuleRegistry([tool, tool])
} catch (error) {
  duplicateMessage = error instanceof Error ? error.message : String(error)
}
check(duplicateMessage.includes('Duplicate module ID'), 'duplicate module IDs are rejected')

console.log(`PASS: registry checks (${checks} assertions)`)
