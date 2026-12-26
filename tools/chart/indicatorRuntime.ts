/** Shared chart indicator runtime: six native indicator-engine modules over shared data engines, plus the OBI stream helper. */
import type { AnalysisSettings, CandleSeriesEngine, Connector, Indicator, IndicatorOutput, Timeframe } from '../../contracts/index.ts'
import type { IndicatorEngine, IndicatorInputBinding, IndicatorSubscription, OrderBookEngine, TradesEngine } from '../../engine/index.ts'
import { createCandlesEngine, createIndicatorEngine, createOrderBookEngine, createTradesEngine } from '../../engine/index.ts'
import { connectorEngines, DEFAULT_CONNECTORS, type ConnectorEngineSet } from './connectorRuntime.ts'
import { cvdIndicator } from '../../indicators/cvd/cvd.ts'
import { emaIndicator } from '../../indicators/ema/ema.ts'
import { createOrderBookImbalanceStream, ORDER_BOOK_IMBALANCE_IDENTITY, orderBookImbalanceIndicator, type OrderBookImbalanceStream } from '../../indicators/order-book-imbalance/orderBookImbalance.ts'
import { rollingVwapIndicator } from '../../indicators/rolling-vwap/rollingVwap.ts'
import { rollingVwapDistanceIndicator } from '../../indicators/rolling-vwap-distance/rollingVwapDistance.ts'
import { rsiIndicator } from '../../indicators/rsi/rsi.ts'
import { timeBasedVwap } from '../../indicators/time-based-vwap/timeBasedVwap.ts'
import { indicatorDefaultSettings } from './chartHost.ts'

export type IndicatorLayerStatus = 'empty' | 'loading' | 'live' | 'no-data' | 'insufficient' | 'malformed' | 'error'
export const INDICATOR_STATUS_LABELS: Readonly<Record<IndicatorLayerStatus, string>> = { empty: 'Empty', loading: 'Loading', live: 'Live', 'no-data': 'No data', insufficient: 'Insufficient data', malformed: 'Malformed', error: 'Error' }
export const INDICATOR_STATUS_MESSAGES: Readonly<Record<IndicatorLayerStatus, string>> = {
  empty: 'Select Exchange, Symbol and Timeframe to load indicators.', loading: 'Loading indicator data…', live: '',
  'no-data': 'No indicator data has arrived yet.', insufficient: 'Waiting for enough history to fill the indicator window.',
  malformed: 'Indicator returned malformed output.', error: 'Indicator failed.',
}

/** Native IndicatorEngine modules; OBI is routed through the existing shared Order Book helper instead. */
export const CHART_ENGINE_INDICATORS: readonly Indicator[] = [emaIndicator, rsiIndicator, cvdIndicator, rollingVwapIndicator, rollingVwapDistanceIndicator, timeBasedVwap]
const CHART_INDICATOR_REGISTRY: ReadonlyMap<string, Indicator> = new Map([...CHART_ENGINE_INDICATORS, orderBookImbalanceIndicator].map((indicator) => [indicator.identity.id, indicator]))
const INERT_SUBSCRIPTION: IndicatorSubscription = { unsubscribe() {} }

export interface ChartIndicatorSelection { readonly connectorId: string; readonly instrument: string; readonly timeframe: Timeframe }
export interface ChartIndicatorRequest { readonly moduleId: string; readonly settings?: AnalysisSettings }
export interface ChartIndicatorRuntimeListener { onOutput(output: IndicatorOutput): void; onError?(error: unknown): void; onMalformed?(): void }
export interface ChartIndicatorRuntime {
  readonly candles: CandleSeriesEngine; readonly trades: TradesEngine; readonly orderBook: OrderBookEngine
  readonly indicators: readonly Indicator[]; readonly indicatorEngine: IndicatorEngine; readonly obiStream: OrderBookImbalanceStream
  subscribe(request: ChartIndicatorRequest, selection: ChartIndicatorSelection, listener: ChartIndicatorRuntimeListener): IndicatorSubscription
}
export interface ChartIndicatorRuntimeOptions { readonly indicators?: readonly Indicator[]; readonly engines?: Partial<ConnectorEngineSet> }

/** Validates series keys, finite sorted points and every declared output before chart delivery. */
export function isValidIndicatorOutput(indicator: Indicator, output: IndicatorOutput): boolean {
  if (!output || !Array.isArray(output.series)) return false
  const declared = new Set(indicator.outputs.map((descriptor) => descriptor.key)), seen = new Set<string>()
  for (const series of output.series) {
    if (!series || !declared.has(series.key) || seen.has(series.key) || !Array.isArray(series.points)) return false
    seen.add(series.key)
    let previous = -Infinity
    for (const point of series.points) {
      if (!point || typeof point.time !== 'number' || !Number.isFinite(point.time) || typeof point.value !== 'number' || !Number.isFinite(point.value) || point.time < previous) return false
      previous = point.time
    }
  }
  return output.series.length === declared.size
}
export function indicatorRequiresWarmup(indicator: Indicator, registry: ReadonlyMap<string, Indicator> = CHART_INDICATOR_REGISTRY): boolean {
  if (indicator.parameters.some((parameter) => parameter.key === 'period' && parameter.type === 'number' && parameter.defaultValue > 1)) return true
  return indicator.inputs.some((input) => { if (input.source !== 'indicator') return false; const upstream = registry.get(input.moduleId); return upstream ? indicatorRequiresWarmup(upstream, registry) : false })
}
export function classifyIndicatorOutput(indicator: Indicator, output: IndicatorOutput, registry: ReadonlyMap<string, Indicator> = CHART_INDICATOR_REGISTRY): 'live' | 'insufficient' | 'no-data' {
  return output.series.some((series) => series.points.length > 0) ? 'live' : indicatorRequiresWarmup(indicator, registry) ? 'insufficient' : 'no-data'
}
function indicatorParameters(indicator: Indicator, settings: AnalysisSettings = {}): AnalysisSettings {
  const resolved: Record<string, string | number | boolean> = { ...indicatorDefaultSettings(indicator) }
  for (const parameter of indicator.parameters) { const value = settings[parameter.key]; if (value !== undefined) resolved[parameter.key] = value }
  return resolved
}
function indicatorBindings(indicator: Indicator, selection: ChartIndicatorSelection, registry: ReadonlyMap<string, Indicator>): Readonly<Record<string, IndicatorInputBinding>> {
  const bindings: Record<string, IndicatorInputBinding> = {}
  for (const input of indicator.inputs) {
    if (input.source === 'data') {
      const binding = { source: 'data' as const, selection: { connectorId: selection.connectorId, dataType: input.dataType, instrument: selection.instrument } }
      bindings[input.key] = input.dataType === 'candles' ? { ...binding, timeframe: selection.timeframe } : binding
    } else {
      const upstream = registry.get(input.moduleId)
      if (!upstream) throw new Error(`Upstream indicator "${input.moduleId}" is not installed.`)
      bindings[input.key] = { source: 'indicator', parameters: indicatorParameters(upstream), inputs: indicatorBindings(upstream, selection, registry) }
    }
  }
  return bindings
}

/** Creates a runtime over injected Connectors; matching requests share calculations and upstream subscriptions. */
export function createChartIndicatorRuntime(connectors: readonly Connector[], options: ChartIndicatorRuntimeOptions = {}): ChartIndicatorRuntime {
  const candles = options.engines?.candles ?? createCandlesEngine(connectors), trades = options.engines?.trades ?? createTradesEngine(connectors), orderBook = options.engines?.orderBook ?? createOrderBookEngine(connectors)
  const indicators = options.indicators ?? CHART_ENGINE_INDICATORS
  const registry = new Map<string, Indicator>([...CHART_INDICATOR_REGISTRY.values(), ...indicators].map((indicator) => [indicator.identity.id, indicator]))
  const indicatorEngine = createIndicatorEngine(indicators, { candles, trades })
  const obiStream = createOrderBookImbalanceStream(orderBook)
  const deliver = (indicator: Indicator, output: IndicatorOutput, listener: ChartIndicatorRuntimeListener): void => {
    if (isValidIndicatorOutput(indicator, output)) listener.onOutput(output)
    else listener.onMalformed?.()
  }
  const subscribe = (request: ChartIndicatorRequest, selection: ChartIndicatorSelection, listener: ChartIndicatorRuntimeListener): IndicatorSubscription => {
    if (request.moduleId === ORDER_BOOK_IMBALANCE_IDENTITY.id) {
      return obiStream.subscribe({ connectorId: selection.connectorId, instrument: selection.instrument, parameters: indicatorParameters(orderBookImbalanceIndicator, request.settings) }, {
        onOutput: (output) => deliver(orderBookImbalanceIndicator, output, listener), onError: (error) => listener.onError?.(error),
      })
    }
    const indicator = registry.get(request.moduleId)
    if (!indicator) { listener.onError?.(new Error(`Unknown indicator "${request.moduleId}".`)); return INERT_SUBSCRIPTION }
    try {
      const parameters = indicatorParameters(indicator, request.settings), inputs = indicatorBindings(indicator, selection, registry)
      return indicatorEngine.subscribeIndicator({ moduleId: indicator.identity.id, parameters, inputs }, {
        onOutput: (output) => deliver(indicator, output, listener), onError: (error) => listener.onError?.(error),
      })
    } catch (error) { listener.onError?.(error); return INERT_SUBSCRIPTION }
  }
  return { candles, trades, orderBook, indicators, indicatorEngine, obiStream, subscribe }
}

/** One shared runtime per browser page over Binance USD-M, Hyperliquid and Lighter; the lazy-CCXT connectors open no exchange connection until subscribed. */
export const chartIndicatorRuntime = createChartIndicatorRuntime(DEFAULT_CONNECTORS, { engines: connectorEngines })
