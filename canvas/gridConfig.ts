import { getCompactor } from 'react-grid-layout'

/** Responsive breakpoints preserved from 0xDeck: lg 1200 / md 768 / sm 0. */
export const BREAKPOINTS = {
  lg: 1200,
  md: 768,
  sm: 0,
} as const

/** Responsive column counts preserved from 0xDeck: 36 / 24 / 12. */
export const COLS = {
  lg: 36,
  md: 24,
  sm: 12,
} as const

/** 32px @ 12 cols → ~11px @ 36 cols (0xDeck rowHeight). */
export const ROW_HEIGHT = 11

/** Gap between grid items: [horizontal, vertical] in px (0xDeck margin). */
export const MARGIN = [8, 8] as const

/**
 * 0xDeck's interaction settings: `getCompactor(null, true)` disables compaction
 * (compactType null → `noCompactor`) and allows overlapping items.
 */
export const COMPACTOR = getCompactor(null, true)
