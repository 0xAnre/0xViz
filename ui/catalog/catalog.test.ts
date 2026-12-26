/**
 * Deterministic capabilities catalog checks: metadata-only listing, filtering,
 * serialisation, SSR markup, semantic tokens and static independence.
 * Run from the repo root: `node ui/catalog/catalog.test.ts`.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import type { DrawingToolMetadata, IndicatorMetadata, LayerMetadata, ToolMetadata } from '../../contracts/index.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const eq = (actual: unknown, expected: unknown, message: string) =>
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string) =>
  check(JSON.stringify(actual) === JSON.stringify(expected), `${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`)
const render = (component: any, props: any): string => renderToStaticMarkup(createElement(component, props))

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const catalog = await server.ssrLoadModule('/ui/catalog/catalog.ts')
  const { CapabilitiesCatalog } = await server.ssrLoadModule('/ui/catalog/CapabilitiesCatalog.tsx')
  const { MODULE_METADATA, moduleRegistry } = await server.ssrLoadModule('/app/modules.ts')
  const { createModuleRegistry } = await server.ssrLoadModule('/app/registry.ts')
  const { listCatalog, filterCatalog, getCatalogEntry, formatCapability, serializeCatalog, MODULE_TYPE_LABELS } = catalog

  const CANONICAL_ORDER = [
    'candlestick-chart', 'kpi-card', 'liquidations-table', 'trades-table',
    'binance-usdm', 'hyperliquid', 'lighter', 'marketlens', 'mdv', 'polymarket',
    'cvd', 'ema', 'order-book-imbalance', 'rolling-vwap', 'rolling-vwap-distance', 'rsi', 'time-based-vwap',
    'anchored-vwap', 'fixed-range-volume-profile', 'line', 'rectangle',
    'aggregated-liquidations', 'liquidation-event-marks', 'liquidation-levels', 'position-markers', 'stop-loss-levels', 'take-profit-levels',
  ]
  const entries = listCatalog(moduleRegistry)
  const entry = (id: string): any => {
    const found = getCatalogEntry(entries, id)
    if (!found) throw new Error(`FAIL: missing catalog entry ${id}`)
    return found
  }
  eq(entries.length, 27, 'catalog lists every installed metadata record')
  same(entries.map((item: any) => item.id), CANONICAL_ORDER, 'catalog order is canonical: type then ID')
  same(['tool', 'connector', 'indicator', 'drawing-tool', 'layer'].map((type) => filterCatalog(entries, { type }).length), [4, 6, 7, 4, 6], 'catalog covers every module type')

  const candlestick = entry('candlestick-chart')
  eq(candlestick.type, 'tool', 'Candlestick Chart type matches registry')
  eq(candlestick.displayName, 'Candlestick Chart', 'Candlestick Chart display name matches registry')
  same(candlestick.capabilities, [{ dataType: 'candles', instruments: ['BTCUSDT'] }], 'Candlestick Chart capabilities match registry')
  same(candlestick.dataTypes, ['candles'], 'Candlestick Chart data types derive from capabilities')
  const kpi = entry('kpi-card')
  eq(kpi.type, 'tool', 'KPI Card type matches registry')
  eq(kpi.displayName, 'KPI Card', 'KPI Card display name matches registry')
  eq(kpi.version, '0.1.0', 'KPI Card version matches registry')
  eq(kpi.author, '0xViz', 'KPI Card author matches registry')
  same(kpi.capabilities, [{ dataType: 'trades', instruments: ['BTCUSDT'] }], 'KPI Card capabilities match registry')
  same(kpi.dataTypes, ['trades'], 'KPI Card data types derive from capabilities')
  const kpiMetadata = MODULE_METADATA.find((record: any) => record.id === 'kpi-card')
  check(kpi.capabilities[0] !== kpiMetadata.capabilities[0], 'catalog copies capability records')
  check(kpi.capabilities[0].instruments !== kpiMetadata.capabilities[0].instruments, 'catalog copies instrument lists')
  const tradesTable = entry('trades-table')
  eq(tradesTable.type, 'tool', 'Trades Table type matches registry')
  eq(tradesTable.displayName, 'Trades Table', 'Trades Table display name matches registry')
  same(tradesTable.capabilities, [{ dataType: 'trades', instruments: ['BTCUSDT'] }], 'Trades Table capabilities match registry')
  same(tradesTable.dataTypes, ['trades'], 'Trades Table data types derive from capabilities')
  const liquidationsTable = entry('liquidations-table')
  eq(liquidationsTable.type, 'tool', 'Liquidations Table type matches registry')
  eq(liquidationsTable.displayName, 'Liquidations Table', 'Liquidations Table display name matches registry')
  eq(liquidationsTable.version, '0.1.0', 'Liquidations Table version matches registry')
  eq(liquidationsTable.author, '0xViz', 'Liquidations Table author matches registry')
  same(liquidationsTable.capabilities, [{ dataType: 'liquidations', instruments: ['BTCUSDT'] }], 'Liquidations Table capabilities match registry')
  same(liquidationsTable.dataTypes, [], 'Liquidations capability is a typed extended data capability, not a base data type')
  const liquidationsMetadata = MODULE_METADATA.find((record: any) => record.id === 'liquidations-table')
  check(liquidationsTable.capabilities[0] !== liquidationsMetadata.capabilities[0] && liquidationsTable.capabilities[0].instruments !== liquidationsMetadata.capabilities[0].instruments, 'catalog copies Liquidations Table capability records')

  const binance = entry('binance-usdm')
  eq(binance.type, 'connector', 'Binance USD-M type matches registry')
  same(binance.capabilities, [
    { dataType: 'trades', instruments: ['BTCUSDT'] },
    { dataType: 'candles', instruments: ['BTCUSDT'] },
    { dataType: 'orderBook', instruments: ['BTCUSDT'] },
    { dataType: 'openInterest', instruments: ['BTCUSDT'] },
    { dataType: 'fundingRate', instruments: ['BTCUSDT'] },
    { dataType: 'liquidations', instruments: ['BTCUSDT'] },
  ], 'Binance USD-M retains typed base data capabilities and typed extended connector capabilities')
  same(binance.dataTypes, ['trades', 'candles'], 'connector base available data types derive from declaration order')
  const binanceMetadata = MODULE_METADATA.find((record: any) => record.id === 'binance-usdm')
  check(binance.capabilities[0] !== binanceMetadata.capabilities[0] && binance.capabilities[0].instruments !== binanceMetadata.capabilities[0].instruments, 'catalog copies base connector capability records')
  check(binance.capabilities[2] !== binanceMetadata.extendedCapabilities[0] && binance.capabilities[2].instruments !== binanceMetadata.extendedCapabilities[0].instruments, 'catalog copies typed extended connector capability records')
  same(entry('hyperliquid').capabilities, [
    { dataType: 'trades', instruments: ['BTCUSDT'] },
    { dataType: 'candles', instruments: ['BTCUSDT'] },
    { dataType: 'orderBook', instruments: ['BTCUSDT'] },
    { dataType: 'accountFills', instruments: ['BTC'] },
  ], 'Hyperliquid keeps typed base data plus typed orderBook and accountFills capabilities')
  same(entry('hyperliquid').dataTypes, ['trades', 'candles'], 'Hyperliquid base data types derive from capabilities')
  same(entry('lighter').capabilities, [
    { dataType: 'trades', instruments: ['BTCUSDT'] },
    { dataType: 'orderBook', instruments: ['BTCUSDT'] },
    { dataType: 'liquidations', instruments: ['BTCUSDT'] },
    { dataType: 'accountFills', instruments: ['BTC'] },
  ], 'Lighter keeps typed trades base plus typed orderBook, liquidations and accountFills capabilities')
  same(entry('lighter').dataTypes, ['trades'], 'Lighter base data types derive from capabilities')
  same(entry('marketlens').capabilities, [{ dataType: 'priceLevels', instruments: ['BTC'], profiles: ['liquidation', 'stop-loss', 'take-profit'] }], 'MarketLens retains the typed BTC priceLevels capability and profiles')
  same(entry('marketlens').dataTypes, [], 'MarketLens declares no base data types')
  same(entry('mdv').capabilities, [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }], 'MDV retains the typed BTCUSDT orderBook capability')
  same(entry('polymarket').capabilities, [{ dataType: 'markets', instruments: [] }, { dataType: 'orderBook', instruments: [] }], 'Polymarket keeps typed dynamic markets and orderBook capabilities without fixed instruments')
  same(entry('polymarket').dataTypes, [], 'Polymarket declares no base data types')

  eq(entry('ema').type, 'indicator', 'EMA type matches registry')
  eq(entry('ema').displayName, 'EMA', 'EMA display name matches registry')
  same(entry('ema').capabilities, ['input:candles', 'output:ema'], 'EMA capabilities match registry')
  same(entry('ema').dataTypes, [], 'indicator string capabilities declare no base data types')
  eq(entry('line').type, 'drawing-tool', 'Line type matches registry')
  eq(entry('line').displayName, 'Line', 'Line display name matches registry')
  same(entry('line').capabilities, ['line'], 'Line capabilities match registry')
  eq(entry('aggregated-liquidations').type, 'layer', 'Aggregated Liquidations type matches registry')
  eq(entry('aggregated-liquidations').displayName, 'Aggregated Liquidations', 'Aggregated Liquidations display name matches registry')
  same(entry('aggregated-liquidations').capabilities, ['liquidations'], 'Aggregated Liquidations capabilities match registry')
  same(entry('aggregated-liquidations').dataTypes, [], 'layer string capabilities declare no base data types')
  same(entry('position-markers').capabilities, ['accountFills'], 'Position Markers capabilities match registry')

  const metadataOnly = { list: (type?: any) => moduleRegistry.list(type) }
  same(listCatalog(metadataOnly).map((item: any) => item.id), CANONICAL_ORDER, 'catalog reads only registry.list metadata')
  same(listCatalog(moduleRegistry, { type: 'tool' }).map((item: any) => item.id), ['candlestick-chart', 'kpi-card', 'liquidations-table', 'trades-table'], 'type filter narrows to tools')
  same(listCatalog(moduleRegistry, { type: 'connector' }).map((item: any) => item.id), ['binance-usdm', 'hyperliquid', 'lighter', 'marketlens', 'mdv', 'polymarket'], 'type filter narrows to connectors')
  same(listCatalog(moduleRegistry, { type: 'indicator' }).map((item: any) => item.id), ['cvd', 'ema', 'order-book-imbalance', 'rolling-vwap', 'rolling-vwap-distance', 'rsi', 'time-based-vwap'], 'type filter narrows to indicators')
  same(listCatalog(moduleRegistry, { type: 'drawing-tool' }).map((item: any) => item.id), ['anchored-vwap', 'fixed-range-volume-profile', 'line', 'rectangle'], 'type filter narrows to drawing tools')
  same(listCatalog(moduleRegistry, { type: 'layer' }).map((item: any) => item.id), ['aggregated-liquidations', 'liquidation-event-marks', 'liquidation-levels', 'position-markers', 'stop-loss-levels', 'take-profit-levels'], 'type filter narrows to layers')
  same(listCatalog(moduleRegistry, { dataType: 'trades' }).map((item: any) => item.id), ['kpi-card', 'trades-table', 'binance-usdm', 'hyperliquid', 'lighter'], 'data type filter matches declared base data')
  same(listCatalog(moduleRegistry, { dataType: 'candles' }).map((item: any) => item.id), ['candlestick-chart', 'binance-usdm', 'hyperliquid'], 'candles data type filter matches declared base data')
  same(listCatalog(moduleRegistry, { type: 'connector', dataType: 'trades' }).map((item: any) => item.id), ['binance-usdm', 'hyperliquid', 'lighter'], 'combined filters intersect for trades connectors')
  same(listCatalog(moduleRegistry, { type: 'connector', dataType: 'candles' }).map((item: any) => item.id), ['binance-usdm', 'hyperliquid'], 'combined candle filter intersects')
  same(filterCatalog(entries, { type: 'indicator', dataType: 'trades' }), [], 'indicator capability names do not imply base data types')

  const tool: ToolMetadata = {
    id: 'candles-tool', displayName: 'Candles Tool', type: 'tool', version: '2.0.0', author: 'Test Author',
    capabilities: [
      { dataType: 'candles', instruments: ['ETHUSDT'] },
      { dataType: 'trades', instruments: ['BTCUSDT', 'ETHUSDT'] },
      { dataType: 'candles', instruments: ['BTCUSDT'] },
    ],
  }
  const indicator: IndicatorMetadata = {
    id: 'rsi-indicator', displayName: 'RSI Indicator', type: 'indicator', version: '1.2.3', author: 'Test Author',
    capabilities: ['input:trades', 'output:rsi'],
  }
  const drawing: DrawingToolMetadata = {
    id: 'trend-drawing', displayName: 'Trend Drawing', type: 'drawing-tool', version: '0.2.0', author: 'Test Author',
    capabilities: ['trendline'],
  }
  const layer: LayerMetadata = {
    id: 'liquidation-layer', displayName: 'Liquidation Layer', type: 'layer', version: '0.3.0', author: 'Test Author',
    capabilities: ['liquidations'],
  }
  const customEntries = listCatalog(createModuleRegistry([layer, drawing, indicator, tool]))
  same(customEntries.map((item: any) => item.id), ['candles-tool', 'rsi-indicator', 'trend-drawing', 'liquidation-layer'], 'catalog sorts by module type then ID across base and layer types')
  same(customEntries[0].capabilities, tool.capabilities, 'data capabilities preserve registry shape')
  same(customEntries[0].dataTypes, ['candles', 'trades'], 'data types are distinct and keep declaration order')
  same(customEntries[1].capabilities, ['input:trades', 'output:rsi'], 'text capabilities match registry')
  same(customEntries[1].dataTypes, [], 'indicator declares no data types')
  same(customEntries[3].capabilities, ['liquidations'], 'layer capabilities match registry')
  same(customEntries[3].dataTypes, [], 'layer declares no data types')
  same(filterCatalog(customEntries, { dataType: 'candles' }).map((item: any) => item.id), ['candles-tool'], 'custom data type filter')
  same(filterCatalog(customEntries, { type: 'drawing-tool' }).map((item: any) => item.id), ['trend-drawing'], 'custom type filter')
  same(filterCatalog(customEntries, { type: 'layer' }).map((item: any) => item.id), ['liquidation-layer'], 'custom layer filter')

  eq(getCatalogEntry(entries, 'kpi-card')?.displayName, 'KPI Card', 'lookup by ID finds entry')
  eq(getCatalogEntry(entries, 'aggregated-liquidations')?.type, 'layer', 'lookup by ID finds layer entry')
  eq(getCatalogEntry(entries, 'missing'), undefined, 'unknown ID lookup returns undefined')
  eq(formatCapability({ dataType: 'trades', instruments: ['BTCUSDT', 'ETHUSDT'] }), 'trades: BTCUSDT, ETHUSDT', 'data capability formats with instruments')
  eq(formatCapability({ dataType: 'candles', instruments: [] }), 'candles', 'instrument-less data capability formats as data type')
  eq(formatCapability({ dataType: 'priceLevels', instruments: ['BTC'], profiles: ['liquidation', 'stop-loss', 'take-profit'] }), 'priceLevels: BTC (liquidation, stop-loss, take-profit)', 'extended capability formats with instruments and profiles')
  eq(formatCapability({ dataType: 'orderBook', instruments: ['BTCUSDT'] }), 'orderBook: BTCUSDT', 'extended capability formats with instruments')
  eq(formatCapability({ dataType: 'markets', instruments: [] }), 'markets', 'instrument-less extended capability formats as data type')
  eq(formatCapability('output:rsi'), 'output:rsi', 'text capability formats verbatim')

  const serialized = serializeCatalog(entries)
  eq(serializeCatalog(entries), serialized, 'serialisation is repeatable')
  eq(serializeCatalog([...entries].reverse()), serialized, 'serialisation canonicalises entry order')
  const parsed = JSON.parse(serialized)
  same(parsed.map((item: any) => item.id), CANONICAL_ORDER, 'serialised catalog lists modules in canonical order')
  same(Object.keys(parsed[0]), ['id', 'displayName', 'type', 'version', 'author', 'capabilities', 'dataTypes'], 'serialised fields are stable')
  same(parsed[0].capabilities, [{ dataType: 'candles', instruments: ['BTCUSDT'] }], 'serialised base capabilities match registry shape')
  same(parsed.find((item: any) => item.id === 'binance-usdm').capabilities, binance.capabilities, 'serialised typed extended connector capabilities match catalog entries')
  same(parsed.find((item: any) => item.id === 'marketlens').capabilities, entry('marketlens').capabilities, 'serialised priceLevels profiles match catalog entries')
  same(parsed.find((item: any) => item.id === 'aggregated-liquidations').capabilities, ['liquidations'], 'serialised layer capabilities match catalog entries')

  const emptyRegistry = createModuleRegistry([])
  const emptyEntries = listCatalog(emptyRegistry)
  same(emptyEntries, [], 'empty registry yields an empty catalog')
  same(filterCatalog(emptyEntries, { type: 'tool' }), [], 'filtering an empty catalog returns empty')
  eq(getCatalogEntry(emptyEntries, 'unknown'), undefined, 'unknown lookup on empty catalog is undefined')
  eq(serializeCatalog(emptyEntries), '[]', 'empty catalog serialises as an empty list')

  same(MODULE_TYPE_LABELS, { tool: 'Tool', connector: 'Connector', indicator: 'Indicator', 'drawing-tool': 'Drawing Tool', layer: 'Layer' }, 'type labels match registered module types')

  const html = render(CapabilitiesCatalog, { entries, onClose: () => {} })
  check(html.includes('aria-label="Capabilities catalog"') && html.includes('<h2') && html.includes('Capabilities catalog'), 'catalog renders a labelled region and heading')
  check(entries.every((item: any) => html.includes(`data-catalog-entry="${item.id}"`)), 'catalog renders every installed module')
  check(html.includes('data-module-type="layer"') && html.includes('>Layer<'), 'catalog renders layer entries with the Layer type label')
  check(html.includes('KPI Card') && html.includes('kpi-card') && html.includes('Liquidations Table') && html.includes('liquidations-table') && html.includes('0.1.0') && html.includes('0xViz'), 'catalog renders module identity fields including Liquidations Table')
  check(html.includes('trades: BTCUSDT') && html.includes('candles: BTCUSDT') && html.includes('orderBook: BTCUSDT') && html.includes('liquidations: BTCUSDT') && html.includes('priceLevels: BTC (liquidation, stop-loss, take-profit)') && html.includes('input:candles') && html.includes('data-catalog-capability'), 'catalog renders base, extended and string capabilities including Liquidations Table')
  check(html.includes('Supported data types') && html.includes('Available data types'), 'catalog labels supported and available data types')
  check(html.includes('role="status"') && html.includes('27 of 27 modules'), 'catalog renders a result count status')
  check(html.includes('aria-label="Close capabilities catalog"'), 'catalog exposes a labelled close action')
  check(html.includes('bg-card') && html.includes('text-card-foreground') && html.includes('text-muted-foreground') && html.includes('border-border'), 'catalog uses semantic theme classes')
  const emptyHtml = render(CapabilitiesCatalog, { entries: [] })
  check(emptyHtml.includes('No modules are registered.') && !emptyHtml.includes('data-catalog-entry'), 'empty catalog renders an empty state')
  check(!emptyHtml.includes('Close capabilities catalog'), 'close action is optional')

  const catalogSource = String((await server.ssrLoadModule('/ui/catalog/catalog.ts?raw')).default)
  same([...catalogSource.matchAll(/from '([^']+)'/g)].map((match) => match[1]), ['../../contracts/index.ts', '../../app/registry.ts'], 'catalog imports only contracts types and the registry interface')
  check(!/^import\s+(?!type\b)/m.test(catalogSource), 'catalog has no runtime imports')
  const componentSource = String((await server.ssrLoadModule('/ui/catalog/CapabilitiesCatalog.tsx?raw')).default)
  same([...componentSource.matchAll(/from '([^']+)'/g)].map((match) => match[1]), ['lucide-react', 'react', '../../contracts/index.ts', './catalog.ts', '@/ui/primitives/button', '@/ui/primitives/header-select', '@/ui/primitives/tooltip'], 'component imports only existing UI and contract dependencies')
  check(!/#[0-9a-fA-F]{3,8}\b/.test(componentSource), 'component uses semantic tokens rather than raw hex colours')
  const appSource = String((await server.ssrLoadModule('/app/App.tsx?raw')).default)
  check(appSource.includes("from '@/ui/catalog/CapabilitiesCatalog'") && appSource.includes('listCatalog(moduleRegistry)'), 'app wires the catalog from static registry metadata')
  check(appSource.includes('aria-expanded={catalogOpen}') && appSource.includes('aria-controls="capabilities-catalog"') && appSource.includes('id="capabilities-catalog"'), 'app exposes a labelled catalog toggle and panel')
  check(appSource.includes('<Canvas />') && appSource.includes('<Toolbar />'), 'existing Canvas and Toolbar remain mounted')
} finally {
  await server.close()
}
console.log(`catalog: ${checks} checks passed`)
