import { COLS } from '../canvas/gridConfig.ts'

/** localStorage key owned by 0xViz (distinct from 0xDeck's `0xdeck-workspace`). */
export const LAYOUT_STORAGE_KEY = '0xviz-layout'

/**
 * Version of the stored JSON envelope. Unknown or incompatible versions are ignored
 * and the Canvas starts empty; the next layout change writes the current version.
 */
export const LAYOUT_STORAGE_VERSION = 1

/**
 * One persisted empty Container: stable identity, Header title and placement in the
 * canonical `lg` (36-column) grid units. `minW`/`minH` are Canvas grid constraints,
 * not user state, so they are reattached rather than stored.
 */
export interface StoredContainer {
  id: string; title: string; x: number; y: number; w: number; h: number
}

export interface StoredLayout { containers: StoredContainer[]; stackOrder: string[] }

/** Minimal `localStorage` surface; injectable for tests. */
export interface LayoutStorageLike {
  getItem(key: string): string | null; setItem(key: string, value: string): void
}

const ENVELOPE_KEYS = new Set(['version', 'containers', 'stackOrder'])
/**
 * Container entries in this slice carry no Tool/feature reference. Rejecting unknown
 * fields means an entry that names a feature the app does not have is never restored.
 */
const CONTAINER_KEYS = new Set(['id', 'title', 'x', 'y', 'w', 'h'])

export const emptyLayout = (): StoredLayout => ({ containers: [], stackOrder: [] })

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isGridInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

function hasOnlyKeys(record: Record<string, unknown>, allowed: Set<string>): boolean {
  return Object.keys(record).every((key) => allowed.has(key))
}

function parseContainer(value: unknown): StoredContainer | null {
  if (!isRecord(value) || !hasOnlyKeys(value, CONTAINER_KEYS)) return null

  const { id, title, x, y, w, h } = value
  if (typeof id !== 'string' || id.length === 0) return null
  if (typeof title !== 'string' || title.trim().length === 0) return null
  if (!isGridInteger(x) || !isGridInteger(y) || !isGridInteger(w) || !isGridInteger(h)) {
    return null
  }
  if (x < 0 || y < 0 || w < 1 || h < 1 || w > COLS.lg) return null

  // Keep placements inside the 36-column lg grid; stored data from 0xViz already is.
  return { id, title, x: Math.min(x, COLS.lg - w), y, w, h }
}

/**
 * Parses the versioned layout envelope. Returns `null` for missing, malformed,
 * invalid or incompatible payloads so callers can fall back to an empty layout
 * without throwing or logging. Valid Containers inside a partially invalid payload
 * are restored; invalid entries (unknown ids/features/fields) are dropped.
 */
export function parseLayout(raw: string | null): StoredLayout | null {
  if (raw === null || raw === '') return null

  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(data) || !hasOnlyKeys(data, ENVELOPE_KEYS)) return null
  if (data.version !== LAYOUT_STORAGE_VERSION) return null
  if (!Array.isArray(data.containers)) return null

  const containers: StoredContainer[] = []
  const seen = new Set<string>()
  for (const entry of data.containers) {
    const container = parseContainer(entry)
    if (!container || seen.has(container.id)) continue
    seen.add(container.id)
    containers.push(container)
  }

  const stackOrder: string[] = []
  const ordered = new Set<string>()
  if (Array.isArray(data.stackOrder)) {
    for (const id of data.stackOrder) {
      if (typeof id === 'string' && seen.has(id) && !ordered.has(id)) {
        ordered.add(id)
        stackOrder.push(id)
      }
    }
  }
  // Containers missing from the stored stacking order keep their stored array order.
  for (const container of containers) {
    if (ordered.has(container.id)) continue
    ordered.add(container.id)
    stackOrder.push(container.id)
  }

  return { containers, stackOrder }
}

export function serializeLayout(layout: StoredLayout): string {
  return JSON.stringify({
    version: LAYOUT_STORAGE_VERSION,
    containers: layout.containers.map(({ id, title, x, y, w, h }) => ({ id, title, x, y, w, h })),
    stackOrder: [...layout.stackOrder],
  })
}

export function browserStorage(): LayoutStorageLike | null {
  try {
    if (typeof window === 'undefined') return null
    return window.localStorage
  } catch {
    // Storage disabled or blocked by the browser: run without persistence.
    return null
  }
}

/** Restores the stored layout, or an empty layout when nothing valid is stored. */
export function loadLayout(storage: LayoutStorageLike | null = browserStorage()): StoredLayout {
  if (!storage) return emptyLayout()

  let raw: string | null
  try {
    raw = storage.getItem(LAYOUT_STORAGE_KEY)
  } catch {
    return emptyLayout()
  }
  return parseLayout(raw) ?? emptyLayout()
}

/**
 * Persists the layout. A failed write (quota, private mode) is ignored so Canvas
 * stays usable and never logs an error.
 */
export function saveLayout(
  layout: StoredLayout,
  storage: LayoutStorageLike | null = browserStorage(),
): void {
  if (!storage) return

  try {
    storage.setItem(LAYOUT_STORAGE_KEY, serializeLayout(layout))
  } catch {
    // Failed write: keep the in-memory layout.
  }
}
