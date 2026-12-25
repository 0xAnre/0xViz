import { CheckIcon, CopyIcon, LayoutDashboardIcon, LayoutGridIcon, LockIcon, LockOpenIcon, PanelsTopLeftIcon, PencilIcon, PlusIcon, SquareDashedIcon, Trash2Icon, XIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  createDebouncedAutosave, loadWorkspaceConfig, SCREEN_COUNT,
  type AutosaveTimers, type Screen, type Workspace, type WorkspaceConfig,
} from '../../workspace/core/index.ts'
import type { LayoutStorageLike, StoredLayout } from '../../workspace/layoutStorage.ts'
import {
  createEmptyWorkspace, createScreenNavigationSequenceHandler, deleteWorkspace, duplicateWorkspace, isValidScreenIndex,
  nearestScreenIndex, renameWorkspace as renameInConfig, resolveActiveWorkspace, resolveLockedScreenScrollTop,
  selectWorkspace as selectInConfig, updateScreenLayout as updateLayoutInConfig,
} from './controller.ts'

const BUTTON = 'inline-flex shrink-0 items-center justify-center gap-1 rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-40'
const ACTIVE_BUTTON = 'bg-secondary text-secondary-foreground ring-1 ring-border'
const WORKSPACE_ICONS = [LayoutGridIcon, PanelsTopLeftIcon, LayoutDashboardIcon, SquareDashedIcon] as const

export interface WorkspaceNavigationOptions { storage?: LayoutStorageLike | null; timers?: AutosaveTimers; delayMs?: number }

/** Integration API for #78: Workspace actions, active Screen/Lock state and Screen layout persistence. */
export interface WorkspaceNavigationController {
  config: WorkspaceConfig; activeWorkspaceId: string; activeWorkspace: Workspace; activeScreenIndex: number; screenLocked: boolean
  selectWorkspace(workspaceId: string): void; createEmptyWorkspace(): void; renameWorkspace(workspaceId: string, name: string): void
  duplicateWorkspace(workspaceId: string): void; deleteWorkspace(workspaceId: string): void; updateScreenLayout(workspaceId: string, screenIndex: number, layout: StoredLayout): void
  setActiveScreen(screenIndex: number): boolean; setScreenLock(locked: boolean): void; toggleScreenLock(): void; flush(): void
}

/** Loads Workspace configuration once, autosaves mutations, and exposes Workspace/Screen navigation state. */
export function useWorkspaceNavigation(options: WorkspaceNavigationOptions = {}): WorkspaceNavigationController {
  const [initial] = useState(() => loadWorkspaceConfig(options.storage))
  const [config, setConfig] = useState(initial), configRef = useRef(initial)
  const [activeScreenIndex, setActiveScreenIndex] = useState(0), [screenLocked, setScreenLocked] = useState(false)
  const [autosave] = useState(() => createDebouncedAutosave({
    ...(options.storage !== undefined ? { storage: options.storage } : {}),
    ...(options.timers ? { timers: options.timers } : {}),
    ...(options.delayMs !== undefined ? { delayMs: options.delayMs } : {}),
  }))
  const commit = useCallback((next: WorkspaceConfig) => {
    if (next === configRef.current) return
    configRef.current = next; setConfig(next); autosave.schedule(next)
  }, [autosave])
  const apply = useCallback((mutate: (current: WorkspaceConfig) => WorkspaceConfig) => commit(mutate(configRef.current)), [commit])
  const selectWorkspace = useCallback((id: string) => apply((current) => selectInConfig(current, id)), [apply])
  const createWorkspace = useCallback(() => apply(createEmptyWorkspace), [apply])
  const renameWorkspace = useCallback((id: string, name: string) => apply((current) => renameInConfig(current, id, name)), [apply])
  const duplicate = useCallback((id: string) => apply((current) => duplicateWorkspace(current, id)), [apply])
  const removeWorkspace = useCallback((id: string) => apply((current) => deleteWorkspace(current, id)), [apply])
  const updateLayout = useCallback((id: string, screenIndex: number, layout: StoredLayout) => apply((current) => updateLayoutInConfig(current, id, screenIndex, layout)), [apply])
  const setActiveScreen = useCallback((screenIndex: number) => {
    if (!isValidScreenIndex(screenIndex)) return false
    setActiveScreenIndex(screenIndex); return true
  }, [])
  const setScreenLock = useCallback((locked: boolean) => setScreenLocked(locked), [])
  const toggleScreenLock = useCallback(() => setScreenLocked((locked) => !locked), [])
  const flush = useCallback(() => autosave.flush(), [autosave])
  useEffect(() => {
    const flushOnLeave = () => autosave.flush()
    window.addEventListener('pagehide', flushOnLeave)
    return () => { window.removeEventListener('pagehide', flushOnLeave); autosave.flush() }
  }, [autosave])
  return {
    config, activeWorkspaceId: config.activeWorkspaceId, activeWorkspace: resolveActiveWorkspace(config), activeScreenIndex, screenLocked,
    selectWorkspace, createEmptyWorkspace: createWorkspace, renameWorkspace, duplicateWorkspace: duplicate, deleteWorkspace: removeWorkspace,
    updateScreenLayout: updateLayout, setActiveScreen, setScreenLock, toggleScreenLock, flush,
  }
}

/** Left-side workspace icons plus `+` for a new empty Workspace. */
export function WorkspaceRail({ workspaces, activeWorkspaceId, onSelect, onCreate }: { workspaces: readonly Workspace[]; activeWorkspaceId: string; onSelect: (workspaceId: string) => void; onCreate: () => void }) {
  return (
    <nav aria-label="Workspaces" data-workspace-rail="" className="flex w-9 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-border bg-sidebar p-0.5 text-sidebar-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div role="group" aria-label="Workspace icons" className="flex flex-col items-center gap-1">
        {workspaces.map((workspace, index) => {
          const Icon = WORKSPACE_ICONS[index % WORKSPACE_ICONS.length], label = `Workspace ${index + 1}: ${workspace.name}`, active = workspace.id === activeWorkspaceId
          return <button key={workspace.id} type="button" className={`${BUTTON} size-8 ${active ? ACTIVE_BUTTON : ''}`} aria-label={label} title={label} aria-pressed={active} onClick={() => onSelect(workspace.id)}><Icon className="size-4" aria-hidden="true" /></button>
        })}
      </div>
      <button type="button" data-workspace-create="" className={`${BUTTON} size-8`} aria-label="New empty workspace" title="New empty workspace" onClick={onCreate}><PlusIcon className="size-4" aria-hidden="true" /></button>
    </nav>
  )
}

/** Active Workspace name with accessible Rename, Duplicate and Delete actions. */
export function WorkspaceActions({ workspace, canDelete, onRename, onDuplicate, onDelete }: { workspace: Workspace; canDelete: boolean; onRename: (name: string) => void; onDuplicate: () => void; onDelete: () => void }) {
  const [renaming, setRenaming] = useState(false), [draft, setDraft] = useState(workspace.name)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { if (renaming) inputRef.current?.focus() }, [renaming])
  const submitRename = (event: FormEvent) => { event.preventDefault(); onRename(draft); setRenaming(false) }
  return (
    <div role="group" aria-label="Workspace actions" data-workspace-actions="" className="flex flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2 text-xs text-card-foreground">
      <h2 data-active-workspace-name="" className="mr-auto min-w-0 truncate text-xs font-semibold">{workspace.name}</h2>
      {renaming ? (
        <form onSubmit={submitRename} className="flex items-center gap-1">
          <input ref={inputRef} aria-label="Workspace name" value={draft} onChange={(event) => setDraft(event.target.value)} className="h-6 w-36 rounded-md border border-input bg-background px-2 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" />
          <button type="submit" className={`${BUTTON} size-6`} aria-label="Save workspace name" title="Save workspace name"><CheckIcon className="size-3" aria-hidden="true" /></button>
          <button type="button" className={`${BUTTON} size-6`} aria-label="Cancel workspace rename" title="Cancel workspace rename" onClick={() => { setRenaming(false); setDraft(workspace.name) }}><XIcon className="size-3" aria-hidden="true" /></button>
        </form>
      ) : (
        <>
          <button type="button" className={`${BUTTON} h-6 px-2`} onClick={() => { setDraft(workspace.name); setRenaming(true) }}><PencilIcon className="size-3" aria-hidden="true" />Rename</button>
          <button type="button" className={`${BUTTON} h-6 px-2`} onClick={onDuplicate}><CopyIcon className="size-3" aria-hidden="true" />Duplicate</button>
          <button type="button" className={`${BUTTON} h-6 px-2 text-destructive`} disabled={!canDelete} title={canDelete ? 'Delete workspace' : 'At least one Workspace is required'} onClick={onDelete}><Trash2Icon className="size-3" aria-hidden="true" />Delete</button>
        </>
      )}
    </div>
  )
}

/** Right-side Screen 1–9 buttons and Screen Lock toggle. */
export function ScreenRail({ activeScreenIndex, screenLocked, onSelect, onToggleLock }: { activeScreenIndex: number; screenLocked: boolean; onSelect: (screenIndex: number) => void; onToggleLock: () => void }) {
  return (
    <nav aria-label="Screen navigation" data-screen-rail="" className="flex w-9 shrink-0 flex-col items-center gap-1 overflow-y-auto border-l border-border bg-sidebar p-0.5 text-sidebar-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <button type="button" data-screen-lock="" aria-pressed={screenLocked} aria-label={screenLocked ? 'Screen Lock on' : 'Screen Lock off'} title={screenLocked ? 'Screen Lock on — unlock workspace scrolling' : 'Screen Lock off — lock workspace scrolling to the active screen'} className={`${BUTTON} size-8 ${screenLocked ? ACTIVE_BUTTON : ''}`} onClick={onToggleLock}>
        {screenLocked ? <LockIcon className="size-4" aria-hidden="true" /> : <LockOpenIcon className="size-4" aria-hidden="true" />}
      </button>
      <div role="group" aria-label="Screens" className="flex flex-col items-center gap-1">
        {Array.from({ length: SCREEN_COUNT }, (_, index) => {
          const active = index === activeScreenIndex
          return <button key={index} type="button" data-screen-button={index + 1} className={`${BUTTON} size-8 text-xs font-medium ${active ? ACTIVE_BUTTON : ''}`} aria-label={`Go to Screen ${index + 1}`} aria-pressed={active} aria-current={active ? 'page' : undefined} title={`Go to Screen ${index + 1}`} onClick={() => onSelect(index)}>{index + 1}</button>
        })}
      </div>
    </nav>
  )
}

export interface WorkspaceNavigationShellProps {
  controller: WorkspaceNavigationController
  renderScreen: (screen: Screen, screenIndex: number, active: boolean) => ReactNode
}

/**
 * Vertical nine-Screen scroller with `m` + `1`–`9` shortcuts and Screen Lock. When locked,
 * manual scrolling snaps back to the active Screen and resize re-aligns; buttons and shortcuts
 * still switch Screens. #78 can reuse this shell or its rail/action components with the controller.
 */
export function WorkspaceNavigationShell({ controller, renderScreen }: WorkspaceNavigationShellProps) {
  const { config, activeWorkspaceId, activeWorkspace, activeScreenIndex, screenLocked, setActiveScreen } = controller
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [viewportHeight, setViewportHeight] = useState(0)
  const heightRef = useRef(0); heightRef.current = viewportHeight
  const activeIndexRef = useRef(activeScreenIndex); activeIndexRef.current = activeScreenIndex
  const lockedRef = useRef(screenLocked); lockedRef.current = screenLocked

  const align = useCallback((screenIndex: number) => {
    const scroller = scrollerRef.current, height = heightRef.current
    if (!scroller || height <= 0) return false
    const top = resolveLockedScreenScrollTop(height, scroller.scrollHeight, screenIndex)
    if (Math.abs(scroller.scrollTop - top) > 1) scroller.scrollTop = top
    return true
  }, [])
  const navigate = useCallback((screenIndex: number) => {
    if (!isValidScreenIndex(screenIndex)) return false
    setActiveScreen(screenIndex); activeIndexRef.current = screenIndex
    return align(screenIndex)
  }, [align, setActiveScreen])
  const navigateRef = useRef(navigate); navigateRef.current = navigate

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const measure = () => { const height = scroller.clientHeight; heightRef.current = height; setViewportHeight(height) }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure); observer.observe(scroller)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const onScroll = () => {
      const height = heightRef.current
      if (height <= 0) return
      if (lockedRef.current) {
        const top = resolveLockedScreenScrollTop(height, scroller.scrollHeight, activeIndexRef.current)
        if (Math.abs(scroller.scrollTop - top) > 1) scroller.scrollTop = top
        return
      }
      const nearest = nearestScreenIndex(height, scroller.scrollTop)
      if (nearest !== activeIndexRef.current) { activeIndexRef.current = nearest; setActiveScreen(nearest) }
    }
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => scroller.removeEventListener('scroll', onScroll)
  }, [setActiveScreen])
  useEffect(() => { if (screenLocked) align(activeScreenIndex) }, [screenLocked, activeScreenIndex, viewportHeight, align])
  useEffect(() => {
    const sequence = createScreenNavigationSequenceHandler()
    const onKeyDown = (event: KeyboardEvent) => {
      const screenIndex = sequence.handleKeyDown(event)
      if (screenIndex !== null && navigateRef.current(screenIndex)) event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown); sequence.dispose() }
  }, [])

  return (
    <div data-workspace-navigation="" className="flex h-full min-h-0 w-full bg-background text-foreground">
      <WorkspaceRail workspaces={config.workspaces} activeWorkspaceId={activeWorkspaceId} onSelect={controller.selectWorkspace} onCreate={controller.createEmptyWorkspace} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <WorkspaceActions key={activeWorkspace.id} workspace={activeWorkspace} canDelete={config.workspaces.length > 1} onRename={(name) => controller.renameWorkspace(activeWorkspace.id, name)} onDuplicate={() => controller.duplicateWorkspace(activeWorkspace.id)} onDelete={() => controller.deleteWorkspace(activeWorkspace.id)} />
        <div ref={scrollerRef} role="region" aria-label="Workspace screens" tabIndex={0} data-workspace-scroller="" className="min-h-0 flex-1 overflow-y-auto focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring">
          {activeWorkspace.screens.map((screen, index) => (
            <section key={screen.id} data-workspace-screen={index + 1} aria-label={`Screen ${index + 1}`} className="relative w-full overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ height: viewportHeight > 0 ? `${viewportHeight}px` : '100%' }}>
              {renderScreen(screen, index, index === activeScreenIndex)}
            </section>
          ))}
        </div>
      </div>
      <ScreenRail activeScreenIndex={activeScreenIndex} screenLocked={screenLocked} onSelect={navigate} onToggleLock={controller.toggleScreenLock} />
    </div>
  )
}
