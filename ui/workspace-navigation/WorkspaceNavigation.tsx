import { CheckIcon, CopyIcon, LayoutDashboardIcon, LayoutGridIcon, LockIcon, LockOpenIcon, MoreHorizontalIcon, PanelsTopLeftIcon, PencilIcon, PlusIcon, SquareDashedIcon, Trash2Icon, XIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  createDebouncedAutosave, loadWorkspaceConfig,
  type AutosaveTimers, type Screen, type Workspace, type WorkspaceConfig,
} from '../../workspace/core/index.ts'
import type { LayoutStorageLike, StoredLayout } from '../../workspace/layoutStorage.ts'
import { Button } from '@/ui/primitives/button'
import { ButtonGroup } from '@/ui/primitives/button-group'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/ui/primitives/dropdown-menu'
import { Input } from '@/ui/primitives/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/ui/primitives/tooltip'
import {
  createEmptyWorkspace, createScreenNavigationSequenceHandler, deleteWorkspace, duplicateWorkspace, isValidScreenIndex,
  nearestScreenIndex, renameWorkspace as renameInConfig, resolveActiveWorkspace, resolveLockedScreenScrollTop,
  selectWorkspace as selectInConfig, updateScreenLayout as updateLayoutInConfig,
} from './controller.ts'

const WORKSPACE_ICONS = [LayoutGridIcon, PanelsTopLeftIcon, LayoutDashboardIcon, SquareDashedIcon] as const
const HEADER_SCREEN_INDEXES = [0, 1, 2, 3, 4] as const
const SCREEN_LOCK_LABELS = {
  off: 'Screen Lock off — lock workspace scrolling to the active screen',
  on: 'Screen Lock on — unlock workspace scrolling',
} as const

export interface WorkspaceNavigationOptions { storage?: LayoutStorageLike | null; timers?: AutosaveTimers; delayMs?: number }

/** Integration API for #78: Workspace actions, active Screen/Lock state, Screen layout persistence and header navigation. */
export interface WorkspaceNavigationController {
  config: WorkspaceConfig; activeWorkspaceId: string; activeWorkspace: Workspace; activeScreenIndex: number; screenLocked: boolean
  selectWorkspace(workspaceId: string): void; createEmptyWorkspace(): void; renameWorkspace(workspaceId: string, name: string): void
  duplicateWorkspace(workspaceId: string): void; deleteWorkspace(workspaceId: string): void; updateScreenLayout(workspaceId: string, screenIndex: number, layout: StoredLayout): void
  setActiveScreen(screenIndex: number): boolean; navigateToScreen(screenIndex: number): boolean; setScreenLock(locked: boolean): void; toggleScreenLock(): void; flush(): void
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
  const navigateToScreen = useCallback((screenIndex: number) => {
    if (!isValidScreenIndex(screenIndex)) return false
    setActiveScreenIndex(screenIndex)
    if (typeof document === 'undefined') return true
    const scroller = document.querySelector<HTMLElement>('[data-workspace-scroller]')
    if (!scroller) return true
    const top = resolveLockedScreenScrollTop(scroller.clientHeight, scroller.scrollHeight, screenIndex)
    if (Math.abs(scroller.scrollTop - top) > 1) scroller.scrollTop = top
    return true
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
    updateScreenLayout: updateLayout, setActiveScreen, navigateToScreen, setScreenLock, toggleScreenLock, flush,
  }
}

/** Header workspace icon switcher + `+` and compact Rename/Duplicate/Delete menu. */
export function WorkspaceHeaderControls({ controller, workspace }: { controller: WorkspaceNavigationController; workspace: Workspace }) {
  const { config, activeWorkspaceId } = controller
  const [renaming, setRenaming] = useState(false), [draft, setDraft] = useState(workspace.name)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { if (renaming) inputRef.current?.focus() }, [renaming])
  const submitRename = (event: FormEvent) => { event.preventDefault(); controller.renameWorkspace(workspace.id, draft); setRenaming(false) }
  return (
    <div className="flex min-w-0 items-center gap-1" role="group" aria-label="Workspaces">
      <div className="flex min-w-0 max-w-[50vw] items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {config.workspaces.map((entry, index) => {
          const Icon = WORKSPACE_ICONS[index % WORKSPACE_ICONS.length], active = entry.id === activeWorkspaceId
          return (
            <Button key={entry.id} type="button" size="sm" variant={active ? 'secondary' : 'ghost'} aria-pressed={active} aria-label={`Workspace ${index + 1}`} title={`Workspace ${index + 1}: ${entry.name}`} className={`shrink-0 ${active ? '' : 'text-muted-foreground'}`} onClick={() => controller.selectWorkspace(entry.id)}>
              <Icon aria-hidden="true" />
            </Button>
          )
        })}
      </div>
      <Button type="button" data-workspace-create="" size="sm" variant="outline" className="shrink-0" aria-label="New empty workspace" title="New empty workspace" onClick={controller.createEmptyWorkspace}>
        <PlusIcon aria-hidden="true" />
      </Button>
      {renaming ? (
        <form onSubmit={submitRename} className="flex shrink-0 items-center gap-1">
          <Input ref={inputRef} aria-label="Workspace name" value={draft} onChange={(event) => setDraft(event.target.value)} className="h-6 w-28" />
          <Button type="submit" size="icon-sm" variant="outline" aria-label="Save workspace name" title="Save workspace name"><CheckIcon aria-hidden="true" /></Button>
          <Button type="button" size="icon-sm" variant="outline" aria-label="Cancel workspace rename" title="Cancel workspace rename" onClick={() => { setRenaming(false); setDraft(workspace.name) }}><XIcon aria-hidden="true" /></Button>
        </form>
      ) : (
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button type="button" data-workspace-menu="" size="icon-sm" variant="outline" aria-label="Workspace actions"><MoreHorizontalIcon aria-hidden="true" /></Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>Workspace actions</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="start" className="min-w-40">
            <DropdownMenuLabel data-active-workspace-name="" className="truncate">{workspace.name}</DropdownMenuLabel>
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={() => { setDraft(workspace.name); setRenaming(true) }}><PencilIcon aria-hidden="true" />Rename</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => controller.duplicateWorkspace(workspace.id)}><CopyIcon aria-hidden="true" />Duplicate</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" disabled={config.workspaces.length <= 1} title={config.workspaces.length <= 1 ? 'At least one Workspace is required' : 'Delete workspace'} onSelect={() => controller.deleteWorkspace(workspace.id)}><Trash2Icon aria-hidden="true" />Delete</DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}

/** Header Screen 1–5 buttons and Screen Lock toggle, using 24×24 icon controls with tooltips. */
export function ScreenNavigation({ controller }: { controller: WorkspaceNavigationController }) {
  const { activeScreenIndex, screenLocked } = controller
  return (
    <ButtonGroup aria-label="Screen navigation" className="shrink-0">
      {HEADER_SCREEN_INDEXES.map((screenIndex) => {
        const screenNumber = screenIndex + 1, active = activeScreenIndex === screenIndex
        return (
          <Tooltip key={screenIndex}>
            <TooltipTrigger asChild>
              <Button type="button" data-screen-button={screenNumber} size="icon-sm" variant={active ? 'secondary' : 'outline'} aria-label={`Go to Screen ${screenNumber}`} aria-pressed={active} aria-current={active ? 'page' : undefined} onClick={() => controller.navigateToScreen(screenIndex)}>
                <span aria-hidden="true">{screenNumber}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Go to Screen {screenNumber}</TooltipContent>
          </Tooltip>
        )
      })}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button type="button" data-screen-lock="" size="icon-sm" variant={screenLocked ? 'secondary' : 'outline'} aria-pressed={screenLocked} aria-label={SCREEN_LOCK_LABELS[screenLocked ? 'on' : 'off']} onClick={controller.toggleScreenLock}>
            {screenLocked ? <LockIcon aria-hidden="true" /> : <LockOpenIcon aria-hidden="true" />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{SCREEN_LOCK_LABELS[screenLocked ? 'on' : 'off']}</TooltipContent>
      </Tooltip>
    </ButtonGroup>
  )
}

export interface WorkspaceNavigationShellProps {
  controller: WorkspaceNavigationController
  renderScreen: (screen: Screen, screenIndex: number, active: boolean) => ReactNode
}

/**
 * Vertical nine-Screen scroller with `m` + `1`–`9` shortcuts and Screen Lock. Header workspace
 * and Screen controls live in Toolbar; when locked, manual scrolling snaps back to the active
 * Screen and resize re-aligns.
 */
export function WorkspaceNavigationShell({ controller, renderScreen }: WorkspaceNavigationShellProps) {
  const { activeWorkspace, activeScreenIndex, screenLocked, setActiveScreen, navigateToScreen } = controller
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [viewportHeight, setViewportHeight] = useState(0)
  const heightRef = useRef(0); heightRef.current = viewportHeight
  const activeIndexRef = useRef(activeScreenIndex); activeIndexRef.current = activeScreenIndex
  const lockedRef = useRef(screenLocked); lockedRef.current = screenLocked
  const navigateRef = useRef(navigateToScreen); navigateRef.current = navigateToScreen

  const align = useCallback((screenIndex: number) => {
    const scroller = scrollerRef.current, height = heightRef.current
    if (!scroller || height <= 0) return false
    const top = resolveLockedScreenScrollTop(height, scroller.scrollHeight, screenIndex)
    if (Math.abs(scroller.scrollTop - top) > 1) scroller.scrollTop = top
    return true
  }, [])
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
      <div ref={scrollerRef} role="region" aria-label="Workspace screens" tabIndex={0} data-workspace-scroller="" className="min-h-0 flex-1 overflow-y-auto focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {activeWorkspace.screens.map((screen, index) => (
          <section key={screen.id} data-workspace-screen={index + 1} aria-label={`Screen ${index + 1}`} className="relative w-full overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ height: viewportHeight > 0 ? `${viewportHeight}px` : '100%' }}>
            {renderScreen(screen, index, index === activeScreenIndex)}
          </section>
        ))}
      </div>
    </div>
  )
}
