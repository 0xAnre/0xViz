/** Deterministic Workspace core checks: `node workspace/core/core.test.ts` (Node 24 TypeScript type stripping). */
import { emptyLayout, LAYOUT_STORAGE_KEY, loadLayout, saveLayout, serializeLayout, type LayoutStorageLike, type StoredLayout } from '../layoutStorage.ts'
import {
  AUTOSAVE_DELAY_MS, SCREEN_COUNT, WORKSPACE_FORMAT_VERSION, WORKSPACE_STORAGE_KEY, createDebouncedAutosave,
  createDefaultWorkspaceConfig, createWorkspace, loadWorkspaceConfig, migrateLegacyLayout, parseWorkspaceConfig,
  planWorkspaceRestore, saveWorkspaceConfig, serializeWorkspaceConfig, type WidgetConfig, type Workspace, type WorkspaceConfig,
} from './index.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const equal = (actual: unknown, expected: unknown, message: string): void =>
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
function same(actual: unknown, expected: unknown): boolean {
  if (actual === expected) return true
  if (Array.isArray(actual) || Array.isArray(expected)) {
    return Array.isArray(actual) && Array.isArray(expected) && actual.length === expected.length &&
      actual.every((value, index) => same(value, expected[index]))
  }
  if (typeof actual !== 'object' || actual === null || typeof expected !== 'object' || expected === null) return false
  const a = actual as Record<string, unknown>, b = expected as Record<string, unknown>, keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && same(a[key], b[key]))
}
const sameAs = (actual: unknown, expected: unknown, message: string): void => check(same(actual, expected), message)
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial)); const writes: { key: string; value: string }[] = []
  const storage: LayoutStorageLike = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); writes.push({ key, value }) },
  }
  return { storage, data, writes }
}
function fakeTimers() {
  let nextId = 1; const callbacks = new Map<number, () => void>(); const delays: number[] = []
  const timers = {
    setTimeout(callback: () => void, delayMs: number) { delays.push(delayMs); const id = nextId++; callbacks.set(id, callback); return id },
    clearTimeout(handle: unknown) { callbacks.delete(handle as number) },
  }
  return { timers, delays, pending: () => callbacks.size,
    fire() { const queued = [...callbacks.values()]; callbacks.clear(); for (const callback of queued) callback() } }
}
const layout: StoredLayout = { containers: [{ id: 'container-1', title: 'Container 1', x: 4, y: 2, w: 12, h: 18 }], stackOrder: ['container-1'] }
const widget: WidgetConfig = {
  containerId: 'container-1', toolId: 'kpi-card', connectorId: 'binance-usdm', dataType: 'trades', instrument: 'BTCUSDT',
  settings: { decimals: 2 }, requiredModules: [{ id: 'kpi-card', version: '0.1.0' }],
}
const base = createWorkspace('workspace-2', 'Research', { decimals: 2 })
const research: Workspace = { ...base, screens: base.screens.map((screen, index) => index === 0 ? { ...screen, layout, widgets: [widget] } : screen) }
const defaultConfig = createDefaultWorkspaceConfig()
const config: WorkspaceConfig = { formatVersion: WORKSPACE_FORMAT_VERSION, activeWorkspaceId: 'workspace-2', workspaces: [defaultConfig.workspaces[0], research] }
// Model: nine Screens per Workspace and independent Workspace instances.
equal(defaultConfig.workspaces[0].screens.length, SCREEN_COUNT, 'each Workspace has nine Screens')
equal(new Set(defaultConfig.workspaces[0].screens.map((screen) => screen.id)).size, SCREEN_COUNT, 'Screen ids are unique')
check(createWorkspace('a').screens[0].layout !== createWorkspace('b').screens[0].layout, 'Workspaces own independent layouts')
// Versioned storage: round-trip, format version separate from module versions, safe validation.
const serialized = serializeWorkspaceConfig(config); const parsed = parseWorkspaceConfig(serialized)
sameAs(parsed, config, 'round-trip preserves Workspaces, nine Screens, layout, Widgets and settings')
equal(parsed?.formatVersion, WORKSPACE_FORMAT_VERSION, 'format version stays separate from module versions')
equal(parsed?.workspaces[1].screens[0].widgets[0].requiredModules[0].version, '0.1.0', 'module version is preserved')
const envelope = JSON.parse(serialized) as Record<string, unknown>
for (const raw of ['{bad', JSON.stringify({ ...envelope, formatVersion: 2 }), JSON.stringify({ ...envelope, extra: true })]) {
  equal(parseWorkspaceConfig(raw), null, 'malformed, unknown-format or unknown-field payload rejected')
}
const salvaged = parseWorkspaceConfig(JSON.stringify({ ...envelope, activeWorkspaceId: 'gone', workspaces: [{ id: 'bad' }, ...(envelope.workspaces as unknown[])] }))
equal(salvaged?.workspaces.length, 2, 'invalid Workspace dropped while valid ones are kept')
equal(salvaged?.activeWorkspaceId, 'workspace-1', 'invalid active id falls back to the first valid Workspace')
const orphaned = parseWorkspaceConfig(serializeWorkspaceConfig({ ...config, workspaces: [config.workspaces[0], { ...research,
  screens: research.screens.map((screen, index) => index === 0 ? { ...screen, widgets: [{ ...widget, containerId: 'missing' }] } : screen) }] }))
equal(orphaned?.workspaces[1].screens[0].widgets.length, 0, 'Widget referencing a missing Container is dropped')
const shortWorkspace = parseWorkspaceConfig(serializeWorkspaceConfig({ formatVersion: WORKSPACE_FORMAT_VERSION, activeWorkspaceId: 'workspace-2', workspaces: [{ ...research, screens: research.screens.slice(0, 8) }] }))
equal(shortWorkspace, null, 'Workspace without exactly nine Screens is rejected')
// #12 migration: safe load, legacy data preserved and legacy key untouched.
const legacyLayout: StoredLayout = { containers: [{ id: 'container-7', title: 'Legacy Container', x: 0, y: 0, w: 12, h: 18 }], stackOrder: ['container-7'] }
const legacy = memoryStorage({ [LAYOUT_STORAGE_KEY]: serializeLayout(legacyLayout) }); const migrated = loadWorkspaceConfig(legacy.storage)
sameAs(migrated, migrateLegacyLayout(legacyLayout), 'legacy #12 layout migrates deterministically')
sameAs(migrated.workspaces[0].screens[0].layout, legacyLayout, 'legacy placement/stack order land on Screen 1')
sameAs(migrated.workspaces[0].screens[1].layout, emptyLayout(), 'other migrated Screens start empty')
equal(migrated.workspaces[0].screens.length, SCREEN_COUNT, 'migrated Workspace keeps nine Screens')
equal(legacy.writes.length, 0, 'migration writes nothing'); check(legacy.data.has(LAYOUT_STORAGE_KEY), 'legacy key remains intact')
// Storage precedence, corruption, save behavior and unchanged #12 persistence.
const stored = memoryStorage({ [WORKSPACE_STORAGE_KEY]: serialized, [LAYOUT_STORAGE_KEY]: serializeLayout(legacyLayout) })
sameAs(loadWorkspaceConfig(stored.storage), config, 'valid workspace storage wins over legacy layout storage')
const corrupt = memoryStorage({ [WORKSPACE_STORAGE_KEY]: '{bad', [LAYOUT_STORAGE_KEY]: serializeLayout(legacyLayout) })
sameAs(loadWorkspaceConfig(corrupt.storage), defaultConfig, 'corrupt workspace storage falls back safely')
const invalidLegacy = memoryStorage({ [LAYOUT_STORAGE_KEY]: JSON.stringify({ version: 99, containers: [], stackOrder: [] }) })
sameAs(loadWorkspaceConfig(invalidLegacy.storage), defaultConfig, 'incompatible legacy layout is ignored safely')
const failing: LayoutStorageLike = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
sameAs(loadWorkspaceConfig(failing), defaultConfig, 'unreadable storage falls back safely'); saveWorkspaceConfig(config, failing)
const target = memoryStorage(); saveWorkspaceConfig(config, target.storage)
equal(target.writes[0]?.key, WORKSPACE_STORAGE_KEY, 'workspace save uses the workspace key')
sameAs(parseWorkspaceConfig(target.writes[0].value), config, 'saved payload parses back to the configuration')
check(!target.data.has(LAYOUT_STORAGE_KEY), 'workspace save leaves the #12 layout key untouched')
const legacyStore = memoryStorage(); saveLayout(legacyLayout, legacyStore.storage)
sameAs(loadLayout(legacyStore.storage), legacyLayout, '#12 layout load/save still round-trips')
equal(legacyStore.writes[0]?.key, LAYOUT_STORAGE_KEY, '#12 layout still writes its legacy key')
// Debounced autosave with injected timers and storage.
const clock = fakeTimers(); const autoStore = memoryStorage()
const autosave = createDebouncedAutosave({ storage: autoStore.storage, timers: clock.timers })
const second = { ...config, workspaces: [config.workspaces[0], { ...research, name: 'Second' }] }
const third = { ...config, workspaces: [config.workspaces[0], { ...research, name: 'Third' }] }
autosave.schedule(config); autosave.schedule(second); autosave.schedule(third)
equal(autoStore.writes.length, 0, 'debounced autosave does not write synchronously')
equal(clock.pending(), 1, 'rapid schedules keep one pending timer')
sameAs(clock.delays, [AUTOSAVE_DELAY_MS, AUTOSAVE_DELAY_MS, AUTOSAVE_DELAY_MS], 'each schedule uses the autosave delay')
check(autosave.isPending(), 'autosave reports pending edits'); clock.fire()
equal(autoStore.writes.length, 1, 'timer fires one coalesced write')
sameAs(parseWorkspaceConfig(autoStore.writes[0].value), third, 'autosave writes the latest configuration')
equal(autosave.isPending(), false, 'pending clears after the timer write')
const flushStore = memoryStorage(); const flushClock = fakeTimers()
const flushing = createDebouncedAutosave({ storage: flushStore.storage, timers: flushClock.timers, delayMs: 50 })
flushing.schedule(config); flushing.flush()
equal(flushStore.writes.length, 1, 'flush writes immediately'); equal(flushClock.pending(), 0, 'flush cancels the pending timer')
flushing.flush(); equal(flushStore.writes.length, 1, 'flush without pending does not rewrite')
flushing.schedule(second); flushing.cancel(); flushClock.fire()
equal(flushStore.writes.length, 1, 'cancel drops the pending write')
const failAutosave = createDebouncedAutosave({ storage: failing, timers: fakeTimers().timers })
failAutosave.schedule(config); failAutosave.flush()
equal(failAutosave.isPending(), false, 'failed autosave write is ignored')
// Restore plan: layouts and settings first (preserving incompatible Widgets), then compatible Widget subscription.
const layoutFor = (ids: string[]): StoredLayout => ({ containers: ids.map((id, index) => ({ id, title: id, x: index * 12, y: 0, w: 12, h: 18 })), stackOrder: ids })
const incompatible: WidgetConfig = { containerId: 'container-9', toolId: 'custom-cvd', settings: { preserve: true }, requiredModules: [{ id: 'custom-cvd', version: '1.0.0' }] }
const restoreBase = createWorkspace('workspace-restore', 'Restore')
const restoreSource: Workspace = { ...restoreBase, screens: restoreBase.screens.map((screen, index) => index === 0
  ? { ...screen, layout: layoutFor(['container-1', 'container-9']), widgets: [widget, incompatible] }
  : index === 1 ? { ...screen, layout: layoutFor(['container-2']), widgets: [{ ...widget, containerId: 'container-2' }] } : screen) }
const plan = planWorkspaceRestore(restoreSource, (candidate) => candidate.toolId !== 'custom-cvd')
const kinds = plan.steps.map((step) => step.kind)
equal(kinds.filter((kind) => kind === 'restore-layout').length, SCREEN_COUNT, 'all nine Screen layouts are restored')
check(kinds.lastIndexOf('restore-layout') < kinds.indexOf('restore-settings'), 'layouts restore before settings')
check(kinds.indexOf('restore-settings') < kinds.indexOf('resubscribe-widget'), 'settings restore before widget resubscription')
sameAs(plan.steps.flatMap((step) => step.kind === 'resubscribe-widget' ? [step.widget.containerId] : []), ['container-1', 'container-2'], 'only compatible Widgets are resubscribed')
const settingsStep = plan.steps.find((step) => step.kind === 'restore-settings')
check(settingsStep?.kind === 'restore-settings' && settingsStep.widgets.length === 3, 'settings restore preserves incompatible Widgets')
equal(restoreSource.screens[0].widgets.length, 2, 'incompatible Widget remains in the Workspace model')
check(planWorkspaceRestore(restoreSource, () => false).steps.every((step) => step.kind !== 'resubscribe-widget'), 'no Widget resubscribes when none is compatible')
console.log(`PASS: workspace core checks (${checks} assertions)`)
