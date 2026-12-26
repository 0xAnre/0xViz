/** Shell-side composition of #72/#73 workspace state with #75/#77 additions the #73 navigation
 * controller does not mutate (widget configs, imported settings). No feature logic is reimplemented:
 * canonical workspace core serialization/persistence stays in workspace/core and navigation stays in #73. */
import type { JsonObject, WidgetConfig, WorkspaceConfig } from '@/workspace/core'
import type { StoredContainer, StoredLayout } from '@/workspace/layoutStorage'
export interface OverlayWidget { readonly screenIndex: number; readonly widget: WidgetConfig }
export interface WorkspaceOverlay {
  readonly widgets: Readonly<Record<string, readonly OverlayWidget[]>>
  readonly settings: Readonly<Record<string, JsonObject>>
}
export const emptyOverlay = (): WorkspaceOverlay => ({ widgets: {}, settings: {} })
/** Merges shell additions into the controller configuration; overlay widgets replace base widgets
 * with the same containerId/screenIndex and widgets without a live Container are omitted. */
export function mergeWorkspaceOverlay(base: WorkspaceConfig, overlay: WorkspaceOverlay): WorkspaceConfig {
  return {
    ...base,
    workspaces: base.workspaces.map((workspace) => {
      const additions = overlay.widgets[workspace.id] ?? []
      const screens = workspace.screens.map((screen, index) => {
        const containerIds = new Set(screen.layout.containers.map((container) => container.id))
        const existing = screen.widgets.filter((widget) => containerIds.has(widget.containerId))
        const known = new Set(existing.map((widget) => widget.containerId))
        // Later overlay entries for the same live Container win, replacing an existing base widget in place.
        const replacementById = new Map<string, WidgetConfig>()
        for (const entry of additions) {
          if (entry.screenIndex === index && containerIds.has(entry.widget.containerId)) replacementById.set(entry.widget.containerId, entry.widget)
        }
        const widgets = existing.map((widget) => replacementById.get(widget.containerId) ?? widget)
        for (const [containerId, widget] of replacementById) if (!known.has(containerId)) widgets.push(widget)
        const changed = widgets.length !== screen.widgets.length || widgets.some((widget, widgetIndex) => widget !== screen.widgets[widgetIndex])
        return changed ? { ...screen, widgets } : screen
      })
      const settings = overlay.settings[workspace.id]
      if (settings === undefined && screens.every((screen, index) => screen === workspace.screens[index])) return workspace
      return { ...workspace, screens, ...(settings === undefined ? {} : { settings }) }
    }),
  }
}
export function addOverlayWidget(overlay: WorkspaceOverlay, workspaceId: string, screenIndex: number, widget: WidgetConfig): WorkspaceOverlay {
  const current = overlay.widgets[workspaceId] ?? []
  const next = [...current.filter((entry) => !(entry.screenIndex === screenIndex && entry.widget.containerId === widget.containerId)), { screenIndex, widget }]
  return { ...overlay, widgets: { ...overlay.widgets, [workspaceId]: next } }
}
export function setOverlaySettings(overlay: WorkspaceOverlay, workspaceId: string, settings: JsonObject): WorkspaceOverlay {
  return { ...overlay, settings: { ...overlay.settings, [workspaceId]: settings } }
}
export function copyOverlayWorkspace(overlay: WorkspaceOverlay, fromId: string, toId: string): WorkspaceOverlay {
  const sourceWidgets = overlay.widgets[fromId], sourceSettings = overlay.settings[fromId]
  return {
    widgets: sourceWidgets ? { ...overlay.widgets, [toId]: [...sourceWidgets] } : overlay.widgets,
    settings: sourceSettings ? { ...overlay.settings, [toId]: sourceSettings } : overlay.settings,
  }
}
export function removeOverlayWorkspace(overlay: WorkspaceOverlay, workspaceId: string): WorkspaceOverlay {
  const widgets = Object.fromEntries(Object.entries(overlay.widgets).filter(([id]) => id !== workspaceId))
  const settings = Object.fromEntries(Object.entries(overlay.settings).filter(([id]) => id !== workspaceId))
  return { widgets, settings }
}
/** Appends a preset Container to a Screen layout without collisions and points the Widget at the placed Container. */
export function addWidgetPlacement(layout: StoredLayout, container: StoredContainer, widget: WidgetConfig): { readonly layout: StoredLayout; readonly widget: WidgetConfig } {
  const taken = new Set(layout.containers.map((entry) => entry.id))
  let id = container.id, suffix = 2
  while (taken.has(id)) id = `${container.id}-${suffix++}`
  const bottom = layout.containers.reduce((max, entry) => Math.max(max, entry.y + entry.h), 0)
  const placed: StoredContainer = { ...container, id, ...(layout.containers.length > 0 ? { y: bottom } : {}) }
  return { layout: { containers: [...layout.containers, placed], stackOrder: [...layout.stackOrder, id] }, widget: { ...widget, containerId: id } }
}
