/** Deterministic appearance checks: precedence, theme preservation, persistence and chart token overrides. */
import { readFileSync } from 'node:fs'
import { chartColors } from '../../tools/candlestick/chartModel.ts'
import { createWorkspace } from '../core/index.ts'
import { APPEARANCE_VERSION, DEFAULT_APPEARANCE, DEFAULT_THEME, THEMES, THEME_IDS, applyWorkspaceAppearance, normalizeColor, normalizeOverrides, parseAppearanceSettings, readWorkspaceAppearance, resolveAppearance, serializeAppearanceSettings, setAppearanceTheme, type AppearanceState } from './index.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (actual: unknown, expected: unknown, message: string) => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string) => eq(JSON.stringify(actual), JSON.stringify(expected), message)

same(THEME_IDS, ['neutral', 'stone', 'mauve', 'taupe', 'olive', 'black', 'cream'], 'seven #7 themes are available')
eq(THEMES.length, 7, 'each theme has a label'); eq(DEFAULT_THEME, 'neutral', 'Neutral Dark stays the default theme')
const css = readFileSync(new URL('../../app/app.css', import.meta.url), 'utf8')
for (const theme of THEME_IDS) check(css.includes(`[data-theme='${theme}'] {`), `${theme} token block is preserved`)

const state: AppearanceState = {
  theme: 'stone',
  global: { candleUpColor: '#ffffff', candleDownColor: '#111111', indicatorColor: '#222222', indicatorLineWidth: 2 },
  tools: { 'candlestick-chart': { candleDownColor: '#00ff00', indicatorColor: '#0000ff' }, other: { candleUpColor: '#abcdef' } },
  widgets: { 'container-1': { candleUpColor: '#ff0000', indicatorLineWidth: 4 } },
}
same(resolveAppearance(state), { theme: 'stone', candleUpColor: '#ffffff', candleDownColor: '#111111', indicatorColor: '#222222', indicatorLineWidth: 2 }, 'global overrides apply to every target')
same(resolveAppearance(state, { toolId: 'other' }), { theme: 'stone', candleUpColor: '#abcdef', candleDownColor: '#111111', indicatorColor: '#222222', indicatorLineWidth: 2 }, 'tool override beats global and inherits its other fields')
same(resolveAppearance(state, { toolId: 'candlestick-chart', widgetId: 'container-1' }), { theme: 'stone', candleUpColor: '#ff0000', candleDownColor: '#00ff00', indicatorColor: '#0000ff', indicatorLineWidth: 4 }, 'Global → Tool → Widget resolves per field with the most specific explicit choice winning')
same(resolveAppearance(DEFAULT_APPEARANCE, { toolId: 'candlestick-chart', widgetId: 'container-1' }), { theme: 'neutral' }, 'absent overrides leave theme tokens in charge')
eq(normalizeColor('#abc'), '#aabbcc', 'short hex colours normalize'); eq(normalizeColor('red'), undefined, 'invalid colours are rejected')
same(normalizeOverrides({ candleUpColor: 'red', indicatorLineWidth: 9 }), {}, 'invalid explicit fields are ignored')

const switched = setAppearanceTheme(state, 'cream')
eq(switched.theme, 'cream', 'theme switch updates only the theme')
check(switched.global === state.global && switched.tools === state.tools && switched.widgets === state.widgets, 'theme switch preserves every explicit override')
const serialized = serializeAppearanceSettings(state)
eq(serialized.version, APPEARANCE_VERSION, 'persisted appearance carries its format version')
same(parseAppearanceSettings(serialized), state, 'workspace appearance round-trips')
same(parseAppearanceSettings(serializeAppearanceSettings(switched)), { ...state, theme: 'cream' }, 'persisted theme switch keeps explicit overrides')
same(parseAppearanceSettings(null), DEFAULT_APPEARANCE, 'missing appearance falls back to defaults')
same(parseAppearanceSettings({ version: APPEARANCE_VERSION, theme: 'neon' }), DEFAULT_APPEARANCE, 'unknown theme falls back safely')
same(parseAppearanceSettings({ version: 2, theme: 'cream' }), DEFAULT_APPEARANCE, 'unknown format version falls back to defaults')
same(parseAppearanceSettings({ version: APPEARANCE_VERSION, theme: 'cream', global: { candleUpColor: 'red', candleDownColor: '#abc', indicatorLineWidth: 9 }, tools: { '  ': {}, candlestick: { indicatorColor: '#00f' } }, widgets: { bad: 'nope' } }),
  { theme: 'cream', global: { candleDownColor: '#aabbcc' }, tools: { candlestick: { indicatorColor: '#0000ff' } }, widgets: {} }, 'invalid persisted fields are dropped without losing valid overrides')

const workspace = createWorkspace('workspace-a', 'Appearance', { keep: true })
const persisted = applyWorkspaceAppearance(workspace, state)
check(workspace.settings.appearance === undefined, 'applying appearance leaves the original Workspace unchanged')
same(persisted.settings.keep, true, 'applying appearance preserves other Workspace settings')
same(readWorkspaceAppearance(persisted), state, 'appearance reads back from Workspace settings')
same(readWorkspaceAppearance(workspace), DEFAULT_APPEARANCE, 'Workspace without appearance reads defaults')

const base = { background: '#fdf6e3', foreground: 'oklch(0.27 0.022 55)', mutedForeground: 'oklch(0.47 0.028 60)', up: 'oklch(0.5 0.11 152)', down: 'oklch(0.48 0.185 27.5)' }
const themed = chartColors(base)
eq(themed.background, 'rgb(253, 246, 227)', 'chart background follows the theme token'); eq(themed.lineWidth, 2, 'indicator line width defaults to 2')
const resolved = resolveAppearance(state, { toolId: 'candlestick-chart', widgetId: 'container-1' })
const overridden = chartColors({ ...base, overrides: resolved })
eq(overridden.background, 'rgb(253, 246, 227)', 'chart background keeps following the theme token')
check(overridden.labelText.startsWith('rgba(') && overridden.labelText.endsWith(', 0.5)'), 'axis ink keeps following the theme token')
eq(overridden.up, 'rgb(255, 0, 0)', 'widget candle up override persists'); eq(overridden.down, 'rgb(0, 255, 0)', 'tool candle down override persists')
check(overridden.series.every((color: string) => color === 'rgb(0, 0, 255)'), 'indicator colour override applies to the analysis palette')
eq(overridden.lineWidth, 4, 'widget indicator line-width override wins')
const dark = chartColors({ background: 'transparent', foreground: 'oklch(0.985 0 0)', mutedForeground: 'oklch(0.708 0 0)', up: 'oklch(0.87 0 0)', down: 'oklch(0.704 0.191 22.216)', overrides: resolved })
eq(dark.background, 'transparent', 'theme switch updates the chart background token')
check(dark.crosshair !== overridden.crosshair, 'crosshair ink follows the new theme token')
eq(dark.up, 'rgb(255, 0, 0)', 'explicit candle colours persist across a theme switch'); eq(dark.down, 'rgb(0, 255, 0)', 'tool candle colours persist across a theme switch')
eq(dark.lineWidth, 4, 'indicator line width persists across a theme switch')
const toolSource = readFileSync(new URL('../../tools/candlestick/CandlestickChartTool.tsx', import.meta.url), 'utf8')
check(toolSource.includes('useResolvedAppearance') && toolSource.includes('chartLineWidth'), 'chart tool applies resolved appearance overrides')
const hostSource = readFileSync(new URL('../../tools/chart/analysisHost.ts', import.meta.url), 'utf8')
check(hostSource.includes('colors.lineWidth') && hostSource.includes('lineWidth: lineWidth()'), 'analysis host applies indicator line-width overrides')
console.log(`PASS: appearance checks (${checks} assertions)`)
