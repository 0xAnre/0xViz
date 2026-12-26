/**
 * Deterministic visualization checks: geometry/summary, SSR markup, theme
 * tokens, dependency policy and static independence.
 * Run from the repo root: `node ui/visualizations/visualizations.test.ts`.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const eq = (actual: unknown, expected: unknown, message: string) =>
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string) =>
  eq(JSON.stringify(actual), JSON.stringify(expected), message)
const render = (component: any, props: any): string => renderToStaticMarkup(createElement(component, props))

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { buildSparklineLayout: layout, memoizedSparklineLayout: sharedLayout, resolveSparklineDomain: domain, describeSparkline: describe } = await server.ssrLoadModule('/ui/visualizations/sparklineGeometry.ts')
  const { Sparkline, formatCompactValue } = await server.ssrLoadModule('/ui/visualizations/Sparkline.tsx')
  const { KpiCard } = await server.ssrLoadModule('/ui/visualizations/KpiCard.tsx')

  same(domain([10, 20, 15]), [10, 20], 'line domain hugs data')
  same(domain([10, 20], true), [0, 20], 'bar domain includes zero')
  same(domain([-5, 3], true), [-5, 3], 'negative values span zero')
  same(domain([5, 5]), [4, 6], 'flat line domain is centred')
  same(domain([0, 0], true), [0, 1], 'flat zero bars stay valid')
  same(domain([]), [0, 1], 'empty domain is valid')
  same(domain([10, NaN, 20]), [10, 20], 'missing values are ignored')

  const line = layout([10, 20, 15], { variant: 'line', width: 100, height: 32 })
  eq(line.points.length, 3, 'one point per value')
  check(line.linePath.startsWith('M') && line.areaPath === '' && line.barsPath === '', 'line builds only a line path')
  check(line.points.every((point: { x: number }) => point.x >= 1.5 && point.x <= 98.5), 'point x stays inside padding')
  check(Math.abs(line.points[0].y - 30) < 1e-9 && Math.abs(line.points[1].y - 2) < 1e-9, 'y maps domain into padded height')
  const area = layout([10, 20, 15], { variant: 'area' })
  check(area.areaPath.endsWith('Z') && area.linePath === line.linePath, 'area closes to baseline and shares stroke path')
  const bars = layout([2, -2, 3], { variant: 'bar' })
  eq(bars.barCenters.length, 3, 'one bar centre per value')
  eq((bars.barsPath.match(/Z/g) ?? []).length, 3, 'one bar segment per non-zero value')
  check(bars.baselineY > 2 && bars.baselineY < 32, 'bar baseline sits inside chart')
  eq((layout([0, 2], { variant: 'bar' }).barsPath.match(/Z/g) ?? []).length, 1, 'zero-height bar omitted')
  check(layout([1, 2, 3], { variant: 'line', curve: 'linear' }).linePath !== layout([1, 2, 3], { variant: 'line', curve: 'step' }).linePath, 'curve option changes path')

  const sharedValues = Object.freeze([10, 20, 15])
  const sharedLine = sharedLayout(sharedValues, { variant: 'line', width: 100, height: 32 })
  check(sharedLayout(sharedValues, { variant: 'line', width: 100, height: 32 }) === sharedLine, 'frozen shared values reuse one layout')
  check(sharedLayout(sharedValues, { variant: 'line' }) === sharedLine, 'default options share the same cache entry')
  check(sharedLayout(sharedValues, { variant: 'area', width: 100, height: 32 }) !== sharedLine, 'distinct variant gets its own cached layout')
  check(sharedLayout(sharedValues, { variant: 'line', curve: 'step', width: 100, height: 32 }) !== sharedLine, 'distinct curve gets its own cached layout')
  check(sharedLayout(sharedValues, { variant: 'line', height: 48 }) !== sharedLine, 'distinct height gets its own cached layout')
  check(sharedLayout(Object.freeze([10, 20, 15]), { variant: 'line', width: 100, height: 32 }) !== sharedLine, 'distinct frozen arrays do not share layout')
  check(sharedLayout(Object.freeze([2, -2, 3]), { variant: 'bar' }).barsPath.length > 0, 'cached bar layout keeps its bars path')
  const mutableValues = [10, 20, 15]
  const mutableFirst = sharedLayout(mutableValues, { variant: 'line' })
  mutableValues.push(30)
  const mutableSecond = sharedLayout(mutableValues, { variant: 'line' })
  check(mutableFirst !== mutableSecond && mutableSecond.points.length === 4, 'mutable value arrays are never cached')

  const plain = (value: number) => String(value)
  eq(describe([], plain), 'No data', 'empty summary')
  eq(describe([5], plain), '1 point: 5', 'single point summary')
  eq(describe([10, 20, 15, 30], plain), '4 points, from 10 to 30, up 200%', 'growth summary')
  eq(describe([30, 10], plain), '2 points, from 30 to 10, down 67%', 'decline summary')
  eq(describe([0, 5], plain), '2 points, from 0 to 5', 'zero-first summary omits percent')
  eq(describe([5, 5], plain), '2 points, from 5 to 5, unchanged', 'flat summary')
  eq(formatCompactValue(1500), '1.5K', 'default formatter compacts values')

  const lineHtml = render(Sparkline, { values: [10, 20, 30] })
  check(lineHtml.includes('role="img"') && lineHtml.includes('aria-label="3 points, from 10 to 30, up 200%"'), 'line accessible summary')
  check(lineHtml.includes('viewBox="0 0 100 32"') && lineHtml.includes('preserveAspectRatio="none"'), 'responsive via viewBox')
  check(lineHtml.includes('data-sparkline="line"') && lineHtml.includes('stroke="var(--chart-1)"') && !lineHtml.includes('fill-opacity'), 'line uses semantic token stroke')
  const areaHtml = render(Sparkline, { values: [10, 20, 30], variant: 'area', color: 'var(--chart-2)', ariaLabel: 'Custom series', height: 48, className: 'mt-1' })
  check(areaHtml.includes('data-sparkline="area"') && areaHtml.includes('fill="var(--chart-2)"') && areaHtml.includes('fill-opacity="0.18"') && areaHtml.includes('stroke="var(--chart-2)"'), 'area draws fill and stroke')
  check(areaHtml.includes('aria-label="Custom series"') && areaHtml.includes('viewBox="0 0 100 48"') && areaHtml.includes('class="block w-full mt-1"'), 'area respects overrides')
  const barHtml = render(Sparkline, { values: [2, -1, 3], variant: 'bar' })
  check(barHtml.includes('data-sparkline="bar"') && barHtml.includes('fill="var(--chart-1)"') && !barHtml.includes('stroke='), 'bar draws filled bars only')
  const emptyHtml = render(Sparkline, { values: [] })
  check(emptyHtml.includes('aria-label="No data"') && !emptyHtml.includes('<path'), 'empty sparkline has summary and no path')

  const upCard = render(KpiCard, { label: 'Price', value: 61000, change: 2.4, format: (v: number) => `$${v}`, values: [1, 2, 3], sparklineVariant: 'bar' })
  check(upCard.includes('aria-label="Price KPI"') && upCard.includes('$61000') && upCard.includes('+2.4%') && upCard.includes('text-up'), 'KPI renders label, formatted value and positive change')
  check(upCard.includes('bg-card') && upCard.includes('text-card-foreground') && upCard.includes('text-muted-foreground') && upCard.includes('ring-foreground/10'), 'KPI uses semantic theme classes')
  check(upCard.includes('data-sparkline="bar"') && upCard.includes('aria-label="3 points, from $1 to $3, up 200%"'), 'KPI renders Sparkline variant with formatted summary')
  const downCard = render(KpiCard, { label: 'Drawdown', value: 5, change: -1.3, formatChange: (c: number) => `${c}%`, values: [5, 4, 3], sparklineVariant: 'area' })
  check(downCard.includes('-1.3%') && downCard.includes('text-down') && downCard.includes('data-sparkline="area"'), 'negative change uses down token and area variant')
  const flatCard = render(KpiCard, { label: 'Flat', value: 1500, change: 0 })
  check(flatCard.includes('text-muted-foreground') && flatCard.includes('0.0%') && flatCard.includes('1.5K') && !flatCard.includes('<svg'), 'zero change is neutral and omits Sparkline without values')
  const bareCard = render(KpiCard, { label: 'Bare', value: 10 })
  check(!bareCard.includes('data-kpi-change') && !bareCard.includes('<svg'), 'KPI omits absent change and Sparkline')
  const plainCard = render(KpiCard, { label: 'Price', value: 61000, change: 2.4, values: [1, 2, 3], variant: 'plain' })
  check(plainCard.includes('data-kpi-frame="plain"') && !plainCard.includes('bg-card') && !plainCard.includes('ring-foreground/10') && !plainCard.includes('p-3'), 'plain KPI variant drops the nested card frame for a single Container panel body')
  check(plainCard.includes('text-2xl font-semibold') && plainCard.includes('tracking-tight') && plainCard.includes('tabular-nums') && plainCard.includes('text-xs text-muted-foreground'), 'KPI keeps 0xDeck 2xl value and xs muted caption tokens')

  const css = String((await server.ssrLoadModule('/app/app.css?raw')).default)
  for (const theme of ['neutral', 'stone', 'mauve', 'taupe', 'olive', 'black', 'cream']) {
    const block = css.match(new RegExp(`\\[data-theme='${theme}'\\]\\s*\\{([^}]*)\\}`))?.[1] ?? ''
    for (const token of ['--background', '--foreground', '--card', '--card-foreground', '--muted-foreground', '--chart-1', '--up', '--down']) {
      check(block.includes(`${token}:`), `${theme} defines ${token}`)
    }
  }
  check(css.includes('--color-card: var(--card)') && css.includes('--color-up: var(--up)') && css.includes('--color-down: var(--down)'), 'semantic colors map to theme tokens')

  for (const file of ['sparklineGeometry.ts', 'Sparkline.tsx', 'KpiCard.tsx']) {
    const source = String((await server.ssrLoadModule(`/ui/visualizations/${file}?raw`)).default)
    for (const match of source.matchAll(/from '([^']+)'/g)) {
      check(/^(\.\/|d3-(array|scale|shape)$)/.test(match[1]), `${file} only uses allowed imports (found ${match[1]})`)
    }
    check(!/\b(?:setInterval|setTimeout|requestAnimationFrame|ResizeObserver|MutationObserver|IntersectionObserver|addEventListener)\b/.test(source), `${file} adds no timers, observers or event listeners`)
  }
  const pkg = JSON.parse(String((await server.ssrLoadModule('/package.json?raw')).default))
  for (const name of ['d3-array', 'd3-scale', 'd3-shape']) check(name in pkg.dependencies, `package.json declares ${name}`)
  for (const name of ['motion', 'framer-motion', '@bklitui/ui', '@number-flow/react', '@base-ui/react', 'd3', 'd3-geo', 'd3-sankey', 'topojson-client']) {
    check(!(name in pkg.dependencies) && !(name in pkg.devDependencies), `package.json excludes ${name}`)
  }
} finally {
  await server.close()
}
console.log(`visualizations: ${checks} checks passed`)
