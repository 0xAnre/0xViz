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

equal(MODULE_METADATA.length, 4, 'static table holds KPI Card, Candlestick Chart, Binance USD-M and Trades Table records')
equal(moduleRegistry.list().length, 4, 'list() returns every record')
equal(moduleRegistry.list('tool').length, 3, 'list(tool) returns the KPI Card, Candlestick Chart and Trades Table')
equal(moduleRegistry.list('connector').length, 1, 'list(connector) returns Binance USD-M')
equal(moduleRegistry.list('indicator').length, 0, 'no indicator metadata is registered')
equal(moduleRegistry.list('drawing-tool').length, 0, 'no drawing tool metadata is registered')
check(
  MODULE_METADATA.every((record) =>
    Object.values(record).every((value) => typeof value !== 'function'),
  ),
  'metadata records are plain data with no implementation hook',
)

equal(moduleRegistry.get('kpi-card')?.displayName, 'KPI Card', 'get(kpi-card) returns metadata')
equal(moduleRegistry.get('candlestick-chart')?.displayName, 'Candlestick Chart', 'get(candlestick-chart) returns metadata')
equal(moduleRegistry.get('trades-table')?.displayName, 'Trades Table', 'get(trades-table) returns metadata')
equal(moduleRegistry.get('binance-usdm')?.type, 'connector', 'get(binance-usdm) returns connector')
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
