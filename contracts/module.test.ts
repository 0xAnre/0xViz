// Deterministic module metadata contract checks: backward-compatible base records plus typed extended connector and layer metadata.
import type {
  ConnectorMetadata, DataCapability, DataType, DrawingToolMetadata, ExtendedConnectorCapability, ExtendedDataType,
  FundingRateCapability, IndicatorMetadata, LayerMetadata, ModuleMetadata, ModuleType, OpenInterestCapability,
  PolymarketMarketsCapability, ToolMetadata,
} from './index.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const same = (actual: unknown, expected: unknown, message: string): void => check(JSON.stringify(actual) === JSON.stringify(expected), `${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`)

const dataTypes: readonly DataType[] = ['trades', 'candles']
same(dataTypes, ['trades', 'candles'], 'base DataType union remains Trades and Candles')
const moduleTypes: readonly ModuleType[] = ['tool', 'connector', 'indicator', 'drawing-tool', 'layer']
same(moduleTypes, ['tool', 'connector', 'indicator', 'drawing-tool', 'layer'], 'ModuleType includes the layer metadata kind')
const base: DataCapability = { dataType: 'trades', instruments: ['BTCUSDT'] }
const extendedTypes: readonly ExtendedDataType[] = ['orderBook', 'liquidations', 'openInterest', 'fundingRate', 'accountFills', 'priceLevels', 'markets']
const openInterest: OpenInterestCapability = { dataType: 'openInterest', instruments: ['BTCUSDT'] }
const fundingRate: FundingRateCapability = { dataType: 'fundingRate', instruments: ['BTCUSDT'] }
const markets: PolymarketMarketsCapability = { dataType: 'markets', instruments: [] }
const extended: readonly ExtendedConnectorCapability[] = [
  { dataType: 'orderBook', instruments: ['BTCUSDT'] },
  { dataType: 'liquidations', instruments: ['BTCUSDT'] },
  openInterest,
  fundingRate,
  { dataType: 'accountFills', instruments: ['BTC'] },
  { dataType: 'priceLevels', instruments: ['BTC'], profiles: ['liquidation', 'stop-loss', 'take-profit'] },
  markets,
]
same(extended.map((capability) => capability.dataType), extendedTypes, 'ExtendedConnectorCapability accepts every typed extended connector capability')
same([...dataTypes, ...extendedTypes], ['trades', 'candles', ...extendedTypes], 'base and extended connector data types stay separate unions')
check(markets.instruments.length === 0, 'Polymarket markets capability can declare dynamic instruments as empty')
const connector: ConnectorMetadata = { id: 'connector-a', displayName: 'Connector A', type: 'connector', version: '0.1.0', author: 'test', capabilities: [base], extendedCapabilities: extended }
same(connector.capabilities, [base], 'ConnectorMetadata keeps capabilities as base DataCapability records')
same(connector.extendedCapabilities, extended, 'ConnectorMetadata carries typed extended capabilities alongside base capabilities')
same(connector.extendedCapabilities?.length, 7, 'ConnectorMetadata accepts all extended capability records')
same(connector.extendedCapabilities?.[5], { dataType: 'priceLevels', instruments: ['BTC'], profiles: ['liquidation', 'stop-loss', 'take-profit'] }, 'priceLevels capability keeps instruments and profiles')
const baseOnly: ConnectorMetadata = { id: 'connector-b', displayName: 'Connector B', type: 'connector', version: '0.1.0', author: 'test', capabilities: [base] }
check(baseOnly.extendedCapabilities === undefined, 'ConnectorMetadata without extendedCapabilities remains valid for backward compatibility')
same(JSON.parse(JSON.stringify(connector)), connector, 'extended Connector metadata serializes as plain JSON without loss')
const tool: ToolMetadata = { id: 'tool-a', displayName: 'Tool A', type: 'tool', version: '0.1.0', author: 'test', capabilities: [base] }
const indicator: IndicatorMetadata = { id: 'indicator-a', displayName: 'Indicator A', type: 'indicator', version: '0.1.0', author: 'test', capabilities: ['input:candles', 'output:indicator-a'] }
const drawing: DrawingToolMetadata = { id: 'drawing-a', displayName: 'Drawing A', type: 'drawing-tool', version: '0.1.0', author: 'test', capabilities: ['line'] }
const layer: LayerMetadata = { id: 'layer-a', displayName: 'Layer A', type: 'layer', version: '0.1.0', author: 'test', capabilities: ['liquidations'] }
const records: readonly ModuleMetadata[] = [tool, connector, indicator, drawing, layer]
same(records.map((record) => record.type), ['tool', 'connector', 'indicator', 'drawing-tool', 'layer'], 'ModuleMetadata accepts Tool, Connector, Indicator, Drawing Tool and Layer records')
same(layer.capabilities, ['liquidations'], 'Layer metadata declares plain string capabilities')
same(tool.capabilities, [base], 'Tool metadata keeps its base DataCapability capability shape')
check(connector.capabilities[0] === base && tool.capabilities[0] === base, 'base DataCapability records remain shared by Tool and Connector metadata')
console.log(`PASS: module metadata contract checks (${checks} assertions)`)
