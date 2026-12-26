/** Deterministic shell integration checks: `node ui/shell/shell.test.ts`. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const render = (component: any, props: any = {}): string => renderToStaticMarkup(createElement(component, props))

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const overlay = await server.ssrLoadModule('/ui/shell/overlay.ts')
  const core = await server.ssrLoadModule('/workspace/core/index.ts')
  const { applyWidgetRuntimePatch, useWidgetRuntime } = await server.ssrLoadModule('/container/widgetRuntime.ts')
  const { BTC_PRICE_CARD_PRESET, BTC_LIQUIDATIONS_TABLE_PRESET, BTC_CANDLESTICK_CHART_PRESET, BTC_VWAP_WORKSPACE_PRESET, presetAddition, validationWidget } = await server.ssrLoadModule('/workspace/presets/model.ts')
  const { validateCompatibility } = await server.ssrLoadModule('/workspace/validation/validator.ts')
  const { validateWidgetRequirements } = await server.ssrLoadModule('/workspace/validation/preset.ts')
  const { moduleRegistry } = await server.ssrLoadModule('/app/modules.ts')
  const { Toolbar } = await server.ssrLoadModule('/ui/Toolbar.tsx')
  const base = core.createDefaultWorkspaceConfig(), container = BTC_PRICE_CARD_PRESET.container, widget = { ...BTC_PRICE_CARD_PRESET.widget }
  const layout = { containers: [container], stackOrder: [container.id] }
  const withLayout = { ...base, workspaces: base.workspaces.map((ws: any) => ({ ...ws, screens: ws.screens.map((screen: any, index: number) => index === 0 ? { ...screen, layout } : screen) })) }
  const overlayWithWidget = overlay.addOverlayWidget(overlay.emptyOverlay(), 'workspace-1', 0, widget)
  const merged = overlay.mergeWorkspaceOverlay(withLayout, overlayWithWidget)
  check(merged.workspaces[0].screens[0].widgets.length === 1 && merged.workspaces[0].screens[0].widgets[0].toolId === 'kpi-card', 'shell overlay composes an added preset widget into the active Screen widgets')
  const parsed = core.parseWorkspaceConfig(core.serializeWorkspaceConfig(merged))
  check(parsed && parsed.workspaces[0].screens[0].widgets.length === 1 && parsed.workspaces[0].screens[0].widgets[0].requiredModules.length === 2, 'composed workspace round-trips through canonical workspace storage')
  check(validateCompatibility({ modules: parsed.workspaces[0].screens[0].widgets[0].requiredModules }).compatible, 'composed widget requirements validate through the canonical validator')
  const seededWidget = { ...widget, settings: { value: 'last-price', sparklineVariant: 'line', keep: true }, requiredModules: [{ id: 'kpi-card', version: '^0.1.0' }, { id: 'binance-usdm', version: '^0.1.0' }] }
  const withSeededWidget = { ...withLayout, workspaces: withLayout.workspaces.map((ws: any) => ({ ...ws, screens: ws.screens.map((screen: any, index: number) => index === 0 ? { ...screen, widgets: [seededWidget] } : screen) })) }
  const replacedWidget = { ...seededWidget, instrument: 'ETHUSDT', settings: { ...seededWidget.settings, sparklineVariant: 'bar' } }
  const replaced = overlay.mergeWorkspaceOverlay(withSeededWidget, overlay.addOverlayWidget(overlay.emptyOverlay(), 'workspace-1', 0, replacedWidget))
  check(replaced.workspaces[0].screens[0].widgets.length === 1 && replaced.workspaces[0].screens[0].widgets[0] === replacedWidget, 'overlay runtime widget replaces the existing base widget for the same containerId/screenIndex in place without duplicates')
  const patched = applyWidgetRuntimePatch(seededWidget, { dataType: 'trades', instrument: 'SOLUSDT', settings: { sparklineVariant: 'line' } })
  check(patched && patched.containerId === seededWidget.containerId && patched.toolId === 'kpi-card' && patched.connectorId === 'binance-usdm' && patched.dataType === 'trades' && patched.instrument === 'SOLUSDT' && patched.settings.value === 'last-price' && patched.settings.sparklineVariant === 'line' && patched.settings.keep === true && patched.requiredModules.length === 2, 'runtime patch merges selection and settings without losing unrelated fields')
  const created = applyWidgetRuntimePatch(undefined, { connectorId: 'binance-usdm', dataType: 'candles', instrument: 'BTCUSDT', settings: { timeframe: '1m' }, requiredModules: [{ id: 'candlestick-chart', version: '^0.1.0' }, { id: 'binance-usdm', version: '^0.1.0' }] }, { containerId: 'manual-container', toolId: 'candlestick-chart', requiredModules: [{ id: 'candlestick-chart', version: '^0.1.0' }] })
  check(created && created.containerId === 'manual-container' && created.toolId === 'candlestick-chart' && created.settings.timeframe === '1m' && created.requiredModules.length === 2, 'runtime patch creates a valid minimal WidgetConfig from Container Tool identity on first update')
  check(applyWidgetRuntimePatch(undefined, { settings: { ignored: true } }) === undefined, 'runtime patch without a persisted seed or identity is a safe no-op')
  const parsedPatch = core.parseWorkspaceConfig(core.serializeWorkspaceConfig(overlay.mergeWorkspaceOverlay(withSeededWidget, overlay.addOverlayWidget(overlay.emptyOverlay(), 'workspace-1', 0, patched))))
  check(parsedPatch && parsedPatch.workspaces[0].screens.length === 9 && parsedPatch.workspaces[0].screens[0].widgets.length === 1 && parsedPatch.workspaces[0].screens[0].widgets[0].instrument === 'SOLUSDT' && parsedPatch.workspaces[0].screens[0].widgets[0].settings.value === 'last-price' && parsedPatch.workspaces[0].screens[0].widgets[0].settings.keep === true && parsedPatch.workspaces[0].screens[0].widgets[0].dataType === 'trades', 'runtime widget patch overlay round-trips through canonical workspace storage while preserving unrelated fields and screens')
  const closed = { ...withLayout, workspaces: withLayout.workspaces.map((ws: any) => ({ ...ws, screens: ws.screens.map((screen: any) => ({ ...screen, layout: { containers: [], stackOrder: [] } })) })) }
  check(overlay.mergeWorkspaceOverlay(closed, overlayWithWidget).workspaces[0].screens[0].widgets.length === 0, 'overlay hides widgets whose Container is no longer in the Screen layout')
  check(overlay.mergeWorkspaceOverlay(closed, overlay.addOverlayWidget(overlay.emptyOverlay(), 'workspace-1', 0, patched)).workspaces[0].screens[0].widgets.length === 0, 'overlay replacement for a closed Container stays filtered out')
  const placed1 = overlay.addWidgetPlacement({ containers: [], stackOrder: [] }, container, widget)
  check(placed1.layout.containers[0].id === container.id && placed1.widget.containerId === container.id && placed1.layout.stackOrder[0] === container.id, 'placement preserves a preset Container identity when free')
  const placed2 = overlay.addWidgetPlacement(placed1.layout, container, widget)
  check(placed2.layout.containers.length === 2 && placed2.layout.containers[1].id === `${container.id}-2` && placed2.widget.containerId === `${container.id}-2` && placed2.layout.containers[1].y >= placed1.layout.containers[0].y + container.h, 'repeated Add avoids duplicate ids and overlapping placement')
  const settings = { appearance: { version: 1, theme: 'cream' } }
  const withSettings = overlay.setOverlaySettings(overlay.emptyOverlay(), 'workspace-1', settings)
  check(overlay.mergeWorkspaceOverlay(base, withSettings).workspaces[0].settings.appearance.theme === 'cream', 'overlay settings replace the active Workspace settings')
  const copied = overlay.copyOverlayWorkspace(overlay.addOverlayWidget(withSettings, 'workspace-1', 0, widget), 'workspace-1', 'workspace-2')
  check(copied.widgets['workspace-2'].length === 1 && copied.settings['workspace-2'].appearance !== undefined, 'duplicate carries runtime widget and settings additions')
  const removed = overlay.removeOverlayWorkspace(copied, 'workspace-1')
  check(!removed.widgets['workspace-1'] && !removed.settings['workspace-1'] && removed.widgets['workspace-2'].length === 1, 'delete removes only that Workspace overlay entries')

  // Container hosting and Canvas manual Tool selection after registering Liquidations Table metadata/Tool.
  const { Container, HOSTED_TOOLS } = await server.ssrLoadModule('/container/Container.tsx')
  const { CanvasScreen } = await server.ssrLoadModule('/canvas/Canvas.tsx')
  const RuntimeProbe = () => { const runtime = useWidgetRuntime(); runtime.update({ settings: { ignored: true } }); return createElement('span', { 'data-runtime-seed': runtime.widget?.toolId ?? 'none' }) }
  const seededHtml = render(Container, { id: container.id, title: container.title, widget: { ...widget }, onClose: () => {}, children: createElement(RuntimeProbe) })
  const unseededHtml = render(Container, { id: 'container-manual', title: 'KPI Card', onClose: () => {} })
  check(seededHtml.includes('data-runtime-seed="kpi-card"') && unseededHtml.includes('data-kpi-card-controls=""'), 'Container provides the persisted WidgetConfig seed to hosted components and stays safe without a seed or host callback')
  check(render(RuntimeProbe).includes('data-runtime-seed="none"'), 'widget runtime hook is safe without a provider (undefined seed and no-op update)')
  check(HOSTED_TOOLS.map((tool: any) => tool.identity.id).join(',') === 'trades-table,kpi-card,candlestick-chart,liquidations-table', 'Container hosts all four Tools and keeps Trades Table first as Canvas default')
  const hostedLiq = HOSTED_TOOLS[3]
  check(hostedLiq.identity.id === 'liquidations-table' && hostedLiq.identity.displayName === 'Liquidations Table' && hostedLiq.identity.version === '0.1.0' && hostedLiq.identity.author === '0xViz' && moduleRegistry.get('liquidations-table')?.displayName === hostedLiq.identity.displayName && typeof hostedLiq.header === 'function' && typeof hostedLiq.body === 'function', 'Liquidations Table Tool is hosted with identity matching static metadata, Header and Body')
  const liqHostedHtml = render(Container, { id: 'container-liq', title: 'Liquidations Table', onClose: () => {} })
  check(liqHostedHtml.includes('aria-label="Liquidations Table"') && liqHostedHtml.includes('data-liquidations-table-controls=""') && liqHostedHtml.includes('data-liquidations-table-tool=""') && liqHostedHtml.includes('data-liquidations-table-status="empty"') && ['Connector', 'Instrument', 'Data type', 'Value'].every((label) => liqHostedHtml.includes(`aria-label="${label}"`)), 'Container renders Liquidations Table Tool Header menus and Body when selected by display name')
  const { liquidationsTableConnectorOptions } = await server.ssrLoadModule('/tools/liquidations-table/liquidationsTableModel.ts')
  const liqConnectorOptions = liquidationsTableConnectorOptions(moduleRegistry), liqBinanceOption = liqConnectorOptions.find((option: any) => option.value === 'binance-usdm'), liqLighterOption = liqConnectorOptions.find((option: any) => option.value === 'lighter'), liqHyperliquidOption = liqConnectorOptions.find((option: any) => option.value === 'hyperliquid')
  const liqSeededHtml = render(Container, { id: 'container-liq-preset', title: BTC_LIQUIDATIONS_TABLE_PRESET.container.title, widget: { ...BTC_LIQUIDATIONS_TABLE_PRESET.widget, containerId: 'container-liq-preset' }, onClose: () => {} })
  const liqToolSource = String((await server.ssrLoadModule('/tools/liquidations-table/LiquidationsTableTool.tsx?raw')).default)
  check(liqHostedHtml.includes('role="combobox"') && liqHostedHtml.includes('aria-label="Connector" data-liquidations-table-menu="connector" title="Connector"') && liqHostedHtml.includes('data-slot="select-trigger"') && liqSeededHtml.includes('<span data-slot="select-value" style="pointer-events:none">Binance USD-M</span>') && !liqHostedHtml.includes('<option value="binance-usdm">') && !liqHostedHtml.includes('<option value="lighter"') && liqBinanceOption?.label === 'Binance USD-M' && liqConnectorOptions.filter((option: any) => !option.disabled).map((option: any) => option.value).join(',') === 'binance-usdm' && liqLighterOption?.disabled === true && liqLighterOption.reason === 'Liquidations Table only supports Binance USD-M in the first release; Lighter Liquidations is deferred.' && liqHyperliquidOption?.disabled === true && liqHyperliquidOption.reason === 'Tool "liquidations-table" supports no data type connector "hyperliquid" provides.' && liqToolSource.includes('title={option.reason}') && liqToolSource.includes('option.disabled ? `${option.label} — ${option.reason}` : option.label'), 'hosted Liquidations Table Connector menu uses the F0 Select combobox trigger (role, aria-label, data-liquidations-table-menu) with Binance USD-M selected and enables only Binance USD-M, keeping Lighter deferred and others disabled with registry reasons in the disabled option labels/title')
  const canvasHtml = render(CanvasScreen, { layout: { containers: [], stackOrder: [] }, onLayoutChange: () => {} })
  check(['Trades Table', 'KPI Card', 'Candlestick Chart', 'Liquidations Table'].every((name) => canvasHtml.includes(`<option value="${name}"`)) && canvasHtml.includes('<option value="Trades Table" selected="">'), 'Canvas Tool selector lists all four hosted Tools and keeps Trades Table default')
  const presetLiqHtml = render(Container, { id: BTC_LIQUIDATIONS_TABLE_PRESET.container.id, title: BTC_LIQUIDATIONS_TABLE_PRESET.container.title, onClose: () => {} })
  check(presetLiqHtml.includes('aria-label="BTC Liquidations Table"') && presetLiqHtml.includes('data-liquidations-table-controls=""') && presetLiqHtml.includes('data-liquidations-table-tool=""'), 'Container hosts the Liquidations Table Tool for the preset Container title')
  const presetPriceHtml = render(Container, { id: BTC_PRICE_CARD_PRESET.container.id, title: BTC_PRICE_CARD_PRESET.container.title, onClose: () => {} })
  check(presetPriceHtml.includes(`aria-label="${BTC_PRICE_CARD_PRESET.container.title}"`) && presetPriceHtml.includes('data-kpi-card-controls=""') && presetPriceHtml.includes('data-kpi-card-tool=""'), 'Container hosts the KPI Card Tool for the BTC Price Card preset Container title')
  const presetCandleHtml = render(Container, { id: BTC_CANDLESTICK_CHART_PRESET.container.id, title: BTC_CANDLESTICK_CHART_PRESET.container.title, onClose: () => {} })
  check(presetCandleHtml.includes('aria-label="BTC Candlestick Chart"') && presetCandleHtml.includes('data-chart-controls=""') && presetCandleHtml.includes('data-chart-tool=""'), 'Container hosts the Candlestick Chart Tool for the BTC Candlestick Chart preset Container title')
  const presetVwapHtml = render(Container, { id: BTC_VWAP_WORKSPACE_PRESET.containers[0].id, title: BTC_VWAP_WORKSPACE_PRESET.containers[0].title, onClose: () => {} })
  check(presetVwapHtml.includes(`aria-label="${BTC_VWAP_WORKSPACE_PRESET.containers[0].title}"`) && presetVwapHtml.includes('data-chart-controls=""') && presetVwapHtml.includes('data-chart-tool=""'), 'Container hosts the Candlestick Chart Tool for BTC VWAP preset chart Container titles')
  const canvasSource = String((await server.ssrLoadModule('/canvas/Canvas.tsx?raw')).default), containerSource = String((await server.ssrLoadModule('/container/Container.tsx?raw')).default)
  check(canvasSource.includes('HOSTED_TOOLS.map((tool) => <option key={tool.identity.id} value={tool.identity.displayName}>{tool.identity.displayName}</option>)') && canvasSource.includes('createContainer(toolTitle)') && containerSource.includes('LiquidationsTableTool') && containerSource.includes('HOSTED_TOOLS: readonly Tool[] = [TradesTableTool, KpiCardTool, CandlestickChartTool, LiquidationsTableTool]') && containerSource.includes('title.endsWith(` ${candidate.identity.displayName}`)'), 'Canvas manual Tool selection creates a Container titled with the hosted Liquidations Table display name and Container matches preset titles by Tool display-name suffix')

  // Liquidations Table and BTC VWAP Workspace preset additions are compatible and actionable in the shell overlay.
  const liqPreset = BTC_LIQUIDATIONS_TABLE_PRESET, liqContainer = liqPreset.container, liqLayout = { containers: [liqContainer], stackOrder: [liqContainer.id] }
  const liqBase = { ...base, workspaces: base.workspaces.map((ws: any) => ({ ...ws, screens: ws.screens.map((screen: any, index: number) => index === 0 ? { ...screen, layout: liqLayout } : screen) })) }
  const liqMerged = overlay.mergeWorkspaceOverlay(liqBase, overlay.addOverlayWidget(overlay.emptyOverlay(), 'workspace-1', 0, { ...liqPreset.widget })), mergedLiq = liqMerged.workspaces[0].screens[0].widgets[0]
  check(mergedLiq.toolId === 'liquidations-table' && mergedLiq.connectorId === 'binance-usdm' && mergedLiq.dataType === 'liquidations' && mergedLiq.instrument === 'BTCUSDT' && mergedLiq.containerId === liqContainer.id && mergedLiq.requiredModules.map((module: any) => `${module.id}@${module.version}`).join(',') === 'liquidations-table@^0.1.0,binance-usdm@^0.1.0', 'shell overlay composes the BTC Liquidations Table preset widget without execution')
  const liqMergedReport = validateWidgetRequirements(validationWidget(mergedLiq), moduleRegistry)
  check(liqMergedReport.compatible && liqMergedReport.issues.length === 0 && liqMergedReport.results.map((result: any) => result.status).join(',') === 'compatible,compatible' && liqMergedReport.results.every((result: any) => !result.reason.includes('not installed') && result.status !== 'missing-capability'), 'composed BTC Liquidations Table widget validates compatible through canonical #76 with no missing-module or missing-capability reasons')
  const liqParsed = core.parseWorkspaceConfig(core.serializeWorkspaceConfig(liqMerged))
  check(liqParsed && liqParsed.workspaces[0].screens[0].widgets[0].toolId === 'liquidations-table' && validateCompatibility({ modules: liqParsed.workspaces[0].screens[0].widgets[0].requiredModules }).compatible, 'composed Liquidations workspace round-trips and validates through canonical workspace storage')
  const liqAddition = presetAddition(BTC_LIQUIDATIONS_TABLE_PRESET), liqPlacement = liqAddition.kind === 'widget' ? overlay.addWidgetPlacement({ containers: [], stackOrder: [] }, liqAddition.container, liqAddition.widget) : null
  check(liqAddition.kind === 'widget' && liqPlacement !== null && liqPlacement.layout.containers[0].title === 'BTC Liquidations Table' && validateWidgetRequirements(validationWidget(liqPlacement.widget), moduleRegistry).compatible && validateWidgetRequirements(validationWidget(liqPlacement.widget), moduleRegistry).issues.length === 0, 'Add for the BTC Liquidations Table preset places its Container and validates compatible')
  const workspaceAddition = presetAddition(BTC_VWAP_WORKSPACE_PRESET), workspaceWidgets = workspaceAddition.kind === 'workspace' ? workspaceAddition.workspace.screens[0].widgets : [], workspaceReports = workspaceWidgets.map((widget: any) => validateWidgetRequirements(validationWidget(widget), moduleRegistry))
  check(workspaceAddition.kind === 'workspace' && workspaceWidgets.length === 5 && workspaceAddition.workspace.screens[0].layout.containers.length === 5 && workspaceReports.every((report: any) => report.compatible && report.issues.length === 0), 'Add for the BTC VWAP Workspace preset creates five compatible charts with no missing-module or missing-capability reasons')

  const appSource = String((await server.ssrLoadModule('/app/App.tsx?raw')).default), toolbarSource = String((await server.ssrLoadModule('/ui/Toolbar.tsx?raw')).default), shellSource = String((await server.ssrLoadModule('/ui/shell/Shell.tsx?raw')).default), overlaySource = String((await server.ssrLoadModule('/ui/shell/overlay.ts?raw')).default)
  check(appSource.includes('ShellProvider') && appSource.includes('ShellCanvas as Canvas') && appSource.includes('<Canvas />') && appSource.includes('<Toolbar />'), 'App mounts existing Canvas and Toolbar through the shell provider')
  check(appSource.includes("from '@/ui/catalog/CapabilitiesCatalog'") && appSource.includes('listCatalog(moduleRegistry)') && appSource.includes('aria-expanded={catalogOpen}') && appSource.includes('id="capabilities-catalog"'), 'existing catalog wiring remains in App')
  check(!appSource.includes('widget-library') && !toolbarSource.includes('widget-library'), 'App/Toolbar keep feature module paths internal to the shell')
  check(toolbarSource.includes('ShellContext') && toolbarSource.includes('data-shell-toggle={id}') && toolbarSource.includes('0xViz'), 'Toolbar exposes shell panel entries and preserves brand')
  check(shellSource.includes('useWorkspaceNavigation') && shellSource.includes('<Canvas key={revision} controller={controller} onWidgetUpdate={updateWidgetConfig} />') && shellSource.includes('WidgetLibrary') && shellSource.includes('AppearanceControls') && shellSource.includes('SharingPanel') && shellSource.includes('CompatibilityWarning'), 'shell mounts existing workspace navigation, appearance, library, sharing and warning components')
  check(shellSource.includes('const TOOL_CHOICES: readonly AppearanceChoice[] = HOSTED_TOOLS.map((tool) => ({ id: tool.identity.id, label: tool.identity.displayName }))') && shellSource.includes('onAddPreset={shell.addPreset}'), 'shell appearance Tool choices derive from hosted Tools and Widget Library Add uses shell preset addition')
  check(shellSource.includes('validateWidgetRequirements(validationWidget(widget), moduleRegistry)') && shellSource.includes('readWorkspaceAppearance') && shellSource.includes('applyWorkspaceAppearance'), 'shell reuses feature controllers/validator rather than duplicating feature logic')
  check(!shellSource.includes('validateCompatibility(') && !shellSource.includes('semver') && !shellSource.includes('encodeShare(') && !shellSource.includes('createWorkspace(') && !shellSource.includes('fetch(') && !shellSource.includes('WebSocket'), 'shell adds no duplicate validator, sharing, workspace model, network or data code')
  check(!overlaySource.includes('validateCompatibility') && !overlaySource.includes('fetch(') && !overlaySource.includes('localStorage'), 'overlay helper stays pure workspace composition only')
  check(overlaySource.includes('mergeWorkspaceOverlay') && overlaySource.includes('addWidgetPlacement') && overlaySource.includes('removeOverlayWorkspace'), 'overlay exposes composition, placement and cleanup helpers')
  const toolbarHtml = render(Toolbar, {})
  check(toolbarHtml.includes('0xViz') && !toolbarHtml.includes('data-shell-toolbar'), 'Toolbar remains SSR-safe and brand-only outside the shell provider')
} finally {
  await server.close()
}
console.log(`PASS: shell integration checks (${checks} assertions)`)
