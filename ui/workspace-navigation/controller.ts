import { createWorkspace, SCREEN_COUNT, type Workspace, type WorkspaceConfig } from '../../workspace/core/index.ts'
import { serializeLayout, type StoredLayout } from '../../workspace/layoutStorage.ts'

/** Pure Workspace and Screen navigation state operations shared by Canvas and #78 integration. */
export const SCREEN_NAVIGATION_TIMEOUT_MS = 500
const WORKSPACE_ID_PREFIX = 'workspace-'

export const isValidScreenIndex = (index: number): boolean =>
  Number.isInteger(index) && index >= 0 && index < SCREEN_COUNT

function nextWorkspaceId(config: WorkspaceConfig): string {
  const ids = new Set(config.workspaces.map((workspace) => workspace.id))
  let sequence = 1
  while (ids.has(`${WORKSPACE_ID_PREFIX}${sequence}`)) sequence += 1
  return `${WORKSPACE_ID_PREFIX}${sequence}`
}
function uniqueWorkspaceName(config: WorkspaceConfig, base: string): string {
  const names = new Set(config.workspaces.map((workspace) => workspace.name))
  let name = base, sequence = 2
  while (names.has(name)) name = `${base} ${sequence++}`
  return name
}
/** Appends and activates a new empty Workspace with nine empty Screens. */
export function createEmptyWorkspace(config: WorkspaceConfig): WorkspaceConfig {
  const id = nextWorkspaceId(config)
  const name = uniqueWorkspaceName(config, `Workspace ${id.slice(WORKSPACE_ID_PREFIX.length)}`)
  return { ...config, activeWorkspaceId: id, workspaces: [...config.workspaces, createWorkspace(id, name)] }
}
export function selectWorkspace(config: WorkspaceConfig, workspaceId: string): WorkspaceConfig {
  const exists = config.workspaces.some((workspace) => workspace.id === workspaceId)
  return exists && workspaceId !== config.activeWorkspaceId ? { ...config, activeWorkspaceId: workspaceId } : config
}
export function renameWorkspace(config: WorkspaceConfig, workspaceId: string, name: string): WorkspaceConfig {
  const trimmed = name.trim(), workspace = config.workspaces.find((entry) => entry.id === workspaceId)
  if (!trimmed || !workspace || workspace.name === trimmed) return config
  return { ...config, workspaces: config.workspaces.map((entry) => entry.id === workspaceId ? { ...entry, name: trimmed } : entry) }
}
/** Appends and activates an independent copy of a Workspace, including every Screen layout and Widget. */
export function duplicateWorkspace(config: WorkspaceConfig, workspaceId: string): WorkspaceConfig {
  const source = config.workspaces.find((workspace) => workspace.id === workspaceId)
  if (!source) return config
  const id = nextWorkspaceId(config), name = uniqueWorkspaceName(config, `${source.name} copy`)
  const copy = JSON.parse(JSON.stringify(source)) as Workspace
  const duplicate: Workspace = { ...copy, id, name, screens: copy.screens.map((screen, index) => ({ ...screen, id: `${id}-screen-${index + 1}` })) }
  return { ...config, activeWorkspaceId: id, workspaces: [...config.workspaces, duplicate] }
}
/** Deletes a Workspace unless it is the last one; deleting the active Workspace activates its previous neighbor. */
export function deleteWorkspace(config: WorkspaceConfig, workspaceId: string): WorkspaceConfig {
  const index = config.workspaces.findIndex((workspace) => workspace.id === workspaceId)
  if (index === -1 || config.workspaces.length <= 1) return config
  const workspaces = config.workspaces.filter((workspace) => workspace.id !== workspaceId)
  if (config.activeWorkspaceId !== workspaceId) return { ...config, workspaces }
  return { ...config, activeWorkspaceId: (workspaces[Math.max(0, index - 1)] ?? workspaces[0]).id, workspaces }
}
export function resolveActiveWorkspace(config: WorkspaceConfig): Workspace {
  return config.workspaces.find((workspace) => workspace.id === config.activeWorkspaceId) ?? config.workspaces[0]
}
/** Replaces one Screen layout (position/stack order) while preserving all other Screens and Workspaces. */
export function updateScreenLayout(config: WorkspaceConfig, workspaceId: string, screenIndex: number, layout: StoredLayout): WorkspaceConfig {
  if (!isValidScreenIndex(screenIndex)) return config
  const workspace = config.workspaces.find((entry) => entry.id === workspaceId), screen = workspace?.screens[screenIndex]
  if (!workspace || !screen || serializeLayout(screen.layout) === serializeLayout(layout)) return config
  const screens = workspace.screens.map((entry, index) => index === screenIndex ? { ...entry, layout } : entry)
  return { ...config, workspaces: config.workspaces.map((entry) => entry.id === workspaceId ? { ...entry, screens } : entry) }
}
export const nearestScreenIndex = (clientHeight: number, scrollTop: number): number =>
  clientHeight <= 0 ? 0 : Math.min(SCREEN_COUNT - 1, Math.max(0, Math.round(scrollTop / clientHeight)))
export const resolveLockedScreenScrollTop = (clientHeight: number, scrollHeight: number, screenIndex: number): number =>
  clientHeight <= 0 || !isValidScreenIndex(screenIndex) ? 0 : Math.min(screenIndex * clientHeight, Math.max(0, scrollHeight - clientHeight))

type ScreenNavigationKeyEvent = { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; target: EventTarget | null }
type ScreenSequenceTimers = { setTimeout(callback: () => void, delayMs: number): unknown; clearTimeout(handle: unknown): void }
const defaultSequenceTimers: ScreenSequenceTimers = {
  setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
}
export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false
  const element = target as unknown as { tagName?: unknown; isContentEditable?: unknown; closest?: unknown }
  const tag = typeof element.tagName === 'string' ? element.tagName.toUpperCase() : ''
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable === true) return true
  return typeof element.closest === 'function' && (element.closest as (selector: string) => unknown)('[contenteditable]') !== null
}
const isModifierOnly = (key: string): boolean => key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta'

/** Two-key `m` then `1`–`9` screen sequence; ignored in editable fields and cleared after the timeout. */
export function createScreenNavigationSequenceHandler(options: { timeoutMs?: number; timers?: { setTimeout(callback: () => void, delayMs: number): unknown; clearTimeout(handle: unknown): void } } = {}) {
  const timers = options.timers ?? defaultSequenceTimers, timeoutMs = options.timeoutMs ?? SCREEN_NAVIGATION_TIMEOUT_MS
  let armed = false, handle: unknown = null
  const clear = () => { armed = false; if (handle !== null) { timers.clearTimeout(handle); handle = null } }
  return {
    handleKeyDown(event: ScreenNavigationKeyEvent) {
      if (isEditableKeyboardTarget(event.target)) { clear(); return null }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && event.key === 'm') {
        armed = true
        if (handle !== null) timers.clearTimeout(handle)
        handle = timers.setTimeout(clear, timeoutMs)
        return null
      }
      if (!armed) return null
      if (isModifierOnly(event.key)) return null
      const digit = !event.metaKey && !event.ctrlKey && !event.altKey ? /^[1-9]$/.exec(event.key) : null
      clear()
      return digit ? Number(digit[0]) - 1 : null
    },
    dispose: clear,
  }
}
