import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react'
import {
  ResponsiveGridLayout,
  useContainerWidth,
  type Layout,
  type LayoutItem,
} from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import './canvas.css'
import { BREAKPOINTS, COLS, COMPACTOR, MARGIN, ROW_HEIGHT } from './gridConfig'
import { installContainerTestHarness } from './testHarness'
import {
  CONTAINER_CLOSE_CLASS,
  CONTAINER_DRAG_HANDLE_CLASS,
  Container,
} from '@/container/Container'
import { createContainerIdentity } from '@/container/identity'

/** 0xDeck shows all eight resize directions. */
const RESIZE_HANDLES = ['s', 'w', 'e', 'n', 'sw', 'nw', 'se', 'ne'] as const

const DRAG_CONFIG = {
  enabled: true,
  handle: `.${CONTAINER_DRAG_HANDLE_CLASS}`,
  cancel: `.${CONTAINER_CLOSE_CLASS}`,
}

const RESIZE_CONFIG = { enabled: true, handles: RESIZE_HANDLES }

const DEFAULT_SIZE = { w: 12, h: 18, minW: 4, minH: 4 }
const POSITIONS_PER_ROW = 3

interface GridPlacement {
  x: number
  y: number
  w: number
  h: number
  minW: number
  minH: number
}

interface ContainerEntry {
  id: string
  title: string
  grid: GridPlacement
}

/**
 * RGL reads `data-grid` from the child element's props to place a new item. The
 * wrapper strips it so it never reaches the DOM, and forwards RGL's clone props
 * (ref, className, style) to the grid item element.
 */
function GridCell({
  'data-grid': placement,
  ...props
}: ComponentProps<'div'> & { 'data-grid'?: GridPlacement }) {
  void placement
  return <div {...props} />
}

export function Canvas() {
  const { width, containerRef, mounted } = useContainerWidth()
  const [containers, setContainers] = useState<ContainerEntry[]>([])
  const [stackOrder, setStackOrder] = useState<string[]>([])
  const containersRef = useRef<ContainerEntry[]>([])
  const stackOrderRef = useRef<string[]>([])

  // State and refs change together so the test harness reads current values
  // immediately, before the next render commits.
  const createContainer = useCallback((title?: string) => {
    const identity = createContainerIdentity()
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
    return identity.id
  }, [])

  const removeContainer = useCallback((id: string) => {
    const nextContainers = containersRef.current.filter((entry) => entry.id !== id)
    containersRef.current = nextContainers
    setContainers(nextContainers)
    const nextStackOrder = stackOrderRef.current.filter((stackedId) => stackedId !== id)
    stackOrderRef.current = nextStackOrder
    setStackOrder(nextStackOrder)
  }, [])

  const bringToFront = useCallback((id: string) => {
    const prev = stackOrderRef.current
    if (prev[prev.length - 1] === id || !prev.includes(id)) return
    const nextStackOrder = [...prev.filter((stackedId) => stackedId !== id), id]
    stackOrderRef.current = nextStackOrder
    setStackOrder(nextStackOrder)
  }, [])

  const handleInteractionStart = useCallback(
    (_layout: Layout, _oldItem: LayoutItem | null, newItem: LayoutItem | null) => {
      if (newItem?.i) bringToFront(newItem.i)
    },
    [bringToFront],
  )

  // Development/test-only hook; replaced by product controls in a later slice.
  useEffect(
    () =>
      installContainerTestHarness({
        createContainer,
        removeContainer,
        listContainers: () => containersRef.current.map(({ id, title }) => ({ id, title })),
        stackOrder: () => stackOrderRef.current,
      }),
    [createContainer, removeContainer],
  )

  return (
    <div ref={containerRef} className="h-full w-full">
      {mounted && width > 0 && (
        <ResponsiveGridLayout
          width={width}
          breakpoints={BREAKPOINTS}
          cols={COLS}
          rowHeight={ROW_HEIGHT}
          margin={MARGIN}
          compactor={COMPACTOR}
          dragConfig={DRAG_CONFIG}
          resizeConfig={RESIZE_CONFIG}
          onDragStart={handleInteractionStart}
          onResizeStart={handleInteractionStart}
        >
          {containers.map(({ id, title, grid }) => (
            <GridCell
              key={id}
              data-grid={grid}
              className="h-full"
              style={{ zIndex: stackIndex(stackOrder, id) }}
            >
              <Container
                id={id}
                title={title}
                onClose={removeContainer}
                onInteract={bringToFront}
              />
            </GridCell>
          ))}
        </ResponsiveGridLayout>
      )}
    </div>
  )
}

function stackIndex(order: string[], id: string): number {
  const index = order.indexOf(id)
  return index === -1 ? 1 : index + 1
}
