import { browserStorage, emptyLayout, LAYOUT_STORAGE_KEY, parseLayout, serializeLayout, type LayoutStorageLike, type StoredLayout } from '../layoutStorage.ts'
import {
  createDefaultWorkspaceConfig, createWorkspace, DEFAULT_WORKSPACE_ID, SCREEN_COUNT, WORKSPACE_FORMAT_VERSION, WORKSPACE_STORAGE_KEY,
  type JsonObject, type JsonValue, type ModuleRequirement, type Screen, type WidgetConfig, type Workspace, type WorkspaceConfig,
} from './model.ts'

/** Default autosave debounce: rapid edits coalesce into one localStorage write. */
export const AUTOSAVE_DELAY_MS = 300
const ENVELOPE_KEYS = new Set(['formatVersion', 'activeWorkspaceId', 'workspaces'])
const WORKSPACE_KEYS = new Set(['id', 'name', 'screens', 'settings'])
const SCREEN_KEYS = new Set(['id', 'layout', 'widgets'])
const WIDGET_KEYS = new Set(['containerId', 'toolId', 'connectorId', 'dataType', 'instrument', 'settings', 'requiredModules'])
const MODULE_KEYS = new Set(['id', 'version'])

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const hasOnlyKeys = (record: Record<string, unknown>, allowed: Set<string>): boolean => Object.keys(record).every((key) => allowed.has(key))
const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
const isOptionalString = (value: unknown): value is string | undefined => value === undefined || isNonEmptyString(value)
function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(isJsonValue)
  return isRecord(value) && Object.keys(value).every((key) => key !== '__proto__' && isJsonValue(value[key]))
}
const isJsonObject = (value: unknown): value is JsonObject => isRecord(value) && isJsonValue(value)

// Reuse #12's validation/serialization so embedded Screen layouts keep its exact rules.
const parseLayoutValue = (value: unknown): StoredLayout | null => parseLayout(JSON.stringify(value) ?? '')
const serializeLayoutValue = (layout: StoredLayout): StoredLayout => JSON.parse(serializeLayout(layout)) as StoredLayout

function parseWidget(value: unknown, containerIds: Set<string>, seen: Set<string>): WidgetConfig | null {
  if (!isRecord(value) || !hasOnlyKeys(value, WIDGET_KEYS)) return null
  const { containerId, toolId, connectorId, dataType, instrument, settings, requiredModules } = value
  if (!isNonEmptyString(containerId) || !containerIds.has(containerId) || seen.has(containerId)) return null
  if (!isNonEmptyString(toolId) || !Array.isArray(requiredModules)) return null
  if (settings !== undefined && !isJsonObject(settings)) return null
  if (!isOptionalString(connectorId) || !isOptionalString(dataType) || !isOptionalString(instrument)) return null
  const modules: ModuleRequirement[] = []; const moduleIds = new Set<string>()
  for (const entry of requiredModules) {
    if (!isRecord(entry) || !hasOnlyKeys(entry, MODULE_KEYS)) return null
    if (!isNonEmptyString(entry.id) || !isNonEmptyString(entry.version) || moduleIds.has(entry.id)) return null
    moduleIds.add(entry.id)
    modules.push({ id: entry.id, version: entry.version })
  }
  return {
    containerId, toolId, settings: settings ?? {}, requiredModules: modules,
    ...(connectorId !== undefined ? { connectorId } : {}), ...(dataType !== undefined ? { dataType } : {}),
    ...(instrument !== undefined ? { instrument } : {}),
  }
}

function parseScreen(value: unknown, seen: Set<string>): Screen | null {
  if (!isRecord(value) || !hasOnlyKeys(value, SCREEN_KEYS)) return null
  const { id, layout, widgets } = value
  if (!isNonEmptyString(id) || seen.has(id)) return null
  const parsedLayout = parseLayoutValue(layout)
  if (!parsedLayout || !Array.isArray(widgets)) return null
  const containerIds = new Set(parsedLayout.containers.map((container) => container.id))
  const seenWidgets = new Set<string>(); const parsedWidgets: WidgetConfig[] = []
  for (const entry of widgets) {
    const widget = parseWidget(entry, containerIds, seenWidgets)
    if (!widget) continue
    seenWidgets.add(widget.containerId); parsedWidgets.push(widget)
  }
  seen.add(id)
  return { id, layout: parsedLayout, widgets: parsedWidgets }
}

function parseWorkspace(value: unknown, seen: Set<string>): Workspace | null {
  if (!isRecord(value) || !hasOnlyKeys(value, WORKSPACE_KEYS)) return null
  const { id, name, screens, settings } = value
  if (!isNonEmptyString(id) || seen.has(id) || !isNonEmptyString(name)) return null
  if (!isJsonObject(settings) || !Array.isArray(screens) || screens.length !== SCREEN_COUNT) return null
  const seenScreens = new Set<string>(); const parsedScreens: Screen[] = []
  for (const entry of screens) {
    const screen = parseScreen(entry, seenScreens)
    if (!screen) return null
    parsedScreens.push(screen)
  }
  seen.add(id)
  return { id, name, screens: parsedScreens, settings }
}

/** Parses the versioned envelope; malformed, corrupt or unknown-format payloads return null. */
export function parseWorkspaceConfig(raw: string | null): WorkspaceConfig | null {
  if (raw === null || raw === '') return null
  let data: unknown
  try { data = JSON.parse(raw) } catch { return null }
  if (!isRecord(data) || !hasOnlyKeys(data, ENVELOPE_KEYS)) return null
  if (data.formatVersion !== WORKSPACE_FORMAT_VERSION || !Array.isArray(data.workspaces)) return null
  const seen = new Set<string>(); const workspaces: Workspace[] = []
  for (const entry of data.workspaces) {
    const workspace = parseWorkspace(entry, seen)
    if (workspace) workspaces.push(workspace)
  }
  if (workspaces.length === 0) return null
  const requestedActive = data.activeWorkspaceId
  const activeWorkspaceId = isNonEmptyString(requestedActive) &&
    workspaces.some((workspace) => workspace.id === requestedActive) ? requestedActive : workspaces[0].id
  return { formatVersion: WORKSPACE_FORMAT_VERSION, activeWorkspaceId, workspaces }
}

export function serializeWorkspaceConfig(config: WorkspaceConfig): string {
  return JSON.stringify({
    formatVersion: WORKSPACE_FORMAT_VERSION, activeWorkspaceId: config.activeWorkspaceId,
    workspaces: config.workspaces.map((workspace) => ({
      id: workspace.id, name: workspace.name, settings: workspace.settings,
      screens: workspace.screens.map((screen) => ({
        id: screen.id, layout: serializeLayoutValue(screen.layout),
        widgets: screen.widgets.map((widget) => ({
          containerId: widget.containerId, toolId: widget.toolId,
          ...(widget.connectorId !== undefined ? { connectorId: widget.connectorId } : {}),
          ...(widget.dataType !== undefined ? { dataType: widget.dataType } : {}),
          ...(widget.instrument !== undefined ? { instrument: widget.instrument } : {}),
          settings: widget.settings,
          requiredModules: widget.requiredModules.map(({ id, version }) => ({ id, version })),
        })),
      })),
    })),
  })
}

/** Migrates a valid #12 StoredLayout into Screen 1 of a new format-v1 Workspace configuration. */
export function migrateLegacyLayout(layout: StoredLayout): WorkspaceConfig {
  const workspace = createWorkspace(DEFAULT_WORKSPACE_ID, 'Workspace 1'); const first = workspace.screens[0]
  return {
    formatVersion: WORKSPACE_FORMAT_VERSION, activeWorkspaceId: DEFAULT_WORKSPACE_ID,
    workspaces: [{
      ...workspace,
      screens: [{ ...first, layout: parseLayoutValue(serializeLayoutValue(layout)) ?? emptyLayout() }, ...workspace.screens.slice(1)],
    }],
  }
}

/** Loads workspaces; absent workspace key migrates valid #12 `0xviz-layout` data into Screen 1 without writing it. */
export function loadWorkspaceConfig(storage: LayoutStorageLike | null = browserStorage()): WorkspaceConfig {
  const fallback = createDefaultWorkspaceConfig()
  if (!storage) return fallback
  let raw: string | null = null; let legacyRaw: string | null = null
  try {
    raw = storage.getItem(WORKSPACE_STORAGE_KEY)
    if (raw === null || raw === '') legacyRaw = storage.getItem(LAYOUT_STORAGE_KEY)
  } catch { return fallback }
  if (raw !== null && raw !== '') return parseWorkspaceConfig(raw) ?? fallback
  const legacy = parseLayout(legacyRaw)
  return legacy ? migrateLegacyLayout(legacy) : fallback
}

export function saveWorkspaceConfig(config: WorkspaceConfig, storage: LayoutStorageLike | null = browserStorage()): void {
  if (!storage) return
  try { storage.setItem(WORKSPACE_STORAGE_KEY, serializeWorkspaceConfig(config)) } catch {
    // Failed write (quota/private mode): keep the in-memory configuration.
  }
}

export interface AutosaveTimers {
  setTimeout(callback: () => void, delayMs: number): unknown
  clearTimeout(handle: unknown): void
}
export interface DebouncedAutosaveOptions {
  storage?: LayoutStorageLike | null; delayMs?: number; timers?: AutosaveTimers
}
export interface DebouncedAutosave {
  schedule(config: WorkspaceConfig): void; flush(): void; cancel(): void; isPending(): boolean
}
const defaultTimers: AutosaveTimers = {
  setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
}
/** Debounces localStorage writes so rapid edits save the latest configuration once. */
export function createDebouncedAutosave(options: DebouncedAutosaveOptions = {}): DebouncedAutosave {
  const storage = options.storage === undefined ? browserStorage() : options.storage
  const delayMs = options.delayMs ?? AUTOSAVE_DELAY_MS
  const timers = options.timers ?? defaultTimers
  let handle: unknown = null
  let pending: WorkspaceConfig | null = null
  const cancelTimer = () => { if (handle !== null) { timers.clearTimeout(handle); handle = null } }
  const write = () => { handle = null; const config = pending; pending = null; if (config) saveWorkspaceConfig(config, storage) }
  return {
    schedule(config) { pending = config; cancelTimer(); handle = timers.setTimeout(write, delayMs) },
    flush() { cancelTimer(); write() },
    cancel() { cancelTimer(); pending = null },
    isPending: () => pending !== null,
  }
}
