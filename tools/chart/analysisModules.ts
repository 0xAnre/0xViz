import type { DrawingTool, Indicator } from '../../contracts/index.ts'
import type { ChartAnalysisModules } from './chartHost.ts'

/** Static registration table: analysis contracts register here without per-feature chart-host conditions. */
export const CHART_ANALYSIS_MODULES: ChartAnalysisModules = { indicators: [] as readonly Indicator[], drawingTools: [] as readonly DrawingTool[] }
