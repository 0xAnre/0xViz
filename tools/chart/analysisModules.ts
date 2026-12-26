import type { DrawingTool, Indicator } from '../../contracts/index.ts'
import { cvdIndicator } from '../../indicators/cvd/cvd.ts'
import { emaIndicator } from '../../indicators/ema/ema.ts'
import { orderBookImbalanceIndicator } from '../../indicators/order-book-imbalance/orderBookImbalance.ts'
import { rollingVwapIndicator } from '../../indicators/rolling-vwap/rollingVwap.ts'
import { rollingVwapDistanceIndicator } from '../../indicators/rolling-vwap-distance/rollingVwapDistance.ts'
import { rsiIndicator } from '../../indicators/rsi/rsi.ts'
import { timeBasedVwap } from '../../indicators/time-based-vwap/timeBasedVwap.ts'
import type { ChartAnalysisModules } from './chartHost.ts'

/** Static registration table: analysis contracts register here without per-feature chart-host conditions. */
export const CHART_ANALYSIS_MODULES: ChartAnalysisModules = {
  indicators: [cvdIndicator, emaIndicator, orderBookImbalanceIndicator, rollingVwapIndicator, rollingVwapDistanceIndicator, rsiIndicator, timeBasedVwap] as readonly Indicator[],
  drawingTools: [] as readonly DrawingTool[],
}
