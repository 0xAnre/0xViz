import type { AnalysisPoint, AnalysisSeries, AnalysisSeriesDescriptor, AnalysisSettings, ChartPlacement } from './analysis.ts'
import type { Candle } from './candles.ts'
import type { DataType, ModuleIdentity } from './module.ts'
import type { Trade } from './trades.ts'

/** One normalized value delivered to an indicator calculation. */
export type IndicatorValue = Candle | Trade | AnalysisPoint

/** Indicator parameters for one instance. */
export type IndicatorParameters = AnalysisSettings

/** Declared indicator input: raw data fields or another indicator's output. */
export type IndicatorInput =
  | {
      readonly key: string
      readonly source: 'data'
      readonly dataType: DataType
      /** Fields consumed, e.g. ['close'] or ['price', 'quantity', 'side']. */
      readonly fields: readonly string[]
    }
  | {
      readonly key: string
      readonly source: 'indicator'
      /** Upstream indicator module ID and output series keys consumed, e.g. ['value']. */
      readonly moduleId: string
      readonly fields: readonly string[]
    }

/** One user-adjustable parameter with its default and UI domain. */
export type IndicatorParameterDefinition =
  | { readonly key: string; readonly label: string; readonly type: 'number'; readonly defaultValue: number; readonly min?: number; readonly max?: number }
  | { readonly key: string; readonly label: string; readonly type: 'boolean'; readonly defaultValue: boolean }
  | { readonly key: string; readonly label: string; readonly type: 'select'; readonly defaultValue: string; readonly options: readonly string[] }

/** One concrete output state after initialize or an update. */
export interface IndicatorOutput { readonly series: readonly AnalysisSeries[] }

/** Calculation hooks: seed from history, then advance one input at a time. */
export interface IndicatorCalculation {
  initialize(history: Readonly<Record<string, readonly IndicatorValue[]>>): IndicatorOutput
  update(inputKey: string, value: IndicatorValue): IndicatorOutput
}

/** Indicator contract: identity, inputs, parameters, calculation hooks, output and placement. */
export interface Indicator {
  readonly identity: ModuleIdentity
  readonly inputs: readonly IndicatorInput[]
  readonly parameters: readonly IndicatorParameterDefinition[]
  readonly outputs: readonly AnalysisSeriesDescriptor[]
  /** Default chart placement metadata used by the chart host and menus. */
  readonly placement: ChartPlacement
  /** Creates independent calculation state for one parameter set. */
  createCalculation(parameters: IndicatorParameters): IndicatorCalculation
}
