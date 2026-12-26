/** Shipped app shell integrating #73 workspace navigation, #74 appearance, #75 Widget Library,
 * #76 compatibility warnings and #77 local sharing through their existing controllers/callbacks. */
import { XIcon } from 'lucide-react'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { moduleRegistry } from '@/app/modules'
import { Canvas } from '@/canvas/Canvas'
import { HOSTED_TOOLS } from '@/container/Container'
import { applyWidgetRuntimePatch, type WidgetRuntimeIdentity, type WidgetRuntimePatch } from '@/container/widgetRuntime'
import { AppearanceControls, appearanceController, useAppearanceState, type AppearanceChoice } from '@/ui/appearance'
import { CompatibilityWarning } from '@/ui/compatibility'
import { SharingPanel } from '@/ui/sharing'
import { WidgetLibrary, type WidgetLibrarySaveSource } from '@/ui/widget-library/WidgetLibrary'
import { resolveActiveWorkspace, useWorkspaceNavigation, type WorkspaceNavigationController } from '@/ui/workspace-navigation'
import { applyWorkspaceAppearance, readWorkspaceAppearance, serializeAppearanceSettings } from '@/workspace/appearance'
import { parseWorkspaceConfig, saveWorkspaceConfig, serializeWorkspaceConfig, WORKSPACE_STORAGE_KEY, type WidgetConfig, type Workspace, type WorkspaceConfig } from '@/workspace/core'
import { browserStorage, type LayoutStorageLike, type StoredContainer } from '@/workspace/layoutStorage'
import { validationWidget, type PresetAddition } from '@/workspace/presets/model'
import type { DecodedShare, ShareSource } from '@/workspace/sharing'
import { summarizeCompatibilityReport } from '@/workspace/validation/report'
import { validateWidgetRequirements } from '@/workspace/validation/preset'
import type { CompatibilityReport } from '@/workspace/validation/validator'
import { addOverlayWidget, addWidgetPlacement, copyOverlayWorkspace, emptyOverlay, mergeWorkspaceOverlay, removeOverlayWorkspace, setOverlaySettings, type WorkspaceOverlay } from './overlay.ts'

const BUTTON = 'inline-flex shrink-0 items-center justify-center gap-1 rounded-md bg-secondary px-2 py-1 text-xs font-medium text-secondary-foreground ring-1 ring-border hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40'
const PANELS = [['library', 'Widget Library'], ['appearance', 'Appearance'], ['sharing', 'Share'], ['compatibility', 'Compatibility']] as const
export type ShellPanel = (typeof PANELS)[number][0]
const PANEL_TITLES: Record<ShellPanel, string> = { library: 'Widget Library', appearance: 'Appearance', sharing: 'Share', compatibility: 'Compatibility' }
export const SHELL_PANELS = PANELS.map(([id, label]) => ({ id, label })) as readonly { readonly id: ShellPanel; readonly label: string }[]
const TOOL_CHOICES: readonly AppearanceChoice[] = HOSTED_TOOLS.map((tool) => ({ id: tool.identity.id, label: tool.identity.displayName }))
const widgetSignature = (widget: WidgetConfig): string => JSON.stringify([
  widget.containerId, widget.toolId, widget.connectorId ?? null, widget.dataType ?? null, widget.instrument ?? null,
  widget.settings, widget.requiredModules,
])
export interface ShellReport { readonly screenId: string; readonly containerId: string; readonly title: string; readonly report: CompatibilityReport }
export interface ShellState {
  readonly controller: WorkspaceNavigationController; readonly workspace: Workspace; readonly panel: ShellPanel | null; readonly revision: number
  readonly reports: readonly ShellReport[]; readonly incompatibleCount: number
  readonly saveSource?: WidgetLibrarySaveSource; readonly workspaceSource: ShareSource; readonly widgetSource?: ShareSource
  readonly toolChoices: readonly AppearanceChoice[]; readonly widgetChoices: readonly AppearanceChoice[]
  setPanel(panel: ShellPanel | null): void; addPreset(addition: PresetAddition): void; openShare(share: DecodedShare): void
  updateWidgetConfig(screenIndex: number, containerId: string, patch: WidgetRuntimePatch, identity?: WidgetRuntimeIdentity): void
}
export const ShellContext = createContext<ShellState | null>(null)
export const useShell = (): ShellState => {
  const value = useContext(ShellContext)
  if (!value) throw new Error('Shell context is missing')
  return value
}

/** Persists controller autosaves through canonical workspace serialization while merging shell additions. */
function createMergeStorage(overlayRef: { readonly current: WorkspaceOverlay }): LayoutStorageLike {
  const target = browserStorage()
  return {
    getItem: (key) => { try { return target?.getItem(key) ?? null } catch { return null } },
    setItem: (key, value) => {
      if (!target) return
      try {
        const parsed = key === WORKSPACE_STORAGE_KEY ? parseWorkspaceConfig(value) : null
        target.setItem(key, parsed ? serializeWorkspaceConfig(mergeWorkspaceOverlay(parsed, overlayRef.current)) : value)
      } catch { /* failed write keeps the in-memory configuration */ }
    },
  }
}

interface PendingState { importWorkspace?: Workspace; duplicate?: { readonly sourceId: string; readonly beforeIds: readonly string[] } }
export function ShellProvider({ children }: { children: ReactNode }) {
  const overlayRef = useRef<WorkspaceOverlay>(emptyOverlay()), [overlayRev, setOverlayRev] = useState(0)
  const [panel, setPanel] = useState<ShellPanel | null>(null), [revision, setRevision] = useState(0)
  const pendingRef = useRef<PendingState>({}), storageRef = useRef<LayoutStorageLike | null>(null)
  if (storageRef.current === null) storageRef.current = createMergeStorage(overlayRef)
  const base = useWorkspaceNavigation({ storage: storageRef.current })
  const appearance = useAppearanceState(appearanceController), [appearanceFor, setAppearanceFor] = useState<string | null>(null)
  const config = useMemo<WorkspaceConfig>(() => mergeWorkspaceOverlay(base.config, overlayRef.current), [base.config, overlayRev])
  const workspace = useMemo(() => resolveActiveWorkspace(config), [config])
  const updateWidgetConfig = (screenIndex: number, containerId: string, patch: WidgetRuntimePatch, identity?: WidgetRuntimeIdentity) => {
    const workspaceId = base.activeWorkspaceId, merged = mergeWorkspaceOverlay(base.config, overlayRef.current)
    const target = merged.workspaces.find((candidate) => candidate.id === workspaceId), screen = target?.screens[screenIndex]
    if (!target || !screen || !screen.layout.containers.some((container) => container.id === containerId)) return
    const current = screen.widgets.find((widget) => widget.containerId === containerId)
    const nextWidget = applyWidgetRuntimePatch(current, patch, identity)
    if (!nextWidget || (current && widgetSignature(current) === widgetSignature(nextWidget))) return
    const nextOverlay = addOverlayWidget(overlayRef.current, workspaceId, screenIndex, nextWidget)
    overlayRef.current = nextOverlay
    setOverlayRev((value) => value + 1)
    saveWorkspaceConfig(mergeWorkspaceOverlay(base.config, nextOverlay), storageRef.current)
  }

  useEffect(() => {
    if (appearanceFor === workspace.id) return
    appearanceController.setState(readWorkspaceAppearance(workspace))
    setAppearanceFor(workspace.id)
  }, [appearanceFor, workspace])
  useEffect(() => {
    if (appearanceFor !== workspace.id) return
    if (JSON.stringify(serializeAppearanceSettings(appearance)) === JSON.stringify(serializeAppearanceSettings(readWorkspaceAppearance(workspace)))) return
    const next = setOverlaySettings(overlayRef.current, workspace.id, applyWorkspaceAppearance(workspace, appearance).settings)
    overlayRef.current = next
    setOverlayRev((value) => value + 1)
    saveWorkspaceConfig(mergeWorkspaceOverlay(base.config, next), storageRef.current)
  }, [appearance, appearanceFor, workspace, base.config])
  useEffect(() => {
    const pending = pendingRef.current
    if (pending.importWorkspace) {
      const incoming = pending.importWorkspace, workspaceId = base.activeWorkspaceId
      pendingRef.current = { ...pending, importWorkspace: undefined }
      if (!base.config.workspaces.some((candidate) => candidate.id === workspaceId)) return
      let nextOverlay = setOverlaySettings(overlayRef.current, workspaceId, incoming.settings)
      incoming.screens.forEach((screen, index) => {
        base.updateScreenLayout(workspaceId, index, screen.layout)
        screen.widgets.forEach((widget) => { nextOverlay = addOverlayWidget(nextOverlay, workspaceId, index, widget) })
      })
      overlayRef.current = nextOverlay
      base.renameWorkspace(workspaceId, incoming.name)
      base.setActiveScreen(0)
      base.flush()
      setOverlayRev((value) => value + 1)
      setRevision((value) => value + 1)
      appearanceController.setState(readWorkspaceAppearance(incoming))
      setAppearanceFor(workspaceId)
    }
    const duplicate = pendingRef.current.duplicate
    if (duplicate) {
      pendingRef.current = { ...pendingRef.current, duplicate: undefined }
      const created = base.config.workspaces.find((candidate) => !duplicate.beforeIds.includes(candidate.id))
      if (!created) return
      overlayRef.current = copyOverlayWorkspace(overlayRef.current, duplicate.sourceId, created.id)
      base.flush()
      const settings = overlayRef.current.settings[created.id] ?? created.settings
      appearanceController.setState(readWorkspaceAppearance({ settings }))
      setAppearanceFor(created.id)
      setOverlayRev((value) => value + 1)
      setRevision((value) => value + 1)
    }
  })
  const controller: WorkspaceNavigationController = {
    ...base,
    config,
    activeWorkspaceId: config.activeWorkspaceId,
    activeWorkspace: workspace,
    createEmptyWorkspace: () => { pendingRef.current = { ...pendingRef.current, duplicate: undefined }; base.createEmptyWorkspace() },
    duplicateWorkspace: (workspaceId) => {
      pendingRef.current = { ...pendingRef.current, duplicate: { sourceId: workspaceId, beforeIds: base.config.workspaces.map((candidate) => candidate.id) } }
      base.duplicateWorkspace(workspaceId)
    },
    deleteWorkspace: (workspaceId) => {
      if (base.config.workspaces.length <= 1) return
      overlayRef.current = removeOverlayWorkspace(overlayRef.current, workspaceId)
      setOverlayRev((value) => value + 1)
      base.deleteWorkspace(workspaceId)
      base.flush()
    },
  }
  const addWidget = (container: StoredContainer, widget: WidgetConfig) => {
    const workspaceId = base.activeWorkspaceId, screenIndex = base.activeScreenIndex
    const source = base.config.workspaces.find((candidate) => candidate.id === workspaceId), screen = source?.screens[screenIndex]
    if (!source || !screen) return
    const placed = addWidgetPlacement(screen.layout, container, widget)
    overlayRef.current = addOverlayWidget(overlayRef.current, workspaceId, screenIndex, placed.widget)
    setOverlayRev((value) => value + 1)
    base.updateScreenLayout(workspaceId, screenIndex, placed.layout)
    base.flush()
    setRevision((value) => value + 1)
  }
  const importWorkspace = (incoming: Workspace) => { pendingRef.current = { importWorkspace: incoming }; base.createEmptyWorkspace() }
  const addPreset = (addition: PresetAddition) => {
    if (addition.kind === 'workspace') importWorkspace(addition.workspace)
    else addWidget(addition.container, addition.widget)
  }
  const openShare = (share: DecodedShare) => {
    if (share.kind === 'workspace' && share.workspace) importWorkspace(share.workspace)
    else if (share.kind === 'widget' && share.widget) addWidget(share.widget.container, share.widget.widget)
  }
  const reports = useMemo<readonly ShellReport[]>(() => workspace.screens.flatMap((screen) => screen.widgets.map((widget) => {
    const container = screen.layout.containers.find((entry) => entry.id === widget.containerId)
    return { screenId: screen.id, containerId: widget.containerId, title: container?.title ?? widget.containerId, report: validateWidgetRequirements(validationWidget(widget), moduleRegistry) }
  })), [workspace])
  const incompatibleCount = reports.filter((entry) => !entry.report.compatible).length
  const saveSource = useMemo<WidgetLibrarySaveSource | undefined>(() => {
    for (const screen of workspace.screens) for (const widget of screen.widgets) {
      const container = screen.layout.containers.find((entry) => entry.id === widget.containerId)
      if (container) return { name: container.title, description: `Saved from ${workspace.name}`, container, widget }
    }
    return undefined
  }, [workspace])
  const workspaceSource = useMemo<ShareSource>(() => ({ kind: 'workspace', workspace }), [workspace])
  const widgetSource = useMemo<ShareSource | undefined>(() => (saveSource ? { kind: 'widget', container: saveSource.container, widget: saveSource.widget } : undefined), [saveSource])
  const widgetChoices = useMemo<readonly AppearanceChoice[]>(() => {
    const seen = new Set<string>(), choices: AppearanceChoice[] = []
    for (const screen of workspace.screens) for (const container of screen.layout.containers) {
      if (!seen.has(container.id)) { seen.add(container.id); choices.push({ id: container.id, label: container.title }) }
    }
    return choices
  }, [workspace])
  const value: ShellState = {
    controller, workspace, panel, revision, reports, incompatibleCount, saveSource, workspaceSource, widgetSource, toolChoices: TOOL_CHOICES, widgetChoices,
    setPanel, addPreset, openShare, updateWidgetConfig,
  }
  return <ShellContext.Provider value={value}>{children}<ShellPanels /></ShellContext.Provider>
}

/** App-level Canvas mount: the existing #73/#9 Canvas receives the shared controller and remounts after structural additions. */
export function ShellCanvas() {
  const { controller, revision, updateWidgetConfig } = useShell()
  const hostRef = useRef<HTMLDivElement>(null), indexRef = useRef(controller.activeScreenIndex)
  indexRef.current = controller.activeScreenIndex
  useEffect(() => {
    if (revision === 0) return
    const frame = requestAnimationFrame(() => {
      const scroller = hostRef.current?.querySelector<HTMLElement>('[data-workspace-scroller]')
      if (!scroller) return
      const top = indexRef.current * scroller.clientHeight
      if (top > 0 && Math.abs(scroller.scrollTop - top) > 1) scroller.scrollTop = top
    })
    return () => cancelAnimationFrame(frame)
  }, [revision])
  return <div ref={hostRef} className="h-full min-h-0"><Canvas key={revision} controller={controller} onWidgetUpdate={updateWidgetConfig} /></div>
}

export function ShellPanels() {
  const shell = useShell()
  if (!shell.panel) return null
  const title = PANEL_TITLES[shell.panel]
  return (
    <aside id={`shell-panel-${shell.panel}`} data-shell-panel={shell.panel} aria-label={`${title} panel`} className="fixed inset-y-0 left-9 z-50 flex w-[min(26rem,calc(100vw-2.25rem))] flex-col overflow-hidden border-r border-border bg-card shadow-2xl">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="text-sm font-semibold text-card-foreground">{title}</h2>
        <button type="button" data-shell-close="" aria-label={`Close ${title} panel`} className={`${BUTTON} size-6 p-0`} onClick={() => shell.setPanel(null)}><XIcon className="size-3.5" aria-hidden="true" /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {shell.panel === 'library' && <WidgetLibrary key={shell.saveSource?.widget.containerId ?? 'blank'} saveSource={shell.saveSource} onAddPreset={shell.addPreset} />}
        {shell.panel === 'appearance' && <AppearanceControls tools={shell.toolChoices} widgets={shell.widgetChoices} controller={appearanceController} />}
        {shell.panel === 'sharing' && <SharingSection />}
        {shell.panel === 'compatibility' && <CompatibilitySection />}
      </div>
    </aside>
  )
}

function SharingSection() {
  const shell = useShell(), [kind, setKind] = useState<'workspace' | 'widget'>('workspace')
  const source = kind === 'widget' && shell.widgetSource ? shell.widgetSource : shell.workspaceSource
  return (
    <div data-shell-sharing="" className="flex flex-col gap-3">
      <div role="group" aria-label="Share source" className="flex flex-wrap items-center gap-1">
        <button type="button" data-shell-share-kind="workspace" aria-pressed={source.kind === 'workspace'} className={`${BUTTON} ${source.kind === 'workspace' ? 'bg-accent text-accent-foreground' : ''}`} onClick={() => setKind('workspace')}>Workspace</button>
        <button type="button" data-shell-share-kind="widget" aria-pressed={source.kind === 'widget'} disabled={!shell.widgetSource} className={`${BUTTON} ${source.kind === 'widget' ? 'bg-accent text-accent-foreground' : ''}`} onClick={() => setKind('widget')}>Widget</button>
        {!shell.widgetSource && <p data-shell-widget-share-reason="" className="text-xs text-muted-foreground">Add a widget to share a single widget.</p>}
      </div>
      <SharingPanel source={source} onOpen={shell.openShare} registry={moduleRegistry} />
    </div>
  )
}

function CompatibilitySection() {
  const shell = useShell()
  return (
    <section aria-label="Widget compatibility" data-shell-compatibility="" className="flex flex-col gap-2 text-xs">
      <p data-shell-compatibility-status="" className="text-muted-foreground">{shell.reports.length === 0 ? 'No workspace widgets to validate.' : shell.incompatibleCount === 0 ? `All ${shell.reports.length} workspace widgets are compatible.` : `${shell.incompatibleCount} of ${shell.reports.length} workspace widgets need attention.`}</p>
      {shell.reports.map((entry) => (
        <article key={`${entry.screenId}-${entry.containerId}`} data-shell-compatibility-widget={entry.containerId} className="rounded-md bg-background p-2 text-xs ring-1 ring-foreground/10">
          <h3 className="mb-1 font-semibold">{entry.title}</h3>
          {entry.report.compatible ? <p data-shell-compatible="true" className="text-muted-foreground">{summarizeCompatibilityReport(entry.report)}</p> : <CompatibilityWarning report={entry.report} />}
        </article>
      ))}
    </section>
  )
}
