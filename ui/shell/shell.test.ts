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
  const { BTC_PRICE_CARD_PRESET } = await server.ssrLoadModule('/workspace/presets/model.ts')
  const { validateCompatibility } = await server.ssrLoadModule('/workspace/validation/validator.ts')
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
  const closed = { ...withLayout, workspaces: withLayout.workspaces.map((ws: any) => ({ ...ws, screens: ws.screens.map((screen: any) => ({ ...screen, layout: { containers: [], stackOrder: [] } })) })) }
  check(overlay.mergeWorkspaceOverlay(closed, overlayWithWidget).workspaces[0].screens[0].widgets.length === 0, 'overlay hides widgets whose Container is no longer in the Screen layout')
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

  const appSource = String((await server.ssrLoadModule('/app/App.tsx?raw')).default), toolbarSource = String((await server.ssrLoadModule('/ui/Toolbar.tsx?raw')).default), shellSource = String((await server.ssrLoadModule('/ui/shell/Shell.tsx?raw')).default), overlaySource = String((await server.ssrLoadModule('/ui/shell/overlay.ts?raw')).default)
  check(appSource.includes('ShellProvider') && appSource.includes('ShellCanvas as Canvas') && appSource.includes('<Canvas />') && appSource.includes('<Toolbar />'), 'App mounts existing Canvas and Toolbar through the shell provider')
  check(appSource.includes("from '@/ui/catalog/CapabilitiesCatalog'") && appSource.includes('listCatalog(moduleRegistry)') && appSource.includes('aria-expanded={catalogOpen}') && appSource.includes('id="capabilities-catalog"'), 'existing catalog wiring remains in App')
  check(!appSource.includes('widget-library') && !toolbarSource.includes('widget-library'), 'App/Toolbar keep feature module paths internal to the shell')
  check(toolbarSource.includes('ShellContext') && toolbarSource.includes('data-shell-toggle={id}') && toolbarSource.includes('0xViz'), 'Toolbar exposes shell panel entries and preserves brand')
  check(shellSource.includes('useWorkspaceNavigation') && shellSource.includes('<Canvas key={revision} controller={controller} />') && shellSource.includes('WidgetLibrary') && shellSource.includes('AppearanceControls') && shellSource.includes('SharingPanel') && shellSource.includes('CompatibilityWarning'), 'shell mounts existing workspace navigation, appearance, library, sharing and warning components')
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
