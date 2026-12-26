import type { DrawingTool, Indicator } from '../../contracts/index.ts'
import { cvdIndicator } from '../../indicators/cvd/cvd.ts'
import { emaIndicator } from '../../indicators/ema/ema.ts'
import { orderBookImbalanceIndicator } from '../../indicators/order-book-imbalance/orderBookImbalance.ts'
import { rollingVwapIndicator } from '../../indicators/rolling-vwap/rollingVwap.ts'
import { rollingVwapDistanceIndicator } from '../../indicators/rolling-vwap-distance/rollingVwapDistance.ts'
import { rsiIndicator } from '../../indicators/rsi/rsi.ts'
import { timeBasedVwap } from '../../indicators/time-based-vwap/timeBasedVwap.ts'
import { anchoredVwapTool } from '../drawings/anchored-vwap/index.ts'
import { fixedRangeVolumeProfileTool } from '../drawings/fixed-range-volume-profile/index.ts'
import { lineTool } from '../drawings/line/index.ts'
import { rectangleTool } from '../drawings/rectangle/index.ts'
import type { ChartAnalysisModules } from './chartHost.ts'
import { CHART_LAYER_MODULES } from './layerRuntime.ts'

/** Static registration table: analysis contracts register here without per-feature chart-host conditions. */
export const CHART_ANALYSIS_MODULES: ChartAnalysisModules = {
  indicators: [cvdIndicator, emaIndicator, orderBookImbalanceIndicator, rollingVwapIndicator, rollingVwapDistanceIndicator, rsiIndicator, timeBasedVwap] as readonly Indicator[],
  drawingTools: [lineTool, rectangleTool, anchoredVwapTool, fixedRangeVolumeProfileTool] as readonly DrawingTool[],
  layers: CHART_LAYER_MODULES,
}
