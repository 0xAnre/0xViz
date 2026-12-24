import type { Layout, LayoutItem, ResponsiveLayouts } from 'react-grid-layout'
import { COLS } from './gridConfig'

export interface GridPlacement {
  x: number; y: number; w: number; h: number; minW: number; minH: number
}

/** The placement fields Canvas needs to build a react-grid-layout item. */
export interface LayoutContainer { id: string; grid: GridPlacement }

function toLayoutItem({ id, grid }: LayoutContainer): LayoutItem {
  const { x, y, w, h, minW, minH } = grid
  return { i: id, x, y, w, h, minW, minH }
}

/** Canonical `lg` (36-column) layout derived from Container placement state. */
export function lgLayout(containers: readonly LayoutContainer[]): Layout {
  return containers.map(toLayoutItem)
}

/**
 * 0xDeck's narrower-breakpoint convention: stack Containers at full width in `lg`
 * visual order (top-to-bottom, left-to-right), keeping their height.
 */
function stackedLayout(containers: readonly LayoutContainer[], columns: number): Layout {
  const ordered = [...containers].sort(
    (a, b) => a.grid.y - b.grid.y || a.grid.x - b.grid.x,
  )

  let y = 0
  return ordered.map(({ id, grid }) => {
    const item: LayoutItem = {
      i: id, x: 0, y, w: columns, h: grid.h,
      minW: Math.min(grid.minW, columns), minH: grid.minH,
    }
    y += grid.h
    return item
  })
}

/**
 * Responsive layout map for `ResponsiveGridLayout`. Only `lg` is persisted (Canvas
 * placement in 36-column units); `md` (24 columns) and `sm` (12 columns) are derived
 * from `lg` on every render. A move or resize at a narrower breakpoint therefore
 * changes only that breakpoint's derived layout and can never overwrite persisted
 * `lg` coordinates.
 */
export function responsiveLayouts(containers: readonly LayoutContainer[]): ResponsiveLayouts {
  return {
    lg: lgLayout(containers),
    md: stackedLayout(containers, COLS.md),
    sm: stackedLayout(containers, COLS.sm),
  }
}

/**
 * Applies react-grid-layout's `lg` layout back onto Container placement state.
 * Returns the same Containers when nothing moved or resized, otherwise a new array.
 */
export function applyLgLayout<T extends LayoutContainer>(
  containers: readonly T[],
  layout: Layout,
): T[] | null {
  const byId = new Map(layout.map((item) => [item.i, item]))
  let changed = false

  const next = containers.map((container) => {
    const item = byId.get(container.id)
    if (!item) return container

    const { x, y, w, h } = container.grid
    if (item.x === x && item.y === y && item.w === w && item.h === h) return container

    changed = true
    return {
      ...container,
      grid: { ...container.grid, x: item.x, y: item.y, w: item.w, h: item.h },
    }
  })

  return changed ? next : null
}
