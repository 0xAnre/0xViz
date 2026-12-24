import type { DataSelection } from './module.ts'

/** JSON-serializable settings/parameters shared by indicators, layers and drawings. */
export type AnalysisSettings = Readonly<Record<string, string | number | boolean>>

/** Chart placement: overlay shares the candle price pane; pane has its own vertical scale. */
export type ChartPlacement = 'overlay' | 'pane'

/** Rendering form of one numeric analysis series. */
export type AnalysisSeriesKind = 'line' | 'area' | 'histogram'

/** One timestamped numeric point; time is UTC milliseconds. */
export interface AnalysisPoint { readonly time: number; readonly value: number }

/** Declaration of one named numeric series emitted by an indicator or layer. */
export interface AnalysisSeriesDescriptor { readonly key: string; readonly label: string; readonly kind: AnalysisSeriesKind }

/** Runtime values for one declared series, sorted ascending by time. */
export interface AnalysisSeries { readonly key: string; readonly points: readonly AnalysisPoint[] }

/** One chart layer attachment: module placement, settings, visibility and optional source. */
export interface LayerAttachment {
  readonly id: string
  readonly moduleId: string
  readonly placement: ChartPlacement
  readonly settings: AnalysisSettings
  readonly visible: boolean
  /** Relative pane order; lower values render above higher values. */
  readonly paneOrder?: number
  /** Independent source for a layer that does not share the chart candle source. */
  readonly source?: DataSelection
}

/** Deterministic reference dataset and comparison field used to validate an indicator. */
export interface ReferenceDataset {
  readonly id: string
  /** Reference implementation/tool and version producing expected values. */
  readonly reference: string
  readonly sampleCount: number
  readonly field: string
}

/** Numeric tolerance: |actual - expected| <= absolute + relative * |expected|. */
export interface NumericTolerance { readonly absolute: number; readonly relative: number }

/** Recorded validation evidence for one indicator module against a reference dataset. */
export interface ValidationRecord {
  readonly moduleId: string
  readonly version: string
  readonly parameters: AnalysisSettings
  readonly dataset: ReferenceDataset
  readonly tolerance: NumericTolerance
  /** Warm-up length: first output index at which a value is valid. */
  readonly firstValidIndex: number
  readonly comparedCount: number
  readonly maxAbsoluteError: number
  readonly passed: boolean
}
