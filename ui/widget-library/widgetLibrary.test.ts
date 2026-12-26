/** Deterministic Widget Library checks: `node ui/widget-library/widgetLibrary.test.ts`. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const render = (component: any, props: any): string => renderToStaticMarkup(createElement(component, props))
const card = (html: string, id: string): string => html.match(new RegExp(`data-library-card="${id}"[\\s\\S]*?</article>`))?.[0] ?? '', addButton = (html: string, id: string): string => html.match(new RegExp(`<button[^>]*data-library-add="${id}"[^>]*>`))?.[0] ?? ''
const fake = () => { let raw: string | null = null; return { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value } } }

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { WidgetLibrary } = await server.ssrLoadModule('/ui/widget-library/WidgetLibrary.tsx')
  const { createMyWidgetsStore } = await server.ssrLoadModule('/workspace/presets/myWidgets.ts')
  const { BTC_PRICE_CARD_PRESET, BTC_LIQUIDATIONS_TABLE_PRESET } = await server.ssrLoadModule('/workspace/presets/model.ts')
  const html = render(WidgetLibrary, {})
  check(html.includes('aria-labelledby="widget-library-heading"') && html.includes('data-widget-library=""') && html.includes('id="widget-library-heading"'), 'library renders a labelled section and heading')
  check(html.includes('Predefined Widgets') && html.includes('Workspace presets') && html.includes('My Widgets'), 'library renders all three areas')
  check(['btc-price-card', 'btc-liquidations-table', 'btc-candlestick-chart', 'btc-vwap-workspace'].every((id) => html.includes(`data-library-card="${id}"`)), 'library lists predefined widgets and BTC VWAP Workspace preset')
  check(html.includes('data-library-ownership="official"') && html.includes('Official · Created by 0xViz maintainers') && html.includes('data-library-maintainer="0xViz"'), 'presets show official ownership and credit metadata')
  check(html.includes('BTC Price Card') && html.includes('BTCUSDT Last Price') && html.includes('data-library-modules="kpi-card@^0.1.0,binance-usdm@^0.1.0"'), 'predefined widget shows name, description and required modules')
  const priceCard = card(html, 'btc-price-card'), candleCard = card(html, 'btc-candlestick-chart'), liqCard = card(html, 'btc-liquidations-table'), workspaceCard = card(html, 'btc-vwap-workspace')
  check(priceCard.includes('data-library-compatible="true"') && priceCard.includes('Compatible: 2 requirements satisfied.') && priceCard.includes('data-library-add="btc-price-card"') && !addButton(priceCard, 'btc-price-card').includes(' disabled=""'), 'compatible BTC Price Card enables Add without execution')
  check(candleCard.includes('data-library-compatible="true"') && candleCard.includes('candlestick-chart × binance-usdm × candles:BTCUSDT') && !addButton(candleCard, 'btc-candlestick-chart').includes(' disabled=""'), 'compatible BTC Candlestick Chart enables Add')
  check(liqCard.includes('data-library-compatible="true"') && liqCard.includes('Compatible: 2 requirements satisfied.') && liqCard.includes('liquidations-table × binance-usdm × liquidations:BTCUSDT') && liqCard.includes('data-library-modules="liquidations-table@^0.1.0,binance-usdm@^0.1.0"') && liqCard.includes('data-library-add="btc-liquidations-table"') && !addButton(liqCard, 'btc-liquidations-table').includes(' disabled=""') && !liqCard.includes('data-library-add-reason=""'), 'compatible BTC Liquidations Table enables Add with Tool selection config and no disabled reason')
  check(!liqCard.includes('data-compatibility-warning=""') && !liqCard.includes('data-compatibility-status="missing-module"') && !liqCard.includes('data-compatibility-status="missing-capability"') && !liqCard.includes('Missing Module: liquidations-table') && !liqCard.includes('Missing Capability'), 'BTC Liquidations Table shows no compatibility warning or missing module/capability reason')
  check(workspaceCard.includes('data-library-kind="workspace"') && workspaceCard.includes('data-library-widgets="5"') && workspaceCard.includes('5 Containers · 5 Widgets'), 'BTC VWAP Workspace card shows five charts')
  check(workspaceCard.includes('data-library-compatible="true"') && workspaceCard.includes('Compatible: 5 widgets satisfied.') && !workspaceCard.includes('data-compatibility-status="missing-module"') && !workspaceCard.includes('data-compatibility-warning=""') && workspaceCard.includes('time-based-vwap') && workspaceCard.includes('aggregated-liquidations') && !addButton(workspaceCard, 'btc-vwap-workspace').includes(' disabled=""'), 'workspace preset resolves all five widgets through validator and enables Add without missing-module warnings')
  check(html.includes('data-library-my-empty=""') && html.includes('No saved widgets yet. Save a widget to reuse it here.'), 'My Widgets shows empty state')
  check(html.includes('data-library-save-reason=""') && html.includes('Open a widget in the Canvas to save it here.') && html.includes('data-library-save=""') && html.includes('disabled'), 'save state requires an explicit Canvas widget source')
  const store = createMyWidgetsStore(fake())
  const savedPrice = store.save({ name: 'Saved Price', description: 'Local card', container: BTC_PRICE_CARD_PRESET.container, widget: BTC_PRICE_CARD_PRESET.widget })
  const savedLiq = store.save({ name: 'Saved Liquidations', container: BTC_LIQUIDATIONS_TABLE_PRESET.container, widget: BTC_LIQUIDATIONS_TABLE_PRESET.widget })
  const savedMissing = store.save({ name: 'Saved Missing Module', container: BTC_PRICE_CARD_PRESET.container, widget: { ...BTC_PRICE_CARD_PRESET.widget, requiredModules: [{ id: 'kpi-card', version: '^0.1.0' }, { id: 'volume-profile', version: '^0.1.0' }] } })
  check(savedPrice.ok && savedLiq.ok && savedMissing.ok, 'seeded personal widgets save for UI rendering')
  const saveSource = { name: 'Preview BTC Price Card', description: 'Save me', container: BTC_PRICE_CARD_PRESET.container, widget: BTC_PRICE_CARD_PRESET.widget }
  const withMy = render(WidgetLibrary, { store, saveSource }), savedCard = card(withMy, 'my-widget-1'), savedLiqCard = card(withMy, 'my-widget-2'), badCard = card(withMy, 'my-widget-3')
  check(withMy.includes('data-library-my-list=""') && savedCard.includes('Saved Price') && savedCard.includes('Local card') && savedCard.includes('Personal · Created by you') && savedCard.includes('data-library-ownership="personal"'), 'My Widgets lists saved records with personal ownership and credit')
  check(savedCard.includes('data-library-my-add="my-widget-1"') && savedCard.includes('data-library-my-delete="my-widget-1"') && savedCard.includes('aria-label="Delete Saved Price"') && !addButton(savedCard, 'my-widget-1').includes(' disabled=""'), 'saved compatible widget exposes Add and Delete actions')
  check(savedLiqCard.includes('data-library-compatible="true"') && savedLiqCard.includes('Saved Liquidations') && savedLiqCard.includes('Compatible: 2 requirements satisfied.') && savedLiqCard.includes('liquidations-table × binance-usdm × liquidations:BTCUSDT') && !addButton(savedLiqCard, 'my-widget-2').includes(' disabled=""') && !savedLiqCard.includes('data-library-add-reason=""') && !savedLiqCard.includes('data-compatibility-warning=""'), 'saved Liquidations widget resolves compatible and enables Add in My Widgets')
  check(badCard.includes('data-library-compatible="false"') && badCard.includes('data-compatibility-status="missing-module"') && badCard.includes('Missing Module: volume-profile') && badCard.includes('data-compatibility-warning=""') && badCard.includes('border-destructive/30') && addButton(badCard, 'my-widget-3').includes(' disabled=""') && badCard.includes('Add unavailable: resolve the compatibility issues above.'), 'saved incompatible widget keeps validator missing-module reason, shared destructive warning and disabled Add')
  check(withMy.includes('data-library-save-name=""') && withMy.includes('value="Preview BTC Price Card"') && !withMy.includes('data-library-save-reason=""'), 'save form prefills the current widget name when a source exists')
  check(!withMy.includes('data-library-my-empty=""'), 'empty state disappears when personal widgets exist')
  check(render(WidgetLibrary, { store, saveSource }) === withMy, 'library rendering is deterministic for identical props')
  const componentSource = String((await server.ssrLoadModule('/ui/widget-library/WidgetLibrary.tsx?raw')).default)
  check(componentSource.includes('validatePreset') && !componentSource.includes('validateCompatibility') && !componentSource.includes("'missing-module'") && !componentSource.includes('semver'), 'component delegates compatibility to the preset model and canonical validator')
  check(['text-card-foreground', 'text-muted-foreground', 'text-destructive', 'border-border', 'bg-muted'].every((token) => componentSource.includes(token)) && !/#[0-9a-fA-F]{3,8}\b/.test(componentSource), 'component uses semantic theme tokens without raw hex colours')
  const imports = [...componentSource.matchAll(/from '([^']+)'/g)].map((match) => match[1])
  check(imports.every((path) => ['react', '../../workspace/core/model.ts', '../../workspace/layoutStorage.ts', '../../workspace/validation/report.ts', '../../workspace/validation/validator.ts', '@/ui/primitives/button', '@/ui/primitives/input', '../compatibility/CompatibilityWarning.tsx', '../../workspace/presets/myWidgets.ts', '../../workspace/presets/model.ts'].includes(path)), 'component imports only existing UI/workspace modules')
  const appSource = String((await server.ssrLoadModule('/app/App.tsx?raw')).default), mainSource = String((await server.ssrLoadModule('/app/main.tsx?raw')).default), toolbarSource = String((await server.ssrLoadModule('/ui/Toolbar.tsx?raw')).default)
  check(!appSource.includes('widget-library') && !mainSource.includes('widget-library') && !toolbarSource.includes('widget-library'), 'shipped app entry does not import the widget library (#78 owns wiring)')
  check(!componentSource.includes('fetch(') && !componentSource.includes('WebSocket') && !componentSource.includes('subscribe'), 'library renders config only without network or data execution')
  const previewSource = String((await server.ssrLoadModule('/ui/widget-library/preview.html?raw')).default)
  check(previewSource.includes('never imported by app') && previewSource.includes('/ui/widget-library/WidgetLibrary.tsx') && previewSource.includes('data-preview-canvas') && previewSource.includes('__vizPreviewErrors') && previewSource.includes('THEME_IDS'), 'local preview harness is non-shipped and demonstrates blank canvas, errors and themes')
} finally {
  await server.close()
}
console.log(`PASS: widget library checks (${checks} assertions)`)
