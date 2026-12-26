/** Deterministic Container header title policy checks: `node container/container.test.ts`. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const render = (component: any, props: any): string => renderToStaticMarkup(createElement(component, props))
const headerOf = (html: string): string => html.match(/<header[\s\S]*?<\/header>/)?.[0] ?? ''
const headerInnerOf = (html: string): string => headerOf(html).replace(/^<header[^>]*>/, '')

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { Container, HOSTED_TOOLS, HIDDEN_HEADER_TITLE_TOOL_IDS } = await server.ssrLoadModule('/container/Container.tsx')
  const { useWidgetRuntime } = await server.ssrLoadModule('/container/widgetRuntime.ts')
  const { BTC_PRICE_CARD_PRESET, BTC_LIQUIDATIONS_TABLE_PRESET, BTC_CANDLESTICK_CHART_PRESET, BTC_VWAP_WORKSPACE_PRESET } = await server.ssrLoadModule('/workspace/presets/model.ts')
  const { moduleRegistry } = await server.ssrLoadModule('/app/modules.ts')

  const hostedIds = HOSTED_TOOLS.map((tool: any) => tool.identity.id)
  check(JSON.stringify(HIDDEN_HEADER_TITLE_TOOL_IDS) === JSON.stringify(['trades-table', 'kpi-card', 'candlestick-chart', 'liquidations-table']) && hostedIds.every((id: string) => HIDDEN_HEADER_TITLE_TOOL_IDS.includes(id)) && hostedIds.length === HIDDEN_HEADER_TITLE_TOOL_IDS.length, 'every hosted Tool hides its static Header title and no other Tool is listed')
  check(HOSTED_TOOLS.map((tool: any) => `${tool.identity.id}:${tool.identity.displayName}`).join(',') === 'trades-table:Trades Table,kpi-card:KPI Card,candlestick-chart:Candlestick Chart,liquidations-table:Liquidations Table' && moduleRegistry.get('candlestick-chart')?.displayName === 'Candlestick Chart' && moduleRegistry.get('kpi-card')?.displayName === 'KPI Card' && moduleRegistry.get('trades-table')?.displayName === 'Trades Table' && moduleRegistry.get('liquidations-table')?.displayName === 'Liquidations Table', 'hiding the visual title keeps hosted Tool identities and registry display names unchanged')

  // Every hosted Tool hides its static Header title for preset, workspace-suffix, display-name and id titles.
  const hiddenCases: readonly [string, string, string, string][] = [
    ['trades-table', 'BTC Trades Table', 'data-trades-table-controls=""', 'data-trades-table-tool=""'],
    ['trades-table', 'Trades Table', 'data-trades-table-controls=""', 'data-trades-table-tool=""'],
    ['kpi-card', BTC_PRICE_CARD_PRESET.container.title, 'data-kpi-card-controls=""', 'data-kpi-card-tool=""'],
    ['kpi-card', 'BTC VWAP 15m · KPI Card', 'data-kpi-card-controls=""', 'data-kpi-card-tool=""'],
    ['kpi-card', 'KPI Card', 'data-kpi-card-controls=""', 'data-kpi-card-tool=""'],
    ['candlestick-chart', BTC_CANDLESTICK_CHART_PRESET.container.title, 'data-chart-controls=""', 'data-chart-tool=""'],
    ['candlestick-chart', BTC_VWAP_WORKSPACE_PRESET.containers[0].title, 'data-chart-controls=""', 'data-chart-tool=""'],
    ['candlestick-chart', 'Candlestick Chart', 'data-chart-controls=""', 'data-chart-tool=""'],
    ['liquidations-table', BTC_LIQUIDATIONS_TABLE_PRESET.container.title, 'data-liquidations-table-controls=""', 'data-liquidations-table-tool=""'],
    ['liquidations-table', 'BTC VWAP 15m · Liquidations Table', 'data-liquidations-table-controls=""', 'data-liquidations-table-tool=""'],
    ['liquidations-table', 'Liquidations Table', 'data-liquidations-table-controls=""', 'data-liquidations-table-tool=""'],
  ]
  for (const [toolId, title, controls, body] of hiddenCases) {
    const html = render(Container, { id: `container-${toolId}`, title, onClose: () => {} }), header = headerOf(html), inner = headerInnerOf(html)
    check(!html.includes('<h2') && !header.includes(`>${title}<`) && !header.includes(`title="${title}"`) && !header.includes('max-w-[24%]'), `${toolId} Container "${title}" renders without a visible static Header title or title slot`)
    check(inner.startsWith('<div class="flex min-w-0 flex-1 items-center">') && header.includes(controls) && html.includes(body), `${toolId} Container "${title}" starts its Header with the first control at the left edge`)
    check(html.includes(`<section aria-label="${title}"`) && header.includes(`aria-label="Close ${title}"`) && header.includes('container-close') && !header.includes('aria-label="Close "'), `${toolId} Container "${title}" keeps its section label and close button accessible name`)
    check(html.includes('container-drag-handle') && header.indexOf(controls) < header.indexOf('container-close'), `${toolId} Container "${title}" keeps drag framing and close on the right`)
  }

  // Widget identity/settings stay intact while every hosted title is hidden.
  const toolWidgets: readonly [string, string, string][] = [
    ['trades-table', 'BTC Trades Table', 'trades-table'],
    ['kpi-card', BTC_PRICE_CARD_PRESET.container.title, 'kpi-card'],
    ['candlestick-chart', BTC_CANDLESTICK_CHART_PRESET.container.title, 'candlestick-chart'],
    ['liquidations-table', BTC_LIQUIDATIONS_TABLE_PRESET.container.title, 'liquidations-table'],
  ]
  for (const [toolId, title, expectedTool] of toolWidgets) {
    const updates: any[] = []
    const Probe = () => {
      const runtime = useWidgetRuntime()
      runtime.update({ settings: { probe: true } })
      return createElement('span', { 'data-runtime-seed': runtime.widget?.toolId ?? 'none' })
    }
    const containerId = `container-${toolId}-seeded`
    const widget = { containerId, toolId: expectedTool, connectorId: 'binance-usdm', dataType: 'trades', instrument: 'BTCUSDT', settings: { keep: true }, requiredModules: [{ id: expectedTool, version: '^0.1.0' }] }
    const html = render(Container, {
      id: containerId,
      title,
      widget,
      onClose: () => {},
      onWidgetUpdate: (patch: any, identity: any) => updates.push({ patch, identity }),
      children: createElement(Probe),
    })
    check(html.includes(`data-runtime-seed="${expectedTool}"`) && !html.includes('<h2'), `hidden-title ${toolId} Container still provides its persisted WidgetConfig seed to hosted components`)
    check(updates.length === 1 && updates[0].patch.settings.probe === true && updates[0].identity.containerId === containerId && updates[0].identity.toolId === expectedTool && updates[0].identity.requiredModules.map((module: any) => `${module.id}@${module.version}`).join(',') === `${expectedTool}@^0.1.0` && widget.settings.keep === true, `hidden-title ${toolId} Container keeps WidgetConfig identity and runtime patch routing without mutating the seed`)
  }

  // Plain Containers that do not resolve to a hosted Tool keep their static Header title.
  const plainCases: readonly [string, string][] = [
    ['container-plain', 'Container 1'],
    ['container-custom', 'My Watchlist'],
    ['container-custom-2', 'Custom KPI Panel'],
  ]
  for (const [id, title] of plainCases) {
    const html = render(Container, { id, title, onClose: () => {} }), header = headerOf(html), inner = headerInnerOf(html)
    check(header.includes(`<h2 title="${title}"`) && header.includes(`>${title}</h2>`) && header.includes('max-w-[30%]') && inner.startsWith(`<h2 title="${title}"`) && !header.includes('-controls='), `${title} plain Container keeps its static Header title first in the Header`)
    check(header.includes(`aria-label="Close ${title}"`) && html.includes(`<section aria-label="${title}"`), `${title} plain Container keeps its section label and close accessible name`)
  }

  check(render(Container, { id: 'deterministic-chart', title: 'Candlestick Chart', onClose: () => {} }) === render(Container, { id: 'deterministic-chart', title: 'Candlestick Chart', onClose: () => {} }) && render(Container, { id: 'deterministic-plain', title: 'Container 1', onClose: () => {} }) === render(Container, { id: 'deterministic-plain', title: 'Container 1', onClose: () => {} }), 'Container title policy rendering is deterministic for identical props')

  const containerSource = String((await server.ssrLoadModule('/container/Container.tsx?raw')).default)
  check(containerSource.includes("HIDDEN_HEADER_TITLE_TOOL_IDS: readonly string[] = ['trades-table', 'kpi-card', 'candlestick-chart', 'liquidations-table']") && !containerSource.includes('max-w-[24%]') && !containerSource.includes('hideHeaderTitle') && !containerSource.includes('titleDisplay') && !/title[a-zA-Z]*Setting/.test(containerSource), 'title hiding is a localized Container rule for every hosted Tool with no title-display setting')
} finally {
  await server.close()
}
console.log(`PASS: container title policy checks (${checks} assertions)`)
