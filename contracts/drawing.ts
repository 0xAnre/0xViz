import type { AnalysisSettings } from './analysis.ts'
import type { ModuleIdentity } from './module.ts'

/** Persisted drawing record format version. */
export const DRAWING_RECORD_VERSION = 1

/** Chart-space anchor: UTC milliseconds and price. */
export interface DrawingPoint { readonly time: number; readonly price: number }

/** One drawing instance's tool-owned geometry, settings and flags. */
export interface Drawing {
  readonly id: string
  readonly toolId: string
  readonly points: readonly DrawingPoint[]
  readonly settings: AnalysisSettings
  readonly visible: boolean
  readonly locked: boolean
}

/** Selected drawing and optional active edit handle. */
export interface DrawingSelection { readonly drawingId: string; readonly handleId?: string }

/** Editable geometry handle of a drawing. */
export interface DrawingHandle { readonly id: string; readonly point: DrawingPoint }

/** Plain-data drawing record persisted in Workspace storage and exports. */
export interface DrawingRecord extends Drawing { readonly version: typeof DRAWING_RECORD_VERSION }

/** Tool-specific creation and interaction hooks implemented by each drawing tool. */
export interface DrawingTool {
  readonly identity: ModuleIdentity
  /** Number of anchors the user picks to create a drawing. */
  readonly anchorCount: number
  /** Default tool settings, e.g. colors and line width tokens. */
  readonly defaultSettings: AnalysisSettings
  create(id: string, points: readonly DrawingPoint[], settings?: AnalysisSettings): Drawing
  handles(drawing: Drawing): readonly DrawingHandle[]
  hitTest(drawing: Drawing, point: DrawingPoint, tolerance: number): boolean
  edit(drawing: Drawing, handleId: string, point: DrawingPoint): Drawing
}

/** Standard lifecycle operations shared by every drawing tool implementation. */
export interface DrawingOperations {
  create(toolId: string, points: readonly DrawingPoint[], settings?: AnalysisSettings): Drawing
  select(selection: DrawingSelection | undefined): void
  edit(drawingId: string, handleId: string, point: DrawingPoint): void
  setVisible(drawingId: string, visible: boolean): void
  setLocked(drawingId: string, locked: boolean): void
  updateSettings(drawingId: string, settings: AnalysisSettings): void
  delete(drawingId: string): void
  /** Serializes drawings to versioned plain-data records. */
  persist(drawings: readonly Drawing[]): readonly DrawingRecord[]
  /** Restores drawings from persisted records. */
  restore(records: readonly DrawingRecord[]): readonly Drawing[]
}
