import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ResponsiveGridLayout,
  useContainerWidth,
  type Layout,
  type LayoutItem,
  type ResponsiveLayouts,
} from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import './canvas.css'
import { BREAKPOINTS, COLS, COMPACTOR, MARGIN, ROW_HEIGHT } from './gridConfig'
import { applyLgLayout, responsiveLayouts, type LayoutContainer } from './layouts'
import { installContainerTestHarness } from './testHarness'
import {
  CONTAINER_CLOSE_CLASS,
  CONTAINER_DRAG_HANDLE_CLASS,
  Container,
  HOSTED_TOOLS,
} from '@/container/Container'
import { createContainerIdentity } from '@/container/identity'
import type { WidgetRuntimeIdentity, WidgetRuntimePatch } from '@/container/widgetRuntime'
import type { WidgetConfig } from '@/workspace/core'
import type { StoredLayout } from '@/workspace/layoutStorage'
import { WorkspaceNavigationShell, useWorkspaceNavigation, type WorkspaceNavigationController } from '@/ui/workspace-navigation'

/** 0xDeck shows all eight resize directions. */
const RESIZE_HANDLES = ['s', 'w', 'e', 'n', 'sw', 'nw', 'se', 'ne'] as const

const DRAG_CONFIG = {
  enabled: true,
  handle: `.${CONTAINER_DRAG_HANDLE_CLASS}`,
  cancel: `.${CONTAINER_CLOSE_CLASS}`,
}

const RESIZE_CONFIG = { enabled: true, handles: RESIZE_HANDLES }

const DEFAULT_SIZE = { w: 12, h: 18, minW: 4, minH: 4 } as const
const POSITIONS_PER_ROW = 3
const BUILDER_SELECT_CLASS = 'h-5 max-w-[8.5rem] min-w-0 rounded-sm border border-border bg-popover px-1 text-[0.65rem] text-popover-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const BUILDER_ADD_CLASS = 'inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-[0.65rem] font-medium text-secondary-foreground ring-1 ring-border hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

interface ContainerEntry extends LayoutContainer {
  title: string
}

interface CanvasState {
  containers: ContainerEntry[]
  stackOrder: string[]
}

function toStoredLayout(containers: ContainerEntry[], stackOrder: string[]): StoredLayout {
  return {
    containers: containers.map(({ id, title, grid }) => ({
      id,
      title,
      x: grid.x,
      y: grid.y,
      w: grid.w,
      h: grid.h,
    })),
    stackOrder: [...stackOrder],
  }
}

function fromStoredLayout(stored: StoredLayout): CanvasState {
  const containers = stored.containers.map(({ id, title, x, y, w, h }) => {
    // Grid constraints are Canvas-owned and reattached on restore, clamping any
    // stored value that would violate them.
    const clampedW = Math.max(w, DEFAULT_SIZE.minW)
    const clampedH = Math.max(h, DEFAULT_SIZE.minH)
    return {
      id,
      title,
      grid: {
        x: Math.max(0, Math.min(x, COLS.lg - clampedW)),
        y,
        w: clampedW,
        h: clampedH,
        minW: DEFAULT_SIZE.minW,
        minH: DEFAULT_SIZE.minH,
      },
    }
  })
  return { containers, stackOrder: [...stored.stackOrder] }
}

export function CanvasScreen({ layout, active = true, widgets, onLayoutChange, onWidgetUpdate }: {
  layout: StoredLayout; active?: boolean; widgets?: readonly WidgetConfig[]; onLayoutChange: (layout: StoredLayout) => void
  onWidgetUpdate?: (containerId: string, patch: WidgetRuntimePatch, identity?: WidgetRuntimeIdentity) => void
}) {
  const { width, containerRef, mounted } = useContainerWidth()
  const [initialCanvas] = useState<CanvasState>(() => fromStoredLayout(layout))
  const [containers, setContainers] = useState<ContainerEntry[]>(initialCanvas.containers)
  const [stackOrder, setStackOrder] = useState<string[]>(initialCanvas.stackOrder)
  // Manual Tool choice; the Tool's display name is the persisted Container title, reusing existing Container hosting.
  const [toolTitle, setToolTitle] = useState(HOSTED_TOOLS[0].identity.displayName)
  // State and refs change together so handlers and the test harness read current
  // values immediately, before the next render commits.
  const containersRef = useRef(containers)
  const stackOrderRef = useRef(stackOrder)
  const onLayoutChangeRef = useRef(onLayoutChange); onLayoutChangeRef.current = onLayoutChange
  const persist = useCallback((nextContainers: ContainerEntry[], nextStackOrder: string[]) => onLayoutChangeRef.current(toStoredLayout(nextContainers, nextStackOrder)), [])

  const createContainer = useCallback((title?: string) => {
    const taken = new Set(containersRef.current.map((entry) => entry.id))
    // Restored Containers keep their identities across reloads; skip any id the
    // identity helper would regenerate so a new Container can never collide.
    let identity = createContainerIdentity()
    while (taken.has(identity.id)) identity = createContainerIdentity()

    const slot = identity.sequence - 1
    const entry: ContainerEntry = {
      id: identity.id,
      title: title?.trim() || identity.title,
      grid: {
        ...DEFAULT_SIZE,
        x: (slot % POSITIONS_PER_ROW) * DEFAULT_SIZE.w,
        y: Math.floor(slot / POSITIONS_PER_ROW) * DEFAULT_SIZE.h,
      },
    }
    const nextContainers = [...containersRef.current, entry]
    containersRef.current = nextContainers
    setContainers(nextContainers)
    // New Containers start on top of the existing stack.
    const nextStackOrder = [...stackOrderRef.current, identity.id]
    stackOrderRef.current = nextStackOrder
    setStackOrder(nextStackOrder)
    persist(nextContainers, nextStackOrder)
    return identity.id
  }, [persist])

  const removeContainer = useCallback((id: string) => {
    const nextContainers = containersRef.current.filter((entry) => entry.id !== id)
    containersRef.current = nextContainers
    setContainers(nextContainers)
    const nextStackOrder = stackOrderRef.current.filter((stackedId) => stackedId !== id)
    stackOrderRef.current = nextStackOrder
    setStackOrder(nextStackOrder)
    persist(nextContainers, nextStackOrder)
  }, [persist])

  const bringToFront = useCallback((id: string) => {
    const prev = stackOrderRef.current
    if (prev[prev.length - 1] === id || !prev.includes(id)) return
    const nextStackOrder = [...prev.filter((stackedId) => stackedId !== id), id]
    stackOrderRef.current = nextStackOrder
    setStackOrder(nextStackOrder)
    persist(containersRef.current, nextStackOrder)
  }, [persist])

  const handleLayoutChange = useCallback(
    (_layout: Layout, layouts: ResponsiveLayouts) => {
      // Only the canonical lg layout persists; md/sm are derived and cannot
      // overwrite the stored placement.
      const nextContainers = applyLgLayout(containersRef.current, layouts.lg ?? [])
      if (!nextContainers) return
      containersRef.current = nextContainers
      setContainers(nextContainers)
      persist(nextContainers, stackOrderRef.current)
    },
    [persist],
  )

  const handleInteractionStart = useCallback(
    (_layout: Layout, _oldItem: LayoutItem | null, newItem: LayoutItem | null) => {
      if (newItem?.i) bringToFront(newItem.i)
    },
    [bringToFront],
  )

  // Development/test-only hook; replaced by product controls in a later slice.
  useEffect(() => {
    if (!active) return
    return installContainerTestHarness({
      createContainer,
      removeContainer,
      listContainers: () => containersRef.current.map(({ id, title }) => ({ id, title })),
      layout: () =>
        containersRef.current.map(({ id, grid }) => ({
          id,
          x: grid.x,
          y: grid.y,
          w: grid.w,
          h: grid.h,
        })),
      stackOrder: () => stackOrderRef.current,
    })
  }, [active, createContainer, removeContainer])

  const layouts = useMemo(() => responsiveLayouts(containers), [containers])
  const widgetByContainer = useMemo(() => new Map((widgets ?? []).map((widget) => [widget.containerId, widget] as const)), [widgets])

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div data-widget-builder="" className="flex shrink-0 items-center gap-1.5 px-1 pb-1 text-[0.65rem] text-muted-foreground">
        <label className="inline-flex items-center gap-1">
          Tool
          <select aria-label="Tool" data-widget-tool="" className={BUILDER_SELECT_CLASS} value={toolTitle} onChange={(event) => setToolTitle(event.target.value)}>
            {HOSTED_TOOLS.map((tool) => <option key={tool.identity.id} value={tool.identity.displayName}>{tool.identity.displayName}</option>)}
          </select>
        </label>
        <button type="button" data-create-widget="" className={BUILDER_ADD_CLASS} onClick={() => createContainer(toolTitle)}>Add Container</button>
      </div>
      <div ref={containerRef} className="min-h-0 w-full flex-1">
        {mounted && width > 0 && (
          <ResponsiveGridLayout
            width={width}
            breakpoints={BREAKPOINTS}
            cols={COLS}
            layouts={layouts}
            rowHeight={ROW_HEIGHT}
            margin={MARGIN}
            compactor={COMPACTOR}
            dragConfig={DRAG_CONFIG}
            resizeConfig={RESIZE_CONFIG}
            onLayoutChange={handleLayoutChange}
            onDragStart={handleInteractionStart}
            onResizeStart={handleInteractionStart}
          >
            {containers.map(({ id, title }) => (
              <div
                key={id}
                className="h-full"
                style={{ zIndex: stackIndex(stackOrder, id) }}
              >
                <Container
                  id={id}
                  title={title}
                  widget={widgetByContainer.get(id)}
                  onWidgetUpdate={onWidgetUpdate ? (patch, identity) => onWidgetUpdate(id, patch, identity) : undefined}
                  onClose={removeContainer}
                  onInteract={bringToFront}
                />
              </div>
            ))}
          </ResponsiveGridLayout>
        )}
      </div>
    </div>
  )
}

export interface CanvasProps {
  controller?: WorkspaceNavigationController
  onWidgetUpdate?: (screenIndex: number, containerId: string, patch: WidgetRuntimePatch, identity?: WidgetRuntimeIdentity) => void
}
export function Canvas({ controller, onWidgetUpdate }: CanvasProps = {}) {
  const internal = useWorkspaceNavigation(), nav = controller ?? internal, workspaceId = nav.activeWorkspaceId
  return (
    <WorkspaceNavigationShell
      controller={nav}
      renderScreen={(screen, index, active) => (
        <CanvasScreen
          layout={screen.layout}
          widgets={screen.widgets}
          active={active}
          onLayoutChange={(layout) => nav.updateScreenLayout(workspaceId, index, layout)}
          onWidgetUpdate={onWidgetUpdate ? (containerId, patch, identity) => onWidgetUpdate(index, containerId, patch, identity) : undefined}
        />
      )}
    />
  )
}

function stackIndex(order: string[], id: string): number {
  const index = order.indexOf(id)
  return index === -1 ? 1 : index + 1
}
