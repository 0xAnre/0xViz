/** Deterministic Container header title policy checks: `node container/container.test.ts`. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const render = (component: any, props: any): string => renderToStaticMarkup(createElement(component, props))
const headerOf = (html: string): string => html.match(/<header[\s\S]*?<\/header>/)?.[0] ?? ''

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { Container, HOSTED_TOOLS, HIDDEN_HEADER_TITLE_TOOL_IDS } = await server.ssrLoadModule('/container/Container.tsx')
  const { useWidgetRuntime } = await server.ssrLoadModule('/container/widgetRuntime.ts')
  const { BTC_PRICE_CARD_PRESET, BTC_LIQUIDATIONS_TABLE_PRESET, BTC_CANDLESTICK_CHART_PRESET, BTC_VWAP_WORKSPACE_PRESET } = await server.ssrLoadModule('/workspace/presets/model.ts')
  const { moduleRegistry } = await server.ssrLoadModule('/app/modules.ts')

  check(JSON.stringify(HIDDEN_HEADER_TITLE_TOOL_IDS) === JSON.stringify(['candlestick-chart']), 'only the candlestick-chart Tool hides its static Header title')
  check(HOSTED_TOOLS.map((tool: any) => `${tool.identity.id}:${tool.identity.displayName}`).join(',') === 'trades-table:Trades Table,kpi-card:KPI Card,candlestick-chart:Candlestick Chart,liquidations-table:Liquidations Table' && moduleRegistry.get('candlestick-chart')?.displayName === 'Candlestick Chart', 'hiding the visual title keeps hosted Tool identities and registry display names unchanged')

  // The chart hides its static Header title for preset, workspace-suffix and display-name titles.
  const chartCases: readonly [string, string][] = [
    [BTC_CANDLESTICK_CHART_PRESET.container.id, BTC_CANDLESTICK_CHART_PRESET.container.title],
    [BTC_VWAP_WORKSPACE_PRESET.containers[0].id, BTC_VWAP_WORKSPACE_PRESET.containers[0].title],
    ['container-chart-manual', 'Candlestick Chart'],
  ]
  for (const [id, title] of chartCases) {
    const html = render(Container, { id, title, onClose: () => {} }), header = headerOf(html)
    check(!html.includes('<h2') && !header.includes(`>${title}<`) && !header.includes(`title="${title}"`), `Candlestick Chart Container "${title}" renders without a visible static Header title`)
    check(html.includes(`<section aria-label="${title}"`) && header.includes(`aria-label="Close ${title}"`) && header.includes('container-close') && !header.includes('aria-label="Close "'), `Candlestick Chart Container "${title}" keeps its section label and close button accessible name`)
    check(header.includes('data-chart-controls=""') && html.includes('data-chart-tool=""'), `Candlestick Chart Container "${title}" keeps its Header controls usable`)
  }

  // Widget identity/settings stay intact while the chart title is hidden.
  const updates: any[] = []
  const ChartProbe = () => {
    const runtime = useWidgetRuntime()
    runtime.update({ settings: { timeframe: '1m' } })
    return createElement('span', { 'data-runtime-seed': runtime.widget?.toolId ?? 'none' })
  }
  const chartWidget = { ...BTC_CANDLESTICK_CHART_PRESET.widget, containerId: 'container-chart-seeded', settings: { timeframe: '15m', keep: true } }
  const seededChartHtml = render(Container, {
    id: 'container-chart-seeded',
    title: BTC_CANDLESTICK_CHART_PRESET.container.title,
    widget: chartWidget,
    onClose: () => {},
    onWidgetUpdate: (patch: any, identity: any) => updates.push({ patch, identity }),
    children: createElement(ChartProbe),
  })
  check(seededChartHtml.includes('data-runtime-seed="candlestick-chart"') && !seededChartHtml.includes('<h2'), 'hidden-title chart Container still provides its persisted WidgetConfig seed to hosted components')
  check(updates.length === 1 && updates[0].patch.settings.timeframe === '1m' && updates[0].identity.containerId === 'container-chart-seeded' && updates[0].identity.toolId === 'candlestick-chart' && updates[0].identity.requiredModules.map((module: any) => `${module.id}@${module.version}`).join(',') === 'candlestick-chart@^0.1.0' && chartWidget.settings.timeframe === '15m', 'hidden-title chart Container keeps WidgetConfig identity and runtime patch routing without mutating the seed')

  // Every other Widget keeps its static Header title.
  const titledCases: readonly [string, string, string][] = [
    [BTC_PRICE_CARD_PRESET.container.id, BTC_PRICE_CARD_PRESET.container.title, 'data-kpi-card-controls=""'],
    [BTC_LIQUIDATIONS_TABLE_PRESET.container.id, BTC_LIQUIDATIONS_TABLE_PRESET.container.title, 'data-liquidations-table-controls=""'],
    ['container-trades-manual', 'Trades Table', 'data-trades-table-controls=""'],
    ['container-kpi-manual', 'KPI Card', 'data-kpi-card-controls=""'],
    ['container-plain', 'Container 1', ''],
  ]
  for (const [id, title, controls] of titledCases) {
    const html = render(Container, { id, title, onClose: () => {} }), header = headerOf(html)
    check(header.includes(`<h2 title="${title}"`) && header.includes(`>${title}</h2>`) && header.includes(`aria-label="Close ${title}"`) && html.includes(`<section aria-label="${title}"`), `${title} keeps its static Header title, section label and close accessible name`)
    if (controls) check(html.includes(controls), `${title} keeps its hosted Tool Header controls`)
  }

  check(render(Container, { id: 'deterministic-chart', title: 'Candlestick Chart', onClose: () => {} }) === render(Container, { id: 'deterministic-chart', title: 'Candlestick Chart', onClose: () => {} }), 'Container title policy rendering is deterministic for identical props')

  const containerSource = String((await server.ssrLoadModule('/container/Container.tsx?raw')).default)
  check(containerSource.includes("HIDDEN_HEADER_TITLE_TOOL_IDS: readonly string[] = ['candlestick-chart']") && !containerSource.includes('hideHeaderTitle') && !containerSource.includes('titleDisplay') && !/title[a-zA-Z]*Setting/.test(containerSource), 'title hiding is a localized Container rule for the chart Tool with no title-display setting')
} finally {
  await server.close()
}
console.log(`PASS: container title policy checks (${checks} assertions)`)
