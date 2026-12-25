/**
 * Deterministic capabilities catalog checks: metadata-only listing, filtering,
 * serialisation, SSR markup, semantic tokens and static independence.
 * Run from the repo root: `node ui/catalog/catalog.test.ts`.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import type { DrawingToolMetadata, IndicatorMetadata, ToolMetadata } from '../../contracts/index.ts'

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

  const entries = listCatalog(moduleRegistry)
  eq(entries.length, 4, 'catalog lists every installed metadata record')
  same(entries.map((entry: any) => entry.id), ['candlestick-chart', 'kpi-card', 'trades-table', 'binance-usdm'], 'catalog order is canonical: type then ID')
  const candlestick = entries[0]
  eq(candlestick.type, 'tool', 'Candlestick Chart type matches registry')
  eq(candlestick.displayName, 'Candlestick Chart', 'Candlestick Chart display name matches registry')
  same(candlestick.capabilities, [{ dataType: 'candles', instruments: ['BTCUSDT'] }], 'Candlestick Chart capabilities match registry')
  same(candlestick.dataTypes, ['candles'], 'Candlestick Chart data types derive from capabilities')
  const kpi = entries[1]
  eq(kpi.type, 'tool', 'KPI Card type matches registry')
  eq(kpi.displayName, 'KPI Card', 'KPI Card display name matches registry')
  eq(kpi.version, '0.1.0', 'KPI Card version matches registry')
  eq(kpi.author, '0xViz', 'KPI Card author matches registry')
  same(kpi.capabilities, [{ dataType: 'trades', instruments: ['BTCUSDT'] }], 'KPI Card capabilities match registry')
  same(kpi.dataTypes, ['trades'], 'KPI Card data types derive from capabilities')
  check(kpi.capabilities[0] !== MODULE_METADATA[0].capabilities[0], 'catalog copies capability records')
  check(kpi.capabilities[0].instruments !== MODULE_METADATA[0].capabilities[0].instruments, 'catalog copies instrument lists')
  const tradesTable = entries[2]
  eq(tradesTable.type, 'tool', 'Trades Table type matches registry')
  eq(tradesTable.displayName, 'Trades Table', 'Trades Table display name matches registry')
  same(tradesTable.capabilities, [{ dataType: 'trades', instruments: ['BTCUSDT'] }], 'Trades Table capabilities match registry')
  same(tradesTable.dataTypes, ['trades'], 'Trades Table data types derive from capabilities')
  same(entries[3].capabilities, MODULE_METADATA[2].capabilities, 'connector capabilities match registry')
  same(entries[3].dataTypes, ['trades', 'candles'], 'connector available data types derive from capabilities')

  const metadataOnly = { list: (type?: any) => moduleRegistry.list(type) }
  same(listCatalog(metadataOnly).map((entry: any) => entry.id), ['candlestick-chart', 'kpi-card', 'trades-table', 'binance-usdm'], 'catalog reads only registry.list metadata')
  same(listCatalog(moduleRegistry, { type: 'tool' }).map((entry: any) => entry.id), ['candlestick-chart', 'kpi-card', 'trades-table'], 'type filter narrows to tools')
  same(listCatalog(moduleRegistry, { type: 'indicator' }), [], 'type filter with no matches returns empty')
  same(listCatalog(moduleRegistry, { dataType: 'trades' }).map((entry: any) => entry.id), ['kpi-card', 'trades-table', 'binance-usdm'], 'data type filter matches declared data')
  same(listCatalog(moduleRegistry, { dataType: 'candles' }).map((entry: any) => entry.id), ['candlestick-chart', 'binance-usdm'], 'candles data type filter matches declared data')
  same(listCatalog(moduleRegistry, { type: 'connector', dataType: 'trades' }).map((entry: any) => entry.id), ['binance-usdm'], 'combined filters intersect')
  same(listCatalog(moduleRegistry, { type: 'connector', dataType: 'candles' }).map((entry: any) => entry.id), ['binance-usdm'], 'combined candle filter intersects')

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
  const customEntries = listCatalog(createModuleRegistry([drawing, indicator, tool]))
  same(customEntries.map((entry: any) => entry.id), ['candles-tool', 'rsi-indicator', 'trend-drawing'], 'catalog sorts by module type then ID')
  same(customEntries[0].capabilities, tool.capabilities, 'data capabilities preserve registry shape')
  same(customEntries[0].dataTypes, ['candles', 'trades'], 'data types are distinct and keep declaration order')
  same(customEntries[1].capabilities, ['input:trades', 'output:rsi'], 'text capabilities match registry')
  same(customEntries[1].dataTypes, [], 'indicator declares no data types')
  same(filterCatalog(customEntries, { dataType: 'candles' }).map((entry: any) => entry.id), ['candles-tool'], 'custom data type filter')
  same(filterCatalog(customEntries, { type: 'drawing-tool' }).map((entry: any) => entry.id), ['trend-drawing'], 'custom type filter')

  eq(getCatalogEntry(entries, 'kpi-card')?.displayName, 'KPI Card', 'lookup by ID finds entry')
  eq(getCatalogEntry(entries, 'missing'), undefined, 'unknown ID lookup returns undefined')
  eq(formatCapability({ dataType: 'trades', instruments: ['BTCUSDT', 'ETHUSDT'] }), 'trades: BTCUSDT, ETHUSDT', 'data capability formats with instruments')
  eq(formatCapability({ dataType: 'candles', instruments: [] }), 'candles', 'instrument-less data capability formats as data type')
  eq(formatCapability('output:rsi'), 'output:rsi', 'text capability formats verbatim')

  const serialized = serializeCatalog(entries)
  eq(serializeCatalog(entries), serialized, 'serialisation is repeatable')
  eq(serializeCatalog([...entries].reverse()), serialized, 'serialisation canonicalises entry order')
  const parsed = JSON.parse(serialized)
  same(parsed.map((entry: any) => entry.id), ['candlestick-chart', 'kpi-card', 'trades-table', 'binance-usdm'], 'serialised catalog lists modules')
  same(Object.keys(parsed[0]), ['id', 'displayName', 'type', 'version', 'author', 'capabilities', 'dataTypes'], 'serialised fields are stable')
  same(parsed[0].capabilities, [{ dataType: 'candles', instruments: ['BTCUSDT'] }], 'serialised capabilities match registry shape')

  const emptyRegistry = createModuleRegistry([])
  const emptyEntries = listCatalog(emptyRegistry)
  same(emptyEntries, [], 'empty registry yields an empty catalog')
  same(filterCatalog(emptyEntries, { type: 'tool' }), [], 'filtering an empty catalog returns empty')
  eq(getCatalogEntry(emptyEntries, 'unknown'), undefined, 'unknown lookup on empty catalog is undefined')
  eq(serializeCatalog(emptyEntries), '[]', 'empty catalog serialises as an empty list')

  same(MODULE_TYPE_LABELS, { tool: 'Tool', connector: 'Connector', indicator: 'Indicator', 'drawing-tool': 'Drawing Tool' }, 'type labels match registered module types')

  const html = render(CapabilitiesCatalog, { entries, onClose: () => {} })
  check(html.includes('aria-label="Capabilities catalog"') && html.includes('<h2') && html.includes('Capabilities catalog'), 'catalog renders a labelled region and heading')
  check(html.includes('data-catalog-entry="candlestick-chart"') && html.includes('data-catalog-entry="kpi-card"') && html.includes('data-catalog-entry="trades-table"') && html.includes('data-catalog-entry="binance-usdm"'), 'catalog renders each installed module')
  check(html.includes('KPI Card') && html.includes('kpi-card') && html.includes('0.1.0') && html.includes('0xViz'), 'catalog renders module identity fields')
  check(html.includes('trades: BTCUSDT') && html.includes('candles: BTCUSDT') && html.includes('data-catalog-capability'), 'catalog renders declared capabilities')
  check(html.includes('Supported data types') && html.includes('Available data types'), 'catalog labels supported and available data types')
  check(html.includes('role="status"') && html.includes('4 of 4 modules'), 'catalog renders a result count status')
  check(html.includes('aria-label="Close capabilities catalog"'), 'catalog exposes a labelled close action')
  check(html.includes('bg-card') && html.includes('text-card-foreground') && html.includes('text-muted-foreground') && html.includes('ring-foreground/10'), 'catalog uses semantic theme classes')
  const emptyHtml = render(CapabilitiesCatalog, { entries: [] })
  check(emptyHtml.includes('No modules are registered.') && !emptyHtml.includes('data-catalog-entry'), 'empty catalog renders an empty state')
  check(!emptyHtml.includes('Close capabilities catalog'), 'close action is optional')

  const catalogSource = String((await server.ssrLoadModule('/ui/catalog/catalog.ts?raw')).default)
  same([...catalogSource.matchAll(/from '([^']+)'/g)].map((match) => match[1]), ['../../contracts/index.ts', '../../app/registry.ts'], 'catalog imports only contracts types and the registry interface')
  check(!/^import\s+(?!type\b)/m.test(catalogSource), 'catalog has no runtime imports')
  const componentSource = String((await server.ssrLoadModule('/ui/catalog/CapabilitiesCatalog.tsx?raw')).default)
  same([...componentSource.matchAll(/from '([^']+)'/g)].map((match) => match[1]), ['lucide-react', 'react', '../../contracts/index.ts', './catalog.ts'], 'component imports only existing UI and contract dependencies')
  check(!/#[0-9a-fA-F]{3,8}\b/.test(componentSource), 'component uses semantic tokens rather than raw hex colours')
  const appSource = String((await server.ssrLoadModule('/app/App.tsx?raw')).default)
  check(appSource.includes("from '@/ui/catalog/CapabilitiesCatalog'") && appSource.includes('listCatalog(moduleRegistry)'), 'app wires the catalog from static registry metadata')
  check(appSource.includes('aria-expanded={catalogOpen}') && appSource.includes('aria-controls="capabilities-catalog"') && appSource.includes('id="capabilities-catalog"'), 'app exposes a labelled catalog toggle and panel')
  check(appSource.includes('<Canvas />') && appSource.includes('<Toolbar />'), 'existing Canvas and Toolbar remain mounted')
} finally {
  await server.close()
}
console.log(`catalog: ${checks} checks passed`)
