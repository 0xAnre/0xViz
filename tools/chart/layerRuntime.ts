/** Shared chart layer runtime: per-chart sessions over shared Liquidations, Price Levels and Account Fills engines. */
import type { AnalysisSeries, AnalysisSeriesDescriptor, ChartPlacement, LayerAttachment, ModuleMetadata, PriceLevel, PriceLevelsSnapshot, Timeframe } from '../../contracts/index.ts'
import { ACCOUNT_FILLS_INSTRUMENT } from '../../contracts/index.ts'
import type { LiquidationsEngine, PriceLevelsEngine } from '../../engine/index.ts'
import { createLiquidationsEngine, createPriceLevelsEngine } from '../../engine/index.ts'
import { createAccountFillsEngine, type AccountFillsEngine } from '../../engine/accountFillsEngine.ts'
import { createBinanceUsdmConnector } from '../../connectors/binance/connector.ts'
import { createHyperliquidConnector, type HyperliquidAccountFillsExchange } from '../../connectors/hyperliquid/connector.ts'
import { createLighterConnector, type LighterAccountFillsExchange, type LighterMarketExchange } from '../../connectors/lighter/connector.ts'
import { createMarketLensConnector } from '../../connectors/marketlens/connector.ts'
import { createCcxtLazyLoader } from '../../connectors/shared/ccxtLoader.ts'
import { loadWalletSelection, type TrackedWalletSelection } from '../../workspace/wallets/index.ts'
import { TIMEFRAME_MS, type CandleOpenTime } from '../layers/liquidations/aggregation.ts'
import { DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS, liquidationMarkerColor, liquidationMarkerShape, type LiquidationEventMark } from '../layers/liquidations/eventMarks.ts'
import {
  AGGREGATED_LIQUIDATIONS_ID, AGGREGATED_LIQUIDATIONS_NAME, LIQUIDATION_DESCRIPTORS, LIQUIDATION_EVENT_MARKS_ID, LIQUIDATION_EVENT_MARKS_NAME,
  createLiquidationLayers, liquidationAnalysisColors,
  type LiquidationLayerState, type LiquidationLayersController,
} from '../layers/liquidations/layers.ts'
import {
  LIQUIDATION_LEVELS_ID, LIQUIDATION_LEVELS_NAME, PRICE_LEVELS_LAYERS, STOP_LOSS_LEVELS_ID, STOP_LOSS_LEVELS_NAME, TAKE_PROFIT_LEVELS_ID, TAKE_PROFIT_LEVELS_NAME,
  createPriceLevelsLayers, isValidPriceLevel, priceLevelsAnalysisColors,
  type PriceLevelsLayerState, type PriceLevelsLayersController,
} from '../layers/price-levels/layers.ts'
import {
  POSITION_MARKERS_ID, POSITION_MARKERS_NAME, createPositionMarkersLayers, positionMarkerColor, positionMarkerShape,
  type PositionMarker, type PositionMarkersController, type PositionMarkersLayerState,
} from '../layers/position-markers/layers.ts'
import type { ChartLayerModule, ChartLayerSeries, ChartMarker } from './chartHost.ts'

export type ChartLayerFamily = 'liquidations' | 'price-levels' | 'position-markers'
/** Static chart layer registration matching module metadata order. */
export interface ChartLayerDefinition extends ChartLayerModule {
  readonly moduleId: string
  readonly family: ChartLayerFamily
  readonly placement: ChartPlacement
}
export const CHART_LAYER_MODULES: readonly ChartLayerDefinition[] = [
  { identity: { id: AGGREGATED_LIQUIDATIONS_ID, displayName: AGGREGATED_LIQUIDATIONS_NAME, version: '0.1.0', author: '0xViz' }, moduleId: AGGREGATED_LIQUIDATIONS_ID, family: 'liquidations', placement: 'pane' },
  { identity: { id: LIQUIDATION_EVENT_MARKS_ID, displayName: LIQUIDATION_EVENT_MARKS_NAME, version: '0.1.0', author: '0xViz' }, moduleId: LIQUIDATION_EVENT_MARKS_ID, family: 'liquidations', placement: 'overlay' },
  { identity: { id: LIQUIDATION_LEVELS_ID, displayName: LIQUIDATION_LEVELS_NAME, version: '0.1.0', author: '0xViz' }, moduleId: LIQUIDATION_LEVELS_ID, family: 'price-levels', placement: 'overlay' },
  { identity: { id: STOP_LOSS_LEVELS_ID, displayName: STOP_LOSS_LEVELS_NAME, version: '0.1.0', author: '0xViz' }, moduleId: STOP_LOSS_LEVELS_ID, family: 'price-levels', placement: 'overlay' },
  { identity: { id: TAKE_PROFIT_LEVELS_ID, displayName: TAKE_PROFIT_LEVELS_NAME, version: '0.1.0', author: '0xViz' }, moduleId: TAKE_PROFIT_LEVELS_ID, family: 'price-levels', placement: 'overlay' },
  { identity: { id: POSITION_MARKERS_ID, displayName: POSITION_MARKERS_NAME, version: '0.1.0', author: '0xViz' }, moduleId: POSITION_MARKERS_ID, family: 'position-markers', placement: 'overlay' },
]
const definitions = new Map(CHART_LAYER_MODULES.map((definition) => [definition.moduleId, definition]))
export const CHART_LAYER_IDS: readonly string[] = CHART_LAYER_MODULES.map((definition) => definition.moduleId)
export const chartLayerDefinition = (moduleId: string): ChartLayerDefinition | undefined => definitions.get(moduleId)
export const isChartLayerModule = (moduleId: string): boolean => definitions.has(moduleId)
export const timeframeIntervalMs = (timeframe: Timeframe): number => TIMEFRAME_MS[timeframe]

export type ChartLayerState = LiquidationLayerState | PriceLevelsLayerState | PositionMarkersLayerState
export const LAYER_STATUS_LABELS: Readonly<Record<ChartLayerState, string>> = { idle: 'Idle', loading: 'Loading', live: 'Live', error: 'Error', unavailable: 'Unavailable' }
export interface ChartLayerSource { readonly connectorId: string; readonly instrument: string }
export const DEFAULT_LIQUIDATIONS_SOURCE: ChartLayerSource = { connectorId: 'binance-usdm', instrument: 'BTCUSDT' }
export const DEFAULT_PRICE_LEVELS_SOURCE: ChartLayerSource = { connectorId: 'marketlens', instrument: 'BTC' }
export const DEFAULT_LAYER_THEME = { long: '#d4d4d8', short: '#f87171' } as const
export interface ChartLayerTheme { readonly long: string; readonly short: string }

/** Metadata-driven source options for the layer source controls. */
export interface LayerSourceOption { readonly connectorId: string; readonly instrument: string; readonly label: string }
export function liquidationSourceOptions(metadata: readonly ModuleMetadata[], instrument = DEFAULT_LIQUIDATIONS_SOURCE.instrument): readonly LayerSourceOption[] {
  const options: LayerSourceOption[] = []
  for (const record of metadata) {
    if (record.type !== 'connector') continue
    const capability = (record.extendedCapabilities ?? []).find((candidate) => candidate.dataType === 'liquidations')
    if (!capability || capability.instruments.length === 0) continue
    options.push({ connectorId: record.id, instrument: capability.instruments.includes(instrument) ? instrument : capability.instruments[0], label: record.displayName })
  }
  return options
}
export function priceLevelsSourceOptions(metadata: readonly ModuleMetadata[], instrument = DEFAULT_PRICE_LEVELS_SOURCE.instrument): readonly LayerSourceOption[] {
  const options: LayerSourceOption[] = []
  for (const record of metadata) {
    if (record.type !== 'connector') continue
    const capability = (record.extendedCapabilities ?? []).find((candidate) => candidate.dataType === 'priceLevels')
    if (!capability || capability.instruments.length === 0) continue
    options.push({ connectorId: record.id, instrument: capability.instruments.includes(instrument) ? instrument : capability.instruments[0], label: record.displayName })
  }
  return options
}

/** Creates one chart layer attachment with its module defaults; each layer ID attaches at most once per chart. */
export function createChartLayerAttachment(layers: readonly ChartLayerSeries[], moduleId: string): ChartLayerSeries | undefined {
  const definition = chartLayerDefinition(moduleId)
  if (!definition || layers.some((layer) => layer.attachment.id === moduleId || layer.attachment.moduleId === moduleId)) return undefined
  const paneOrder = layers.reduce((max, layer) => layer.attachment.placement === 'pane' ? Math.max(max, layer.attachment.paneOrder ?? 0) : max, 0) + 1
  const settings = moduleId === LIQUIDATION_EVENT_MARKS_ID ? { ...DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS } : {}
  const attachment: LayerAttachment = { id: moduleId, moduleId, placement: definition.placement, settings, visible: true, ...(definition.placement === 'pane' ? { paneOrder } : {}) }
  if (moduleId === AGGREGATED_LIQUIDATIONS_ID) return { attachment, descriptors: LIQUIDATION_DESCRIPTORS, series: LIQUIDATION_DESCRIPTORS.map((descriptor) => ({ key: descriptor.key, points: [] })) }
  if (moduleId === LIQUIDATION_EVENT_MARKS_ID || moduleId === POSITION_MARKERS_ID) return { attachment, descriptors: [], series: [], markers: [] }
  return { attachment, descriptors: [], series: [] }
}

/** Per-layer semantic series palettes: long/short layer slots use the --long/--short tokens while indicators keep the chart palette. */
export interface ChartLayerAnalysisColors {
  readonly series: readonly string[]; readonly paneSeparator: string; readonly paneSeparatorHover: string; readonly lineWidth?: number
  readonly layers: Readonly<Record<string, readonly string[]>>
}
export function chartLayerAnalysisColors(colors: ChartLayerTheme & { readonly series: readonly string[]; readonly paneSeparator: string; readonly paneSeparatorHover: string; readonly lineWidth?: number }): ChartLayerAnalysisColors {
  const liquidation = liquidationAnalysisColors(colors), levels = priceLevelsAnalysisColors(colors)
  return {
    series: colors.series, paneSeparator: colors.paneSeparator, paneSeparatorHover: colors.paneSeparatorHover, ...(colors.lineWidth === undefined ? {} : { lineWidth: colors.lineWidth }),
    layers: {
      [AGGREGATED_LIQUIDATIONS_ID]: liquidation.series, [LIQUIDATION_LEVELS_ID]: levels.series,
      [STOP_LOSS_LEVELS_ID]: levels.series, [TAKE_PROFIT_LEVELS_ID]: levels.series,
    },
  }
}

export interface ChartLayerEngineSet { readonly liquidations: LiquidationsEngine; readonly priceLevels: PriceLevelsEngine; readonly accountFills: AccountFillsEngine }
/** Connector close() is the hard stop; suppressing async unWatch sends avoids racing a closed socket during layer teardown. */
export function quietExchange<T extends object>(exchange: T, suppressed: readonly string[]): T {
  return new Proxy(exchange, {
    get(target, property, receiver) {
      if (typeof property === 'string' && suppressed.includes(property)) return undefined
      const value = Reflect.get(target, property, receiver)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}
const quietHyperliquidAccountFills = (address: string): Promise<HyperliquidAccountFillsExchange> =>
  createCcxtLazyLoader<HyperliquidAccountFillsExchange>(() => import('ccxt/pro/hyperliquid.js'), { walletAddress: address, enableRateLimit: true }).create()
    .then((exchange) => quietExchange(exchange, ['unWatchMyTrades']))
const quietLighterAccountFills = (address: string): Promise<LighterAccountFillsExchange> =>
  createCcxtLazyLoader<LighterAccountFillsExchange>(() => import('ccxt/pro/lighter.js'), { walletAddress: address, enableRateLimit: true }).create()
    .then((exchange) => quietExchange(exchange, ['unWatchMyTrades']))
const quietLighterMarket = (): Promise<LighterMarketExchange> =>
  createCcxtLazyLoader<LighterMarketExchange>(() => import('ccxt/pro/lighter.js'), { enableRateLimit: true }).create()
    .then((exchange) => quietExchange(exchange, ['unWatchLiquidations', 'unWatchTrades']))
/** Per-side cap for chart rendering: real MarketLens books hold tens of thousands of levels, so the adapter keeps the largest positions per side. */
export const MAX_PRICE_LEVELS_PER_SIDE = 8
export function capPriceLevelsSnapshot(snapshot: PriceLevelsSnapshot, maxPerSide = MAX_PRICE_LEVELS_PER_SIDE): PriceLevelsSnapshot {
  if (!snapshot || !Array.isArray(snapshot.levels) || snapshot.levels.length <= maxPerSide * 2) return snapshot
  const valid = snapshot.levels.filter((level) => isValidPriceLevel(level))
  if (valid.length <= maxPerSide * 2) return snapshot
  const byQuantity = (left: PriceLevel, right: PriceLevel): number => right.quantity - left.quantity || left.price - right.price || left.timestamp - right.timestamp
  const long = valid.filter((level) => level.side === 'long').sort(byQuantity).slice(0, maxPerSide)
  const short = valid.filter((level) => level.side === 'short').sort(byQuantity).slice(0, maxPerSide)
  return { ...snapshot, levels: [...long, ...short] }
}
function capPriceLevelsEngine(engine: PriceLevelsEngine, maxPerSide = MAX_PRICE_LEVELS_PER_SIDE): PriceLevelsEngine {
  return {
    subscribePriceLevels(request, listener) {
      return engine.subscribePriceLevels(request, {
        onPriceLevels: (snapshot) => listener.onPriceLevels(capPriceLevelsSnapshot(snapshot, maxPerSide)),
        ...(listener.onError === undefined ? {} : { onError: (error: unknown) => listener.onError?.(error) }),
      })
    },
  }
}
/** Default shipped engines over the existing lazy Binance, Lighter, Hyperliquid and MarketLens connectors. */
export function createDefaultChartLayerEngines(): ChartLayerEngineSet {
  const lighter = createLighterConnector({ createExchange: quietLighterAccountFills, createMarketExchange: quietLighterMarket })
  return {
    liquidations: createLiquidationsEngine([createBinanceUsdmConnector(), lighter]),
    priceLevels: createPriceLevelsEngine([createMarketLensConnector()]),
    accountFills: createAccountFillsEngine([createHyperliquidConnector({ createExchange: quietHyperliquidAccountFills }), lighter]),
  }
}

export interface ChartLayerStatusView {
  readonly id: string; readonly label: string; readonly source: string; readonly status: ChartLayerState
  readonly statusLabel: string; readonly message: string; readonly detail: string
}
export interface ChartLayerFrame {
  readonly descriptors: readonly AnalysisSeriesDescriptor[]; readonly series: readonly AnalysisSeries[]
  readonly markers?: readonly ChartMarker[]
}
export interface ChartLayerSessionSnapshot {
  readonly frames: Readonly<Record<string, ChartLayerFrame>>
  readonly statuses: Readonly<Record<string, ChartLayerStatusView>>
  readonly sources: Readonly<Record<'liquidations' | 'price-levels', ChartLayerSource>>
  readonly wallet: TrackedWalletSelection | null
}
export interface ChartLayerSyncInput {
  readonly activeLayerIds: readonly string[]; readonly selectionReady: boolean; readonly intervalMs?: number
  readonly visibility?: Readonly<Record<string, boolean>>
}
export interface ChartLayerSessionOptions {
  readonly liquidationsSource?: ChartLayerSource; readonly priceLevelsSource?: ChartLayerSource
  readonly colors?: ChartLayerTheme; readonly candles?: readonly CandleOpenTime[]; readonly intervalMs?: number
  readonly wallet?: TrackedWalletSelection | null
  /** Saved Liquidation Event Marks settings; the chart attachment defaults apply when absent. */
  readonly eventMarksSettings?: unknown
}
export interface ChartLayerSession {
  snapshot(): ChartLayerSessionSnapshot
  subscribe(listener: (snapshot: ChartLayerSessionSnapshot) => void): () => void
  sync(input: ChartLayerSyncInput): void
  setCandles(candles: readonly CandleOpenTime[]): void
  setIntervalMs(intervalMs: number | undefined): void
  setLayerVisible(layerId: string, visible: boolean): void
  setLiquidationsSource(source: ChartLayerSource): void
  setPriceLevelsSource(source: ChartLayerSource): void
  setColors(colors: ChartLayerTheme): void
  setWallet(selection: TrackedWalletSelection | null): void
  wallet(): TrackedWalletSelection | null
  dispose(): void
}
export interface ChartLayerRuntimeOptions { readonly engines?: ChartLayerEngineSet; readonly wallet?: TrackedWalletSelection | null }
export interface ChartLayerRuntime {
  readonly engines: ChartLayerEngineSet
  createSession(options?: ChartLayerSessionOptions): ChartLayerSession
  wallet(): TrackedWalletSelection | null
  setWallet(selection: TrackedWalletSelection | null): void
  subscribeWallet(listener: (selection: TrackedWalletSelection | null) => void): () => void
}

/** Creates a layer runtime over injected engines and shared tracked-wallet selection; matching charts share engine streams. */
export function createChartLayerRuntime(options: ChartLayerRuntimeOptions = {}): ChartLayerRuntime {
  const engines = options.engines ?? createDefaultChartLayerEngines()
  const walletListeners = new Set<(selection: TrackedWalletSelection | null) => void>()
  let wallet: TrackedWalletSelection | null = options.wallet === undefined ? loadWalletSelection() : options.wallet
  const runtime: ChartLayerRuntime = {
    engines,
    wallet: () => wallet,
    setWallet(selection) {
      if (selection === null && wallet === null) return
      if (selection !== null && wallet !== null && selection.venue === wallet.venue && selection.address === wallet.address) return
      wallet = selection
      for (const listener of [...walletListeners]) { try { listener(wallet) } catch { /* wallet subscribers stay isolated */ } }
    },
    subscribeWallet(listener) { walletListeners.add(listener); return () => { walletListeners.delete(listener) } },
    createSession(sessionOptions) { return createChartLayerSession(runtime, sessionOptions ?? {}) },
  }
  return runtime
}

const sourceText = (...parts: readonly (string | undefined)[]): string => parts.filter((part) => part !== undefined && part !== '').join(' · ')
const liquidationChartMarkers = (marks: readonly LiquidationEventMark[], theme: ChartLayerTheme): ChartMarker[] => marks.map((mark) => ({
  time: mark.time, price: mark.price, position: 'atPriceMiddle', shape: liquidationMarkerShape(mark.side), color: liquidationMarkerColor(mark.side, theme), size: mark.size,
}))
const positionChartMarkers = (marks: readonly PositionMarker[], theme: ChartLayerTheme): ChartMarker[] => marks.map((mark) => ({
  time: mark.time, price: mark.price, position: 'atPriceMiddle', shape: positionMarkerShape(mark.side), color: positionMarkerColor(mark.side, theme), size: 1,
}))
const emptyFrame = (moduleId: string): ChartLayerFrame => {
  if (moduleId === AGGREGATED_LIQUIDATIONS_ID) return { descriptors: LIQUIDATION_DESCRIPTORS, series: LIQUIDATION_DESCRIPTORS.map((descriptor) => ({ key: descriptor.key, points: [] })) }
  if (moduleId === LIQUIDATION_EVENT_MARKS_ID || moduleId === POSITION_MARKERS_ID) return { descriptors: [], series: [], markers: [] }
  return { descriptors: [], series: [] }
}

function createChartLayerSession(runtime: ChartLayerRuntime, options: ChartLayerSessionOptions): ChartLayerSession {
  const { engines } = runtime
  const listeners = new Set<(snapshot: ChartLayerSessionSnapshot) => void>()
  let disposed = false, publishingSuppressed = false
  let activeSet = new Set<string>()
  let selectionReady = false
  let intervalMs = options.intervalMs
  let candles: readonly CandleOpenTime[] = [...(options.candles ?? [])], candlesVersion = 0
  let visibility: Readonly<Record<string, boolean>> = {}
  let liquidationSource = options.liquidationsSource ?? DEFAULT_LIQUIDATIONS_SOURCE
  let priceLevelsSource = options.priceLevelsSource ?? DEFAULT_PRICE_LEVELS_SOURCE
  let colors = options.colors ?? DEFAULT_LAYER_THEME
  let wallet: TrackedWalletSelection | null = options.wallet === undefined ? runtime.wallet() : options.wallet
  let liquidationController: LiquidationLayersController | undefined, liquidationUnsub: (() => void) | undefined, liquidationSignature = '', liquidationInterval = 0, liquidationCandlesVersion = 0
  let priceLevelsController: PriceLevelsLayersController | undefined, priceLevelsUnsub: (() => void) | undefined, priceLevelsSignature = '', priceLevelsCandlesVersion = 0, priceLevelsVisibilityKey = ''
  let positionController: PositionMarkersController | undefined, positionUnsub: (() => void) | undefined, positionInterval = 0, positionCandlesVersion = 0, positionVisibility = true

  const normalizeInterval = (value: number | undefined): number => value !== undefined && Number.isFinite(value) && value > 0 ? value : 0
  const buildSnapshot = (): ChartLayerSessionSnapshot => {
    const frames: Record<string, ChartLayerFrame> = {}, statuses: Record<string, ChartLayerStatusView> = {}
    const activeDefinitions = CHART_LAYER_MODULES.filter((definition) => activeSet.has(definition.moduleId))
    const pushFallback = (definition: ChartLayerDefinition, message: string) => {
      if (!frames[definition.moduleId]) frames[definition.moduleId] = emptyFrame(definition.moduleId)
      if (statuses[definition.moduleId]) return
      const source = definition.family === 'liquidations'
        ? sourceText(liquidationSource.connectorId, 'liquidations', liquidationSource.instrument)
        : definition.family === 'price-levels'
          ? sourceText(priceLevelsSource.connectorId, 'priceLevels', priceLevelsSource.instrument, definition.moduleId === LIQUIDATION_LEVELS_ID ? 'liquidation' : definition.moduleId === STOP_LOSS_LEVELS_ID ? 'stop-loss' : 'take-profit')
          : sourceText('accountFills', ACCOUNT_FILLS_INSTRUMENT, wallet?.venue, wallet?.address)
      statuses[definition.moduleId] = { id: definition.moduleId, label: definition.identity.displayName, source, status: 'idle', statusLabel: LAYER_STATUS_LABELS.idle, message, detail: '' }
    }
    if (!selectionReady) {
      for (const definition of activeDefinitions) pushFallback(definition, 'Select Exchange, Symbol and Timeframe to load layers.')
      return { frames, statuses, sources: { liquidations: liquidationSource, 'price-levels': priceLevelsSource }, wallet }
    }
    if (liquidationController && (activeSet.has(AGGREGATED_LIQUIDATIONS_ID) || activeSet.has(LIQUIDATION_EVENT_MARKS_ID))) {
      const snapshot = liquidationController.snapshot()
      if (activeSet.has(AGGREGATED_LIQUIDATIONS_ID)) {
        frames[AGGREGATED_LIQUIDATIONS_ID] = { descriptors: snapshot.aggregated.descriptors, series: snapshot.aggregated.series }
        const status = snapshot.statuses[0], definition = definitions.get(AGGREGATED_LIQUIDATIONS_ID)!
        statuses[AGGREGATED_LIQUIDATIONS_ID] = {
          id: AGGREGATED_LIQUIDATIONS_ID, label: definition.identity.displayName, source: sourceText(status.source.connectorId, status.source.dataType, status.source.instrument),
          status: status.status, statusLabel: LAYER_STATUS_LABELS[status.status], message: status.message ?? '', detail: `events ${status.eventCount} · points ${status.pointCount} · skipped ${status.skippedCount}`,
        }
      }
      if (activeSet.has(LIQUIDATION_EVENT_MARKS_ID)) {
        frames[LIQUIDATION_EVENT_MARKS_ID] = { descriptors: [], series: [], markers: liquidationChartMarkers(snapshot.eventMarks.marks, colors) }
        const status = snapshot.statuses[1], definition = definitions.get(LIQUIDATION_EVENT_MARKS_ID)!
        statuses[LIQUIDATION_EVENT_MARKS_ID] = {
          id: LIQUIDATION_EVENT_MARKS_ID, label: definition.identity.displayName, source: sourceText(status.source.connectorId, status.source.dataType, status.source.instrument),
          status: status.status, statusLabel: LAYER_STATUS_LABELS[status.status], message: status.message ?? '', detail: `events ${status.eventCount} · markers ${status.pointCount} · skipped ${status.skippedCount}`,
        }
      }
    }
    if (priceLevelsController) {
      const snapshot = priceLevelsController.snapshot()
      for (const layer of PRICE_LEVELS_LAYERS.filter((candidate) => activeSet.has(candidate.id))) {
        const layerSnapshot = snapshot.layers.find((candidate) => candidate.attachment.id === layer.id), status = snapshot.statuses.find((candidate) => candidate.id === layer.id)
        const definition = definitions.get(layer.id)!
        frames[layer.id] = { descriptors: layerSnapshot?.descriptors ?? [], series: layerSnapshot?.series ?? [] }
        if (status) statuses[layer.id] = {
          id: layer.id, label: definition.identity.displayName, source: sourceText(status.source.connectorId, status.source.dataType, status.source.instrument, status.source.profile),
          status: status.status, statusLabel: LAYER_STATUS_LABELS[status.status], message: status.message ?? '',
          detail: `levels ${status.levelCount} · long ${status.longCount} · short ${status.shortCount} · points ${status.pointCount} · skipped ${status.skippedCount}`,
        }
      }
    }
    if (positionController && activeSet.has(POSITION_MARKERS_ID)) {
      const snapshot = positionController.snapshot(), status = snapshot.status, definition = definitions.get(POSITION_MARKERS_ID)!
      frames[POSITION_MARKERS_ID] = { descriptors: [], series: [], markers: positionChartMarkers(snapshot.layer.marks, colors) }
      statuses[POSITION_MARKERS_ID] = {
        id: POSITION_MARKERS_ID, label: definition.identity.displayName, source: sourceText(status.source.connectorId, status.source.dataType, status.source.instrument, status.source.address),
        status: status.status, statusLabel: LAYER_STATUS_LABELS[status.status], message: status.message ?? '',
        detail: `fills ${status.fillCount} · markers ${status.markerCount} · buy ${status.buyCount} · sell ${status.sellCount} · skipped ${status.skippedCount}`,
      }
    }
    for (const definition of activeDefinitions) pushFallback(definition, 'Waiting for layer data…')
    return { frames, statuses, sources: { liquidations: liquidationSource, 'price-levels': priceLevelsSource }, wallet }
  }
  let current = buildSnapshot()
  const publish = (): void => {
    if (disposed) return
    current = buildSnapshot()
    for (const listener of [...listeners]) { try { listener(current) } catch { /* subscriber failures stay isolated */ } }
  }
  const disposeLiquidations = (): void => {
    const controller = liquidationController; liquidationController = undefined; liquidationSignature = ''; liquidationInterval = 0; liquidationCandlesVersion = 0
    const unsubscribe = liquidationUnsub; liquidationUnsub = undefined
    unsubscribe?.()
    if (controller) { try { controller.stop() } catch { /* teardown stays isolated */ } }
  }
  const disposePriceLevels = (): void => {
    const controller = priceLevelsController; priceLevelsController = undefined; priceLevelsSignature = ''; priceLevelsCandlesVersion = 0; priceLevelsVisibilityKey = ''
    const unsubscribe = priceLevelsUnsub; priceLevelsUnsub = undefined
    unsubscribe?.()
    if (controller) { try { controller.stop() } catch { /* teardown stays isolated */ } }
  }
  const disposePosition = (): void => {
    const controller = positionController; positionController = undefined; positionInterval = 0; positionCandlesVersion = 0; positionVisibility = true
    const unsubscribe = positionUnsub; positionUnsub = undefined
    unsubscribe?.()
    if (controller) { try { controller.stop() } catch { /* teardown stays isolated */ } }
  }
  const reconcile = (): void => {
    const ready = selectionReady && !disposed
    const effectiveInterval = normalizeInterval(intervalMs)
    const liquidationsWanted = activeSet.has(AGGREGATED_LIQUIDATIONS_ID) || activeSet.has(LIQUIDATION_EVENT_MARKS_ID)
    if (!ready || !liquidationsWanted) disposeLiquidations()
    else {
      const signature = JSON.stringify([liquidationSource.connectorId, liquidationSource.instrument])
      if (liquidationController && liquidationSignature !== signature) disposeLiquidations()
      if (!liquidationController) {
        const controller = createLiquidationLayers({ engine: engines.liquidations, connectorId: liquidationSource.connectorId, instrument: liquidationSource.instrument, intervalMs: effectiveInterval, candles, eventMarksSettings: options.eventMarksSettings })
        liquidationController = controller; liquidationSignature = signature; liquidationInterval = effectiveInterval; liquidationCandlesVersion = candlesVersion
        liquidationUnsub = controller.subscribe(() => { if (!publishingSuppressed) publish() })
        controller.start()
      } else {
        if (liquidationInterval !== effectiveInterval) { liquidationInterval = effectiveInterval; liquidationController.setIntervalMs(effectiveInterval) }
        if (liquidationCandlesVersion !== candlesVersion) { liquidationCandlesVersion = candlesVersion; liquidationController.setCandles(candles) }
      }
    }
    const priceLevelsWanted = PRICE_LEVELS_LAYERS.some((layer) => activeSet.has(layer.id))
    if (!ready || !priceLevelsWanted) disposePriceLevels()
    else {
      const signature = JSON.stringify([priceLevelsSource.connectorId, priceLevelsSource.instrument])
      if (priceLevelsController && priceLevelsSignature !== signature) disposePriceLevels()
      if (!priceLevelsController) {
        const controller = createPriceLevelsLayers({ engine: capPriceLevelsEngine(engines.priceLevels), connectorId: priceLevelsSource.connectorId, instrument: priceLevelsSource.instrument, candles })
        priceLevelsController = controller; priceLevelsSignature = signature; priceLevelsCandlesVersion = candlesVersion; priceLevelsVisibilityKey = ''
        priceLevelsUnsub = controller.subscribe(() => { if (!publishingSuppressed) publish() })
        controller.start()
      } else {
        if (priceLevelsCandlesVersion !== candlesVersion) { priceLevelsCandlesVersion = candlesVersion; priceLevelsController.setCandles(candles) }
      }
      const visibilityKey = JSON.stringify(PRICE_LEVELS_LAYERS.map((layer) => [layer.id, visibility[layer.id] !== false]))
      if (priceLevelsVisibilityKey !== visibilityKey) {
        priceLevelsVisibilityKey = visibilityKey
        for (const layer of PRICE_LEVELS_LAYERS) priceLevelsController.setVisible(layer.id, visibility[layer.id] !== false)
      }
    }
    const positionWanted = activeSet.has(POSITION_MARKERS_ID)
    if (!ready || !positionWanted) disposePosition()
    else {
      if (!positionController) {
        const controller = createPositionMarkersLayers({ engine: engines.accountFills, instrument: ACCOUNT_FILLS_INSTRUMENT, wallet, intervalMs: effectiveInterval, candles })
        positionController = controller; positionInterval = effectiveInterval; positionCandlesVersion = candlesVersion; positionVisibility = true
        positionUnsub = controller.subscribe(() => { if (!publishingSuppressed) publish() })
        controller.start()
      } else {
        if (positionInterval !== effectiveInterval) { positionInterval = effectiveInterval; positionController.setIntervalMs(effectiveInterval) }
        if (positionCandlesVersion !== candlesVersion) { positionCandlesVersion = candlesVersion; positionController.setCandles(candles) }
      }
      const visible = visibility[POSITION_MARKERS_ID] !== false
      if (positionVisibility !== visible) { positionVisibility = visible; positionController.setVisible(POSITION_MARKERS_ID, visible) }
    }
  }
  const publishAfterReconcile = (): void => {
    if (disposed) return
    publishingSuppressed = true
    try { reconcile() } finally { publishingSuppressed = false }
    publish()
  }
  const unsubscribeWallet = runtime.subscribeWallet((next) => {
    if (disposed) return
    wallet = next
    publishingSuppressed = true
    try { positionController?.setWallet(wallet) } catch { /* wallet updates stay isolated */ } finally { publishingSuppressed = false }
    publish()
  })
  const session: ChartLayerSession = {
    snapshot: () => current,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    sync(input) {
      if (disposed) return
      activeSet = new Set(input.activeLayerIds.filter(isChartLayerModule))
      selectionReady = input.selectionReady
      intervalMs = input.intervalMs
      if (input.visibility !== undefined) visibility = { ...input.visibility }
      publishAfterReconcile()
    },
    setCandles(next) { if (disposed) return; candles = [...next]; candlesVersion += 1; publishAfterReconcile() },
    setIntervalMs(next) { if (disposed) return; intervalMs = next; publishAfterReconcile() },
    setLayerVisible(layerId, visible) {
      if (disposed || !isChartLayerModule(layerId) || (visibility[layerId] !== false) === visible) return
      visibility = { ...visibility, [layerId]: visible }
      publishAfterReconcile()
    },
    setLiquidationsSource(source) {
      if (disposed || (source.connectorId === liquidationSource.connectorId && source.instrument === liquidationSource.instrument)) return
      liquidationSource = source; publishAfterReconcile()
    },
    setPriceLevelsSource(source) {
      if (disposed || (source.connectorId === priceLevelsSource.connectorId && source.instrument === priceLevelsSource.instrument)) return
      priceLevelsSource = source; publishAfterReconcile()
    },
    setColors(next) {
      if (disposed || (next.long === colors.long && next.short === colors.short)) return
      colors = next; publish()
    },
    setWallet(selection) { runtime.setWallet(selection) },
    wallet: () => wallet,
    dispose() {
      if (disposed) return
      disposed = true
      unsubscribeWallet()
      disposeLiquidations(); disposePriceLevels(); disposePosition()
      listeners.clear()
    },
  }
  return session
}

/** One shared layer runtime per browser page; existing connectors stay lazy until a layer subscribes. */
export const chartLayerRuntime = createChartLayerRuntime()
