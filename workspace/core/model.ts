import { emptyLayout, type StoredLayout } from '../layoutStorage.ts'

/** A Workspace owns exactly nine Screens, ordered by array index 0..8 (Screens 1..9). */
export const SCREEN_COUNT = 9
/** Workspace storage format version; independent of the module versions in Widget requirements. */
export const WORKSPACE_FORMAT_VERSION = 1
/** Browser storage key distinct from 0xDeck's `0xdeck-workspace` and #12's `0xviz-layout`. */
export const WORKSPACE_STORAGE_KEY = '0xviz-workspace'
export const DEFAULT_WORKSPACE_ID = 'workspace-1'

export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject
export interface JsonObject { readonly [key: string]: JsonValue }
/** Module ID plus compatible module version required by a Widget (never the format version). */
export interface ModuleRequirement { readonly id: string; readonly version: string }
/** Saved Widget configuration; `containerId` references its Container in the Screen layout. */
export interface WidgetConfig {
  readonly containerId: string; readonly toolId: string; readonly connectorId?: string
  readonly dataType?: string; readonly instrument?: string
  readonly settings: JsonObject; readonly requiredModules: readonly ModuleRequirement[]
}
export interface Screen { readonly id: string; readonly layout: StoredLayout; readonly widgets: readonly WidgetConfig[] }
export interface Workspace {
  readonly id: string; readonly name: string; readonly screens: readonly Screen[]; readonly settings: JsonObject
}
export interface WorkspaceConfig {
  readonly formatVersion: typeof WORKSPACE_FORMAT_VERSION
  readonly activeWorkspaceId: string; readonly workspaces: readonly Workspace[]
}
export const emptyScreen = (id: string): Screen => ({ id, layout: emptyLayout(), widgets: [] })

export function createWorkspace(id: string, name = id, settings: JsonObject = {}): Workspace {
  return {
    id, name: name.trim() || id, settings,
    screens: Array.from({ length: SCREEN_COUNT }, (_, index) => emptyScreen(`${id}-screen-${index + 1}`)),
  }
}
export const createDefaultWorkspaceConfig = (): WorkspaceConfig => ({
  formatVersion: WORKSPACE_FORMAT_VERSION, activeWorkspaceId: DEFAULT_WORKSPACE_ID,
  workspaces: [createWorkspace(DEFAULT_WORKSPACE_ID, 'Workspace 1')],
})

/** Compatibility decision supplied by the registry/validator (#76); never duplicated here. */
export type WidgetCompatibilityCheck = (widget: WidgetConfig) => boolean
export type RestoreStep =
  | { readonly kind: 'restore-layout'; readonly screenId: string; readonly layout: StoredLayout }
  | {
    readonly kind: 'restore-settings'; readonly workspaceId: string
    readonly settings: JsonObject; readonly widgets: readonly WidgetConfig[]
  }
  | { readonly kind: 'resubscribe-widget'; readonly widget: WidgetConfig }
export interface WorkspaceRestorePlan { readonly workspaceId: string; readonly steps: readonly RestoreStep[] }

/**
 * Restores every Screen layout and all settings (including incompatible Widgets' preserved
 * settings) before resubscribing compatible Widgets; compatibility stays injected (#76).
 */
export function planWorkspaceRestore(
  workspace: Workspace, isCompatible: WidgetCompatibilityCheck,
): WorkspaceRestorePlan {
  const widgets = workspace.screens.flatMap((screen) => screen.widgets)
  return {
    workspaceId: workspace.id,
    steps: [
      ...workspace.screens.map((screen): RestoreStep => ({ kind: 'restore-layout', screenId: screen.id, layout: screen.layout })),
      { kind: 'restore-settings', workspaceId: workspace.id, settings: workspace.settings, widgets },
      ...widgets.filter(isCompatible).map((widget): RestoreStep => ({ kind: 'resubscribe-widget', widget })),
    ],
  }
}
