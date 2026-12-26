/** Deterministic chart layer runtime checks: registration, menus, controllers, shared engines, adapters, host markers/palettes, controls, lifecycle, wallet sync and boundaries. */
// @ts-ignore project test harness lacks @types/node declarations
import { readFileSync } from 'node:fs'
import type {
  AccountFill, AccountFillsCapability, AccountFillsListener, AccountFillsSubscription, Connector, DataCapability, Liquidation, LiquidationCapability,
  LiquidationsListener, LiquidationsSubscription, ModuleIdentity, PriceLevel, PriceLevelProfile, PriceLevelsCapability, PriceLevelsListener,
  PriceLevelsSnapshot, PriceLevelsSubscription,
} from '../../contracts/index.ts'
import { ACCOUNT_FILLS_INSTRUMENT } from '../../contracts/index.ts'
import { MODULE_METADATA } from '../../app/modules.ts'
import type { TrackedWalletSelection } from '../../workspace/wallets/index.ts'
import { createAccountFillsEngine } from '../../engine/accountFillsEngine.ts'
import { createLiquidationsEngine, createPriceLevelsEngine } from '../../engine/index.ts'
import { chartColors } from '../candlestick/chartModel.ts'
import { CHART_ANALYSIS_MODULES } from './analysisModules.ts'
import {
  attachAnalysisLayer, chartAnalysisState, createChartAnalysisHost, removeAnalysisLayer, reorderAnalysisLayer, setAnalysisLayerData, setAnalysisLayerMarkers,
  setAnalysisLayerVisible,
} from './analysisHost.ts'
import { analysisMenuOptions, movePaneLayer, orderedPaneSlots, type ChartLayerSeries, type ChartMarker } from './chartHost.ts'
import {
  CHART_LAYER_MODULES, DEFAULT_LAYER_THEME, DEFAULT_LIQUIDATIONS_SOURCE, DEFAULT_PRICE_LEVELS_SOURCE, LAYER_STATUS_LABELS, MAX_PRICE_LEVELS_PER_SIDE,
  capPriceLevelsSnapshot, chartLayerAnalysisColors, chartLayerDefinition, chartLayerRuntime, createChartLayerAttachment, createChartLayerRuntime, isChartLayerModule,
  liquidationSourceOptions, priceLevelsSourceOptions, quietExchange, timeframeIntervalMs, type ChartLayerSessionSnapshot,
} from './layerRuntime.ts'
import { AGGREGATED_LIQUIDATIONS_ID, LIQUIDATION_DESCRIPTORS, LIQUIDATION_EVENT_MARKS_ID } from '../layers/liquidations/layers.ts'
import { DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS } from '../layers/liquidations/eventMarks.ts'
import { LIQUIDATION_LEVELS_ID, STOP_LOSS_LEVELS_ID, TAKE_PROFIT_LEVELS_ID } from '../layers/price-levels/layers.ts'
import { POSITION_MARKERS_ID, POSITION_MARKERS_NAME } from '../layers/position-markers/layers.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (actual: unknown, expected: unknown, message: string) => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string) => eq(JSON.stringify(actual), JSON.stringify(expected), message)
const matchDetail = (detail: string, key: string): number => { const match = new RegExp(`${key} (\\d+)`).exec(detail); return match ? Number(match[1]) : NaN }

interface RecordBase { active: boolean; unsubscribes: number }
class FixtureConnector implements Connector {
  readonly identity: ModuleIdentity
  readonly availableData: readonly DataCapability[] = []
  readonly liquidationAvailableData?: readonly LiquidationCapability[]
  readonly priceLevelsAvailableData?: readonly PriceLevelsCapability[]
  readonly accountFillsAvailableData?: readonly AccountFillsCapability[]
  readonly liquidationRecords: Array<RecordBase & { instrument: string; listener: LiquidationsListener }> = []
  readonly priceLevelRecords: Array<RecordBase & { instrument: string; profile: PriceLevelProfile; listener: PriceLevelsListener }> = []
  readonly fillRecords: Array<RecordBase & { instrument: string; address: string; listener: AccountFillsListener }> = []
  constructor(id: string, capabilities: { liquidations?: boolean; priceLevels?: boolean; accountFills?: boolean } = {}) {
    this.identity = { id, displayName: id, version: '0.1.0', author: 'test' }
    if (capabilities.liquidations) this.liquidationAvailableData = [{ dataType: 'liquidations', instruments: ['BTCUSDT'] }]
    if (capabilities.priceLevels) this.priceLevelsAvailableData = [{ dataType: 'priceLevels', instruments: ['BTC'], profiles: ['liquidation', 'stop-loss', 'take-profit'] }]
    if (capabilities.accountFills) this.accountFillsAvailableData = [{ dataType: 'accountFills', instruments: [ACCOUNT_FILLS_INSTRUMENT] }]
  }
  subscribeTrades() { return { unsubscribe() {} } }
  subscribeLiquidations(instrument: string, listener: LiquidationsListener): LiquidationsSubscription {
    const record = { instrument, listener, active: true, unsubscribes: 0 }
    this.liquidationRecords.push(record)
    return { unsubscribe: () => { if (record.active) { record.active = false; record.unsubscribes += 1 } } }
  }
  subscribePriceLevels(instrument: string, profile: PriceLevelProfile, listener: PriceLevelsListener): PriceLevelsSubscription {
    const record = { instrument, profile, listener, active: true, unsubscribes: 0 }
    this.priceLevelRecords.push(record)
    return { unsubscribe: () => { if (record.active) { record.active = false; record.unsubscribes += 1 } } }
  }
  subscribeAccountFills(instrument: string, address: string, listener: AccountFillsListener): AccountFillsSubscription {
    const record = { instrument, address, listener, active: true, unsubscribes: 0 }
    this.fillRecords.push(record)
    return { unsubscribe: () => { if (record.active) { record.active = false; record.unsubscribes += 1 } } }
  }
  activeLiquidations(): number { return this.liquidationRecords.filter((record) => record.active).length }
  activePriceLevels(): number { return this.priceLevelRecords.filter((record) => record.active).length }
  activeFills(): number { return this.fillRecords.filter((record) => record.active).length }
  emitLiquidation(liquidation: Liquidation): void { for (const record of this.liquidationRecords) if (record.active) record.listener.onLiquidation(liquidation) }
  failLiquidations(error: unknown): void { for (const record of this.liquidationRecords) if (record.active) record.listener.onError?.(error) }
  emitPriceLevels(snapshot: PriceLevelsSnapshot): void { for (const record of this.priceLevelRecords) if (record.active && record.profile === snapshot.profile) record.listener.onPriceLevels(snapshot) }
  failPriceLevels(profile: PriceLevelProfile, error: unknown): void { for (const record of this.priceLevelRecords) if (record.active && record.profile === profile) record.listener.onError?.(error) }
  emitFill(fill: AccountFill): void { for (const record of this.fillRecords) if (record.active) record.listener.onAccountFill(fill) }
  failFills(error: unknown): void { for (const record of this.fillRecords) if (record.active) record.listener.onError?.(error) }
}
function fixtureRuntime(wallet: TrackedWalletSelection | null = null) {
  const binance = new FixtureConnector('binance-usdm', { liquidations: true })
  const lighter = new FixtureConnector('lighter', { liquidations: true, accountFills: true })
  const marketlens = new FixtureConnector('marketlens', { priceLevels: true })
  const hyperliquid = new FixtureConnector('hyperliquid', { accountFills: true })
  const engines = {
    liquidations: createLiquidationsEngine([binance, lighter]),
    priceLevels: createPriceLevelsEngine([marketlens]),
    accountFills: createAccountFillsEngine([hyperliquid, lighter]),
  }
  const runtime = createChartLayerRuntime({ engines, wallet })
  return { runtime, binance, lighter, marketlens, hyperliquid, engines }
}
const T0 = 1_700_000_040_000, MIN = 60_000, ADDRESS = '0x000000000000000000000000000000000000dEaD', OTHER = '0x1111111111111111111111111111111111111111'
const ALL_LAYERS = [AGGREGATED_LIQUIDATIONS_ID, LIQUIDATION_EVENT_MARKS_ID, LIQUIDATION_LEVELS_ID, STOP_LOSS_LEVELS_ID, TAKE_PROFIT_LEVELS_ID, POSITION_MARKERS_ID]
const candles = [0, 1, 2, 3].map((index) => ({ openTime: T0 + index * MIN }))
const THEME = { long: 'rgb(1, 2, 3)', short: 'rgb(4, 5, 6)' }
const liq = (offset: number, side: 'long' | 'short', price: number, notional: number): Liquidation => ({ timestamp: T0 + offset, venue: 'binance-usdm', symbol: 'BTCUSDT', side, price, quantity: notional / Math.max(price, 1), notional })
const level = (profile: PriceLevelProfile, side: 'long' | 'short', price: number, quantity = 1): PriceLevel => ({ timestamp: T0, venue: 'hyperliquid', symbol: 'BTC', profile, side, price, quantity })
const priceSnapshot = (profile: PriceLevelProfile, levels: readonly PriceLevel[], timestamp = T0): PriceLevelsSnapshot => ({ timestamp, venue: 'hyperliquid', symbol: 'BTC', profile, levels })
const fill = (venue: string, offset: number, side: 'buy' | 'sell', price: number, tradeId: string, address = ADDRESS): AccountFill => ({
  timestamp: T0 + offset, venue, address, symbol: 'BTC', price, quantity: 0.25, side, tradeId,
})

// Registration, metadata parity, menus, source options and layer attachments.
same(CHART_LAYER_MODULES.map((definition) => definition.moduleId), MODULE_METADATA.filter((record) => record.type === 'layer').map((record) => record.id), 'all six existing layer modules register in metadata order')
check(CHART_LAYER_MODULES.every((definition) => {
  const metadata = MODULE_METADATA.find((record) => record.id === definition.moduleId)
  return metadata?.type === 'layer' && metadata.displayName === definition.identity.displayName && metadata.version === definition.identity.version && metadata.author === definition.identity.author
}), 'layer registration identities mirror static metadata records')
same(CHART_ANALYSIS_MODULES.layers?.map((layerModule) => layerModule.identity.id), ALL_LAYERS, 'static chart analysis registration installs all six layer IDs')
same(CHART_ANALYSIS_MODULES.indicators.map((indicator) => indicator.identity.id), ['cvd', 'ema', 'order-book-imbalance', 'rolling-vwap', 'rolling-vwap-distance', 'rsi', 'time-based-vwap'], 'layer registration preserves all seven indicators')
same(CHART_ANALYSIS_MODULES.drawingTools.map((tool) => tool.identity.id), ['line', 'rectangle', 'anchored-vwap', 'fixed-range-volume-profile'], 'layer registration preserves all four drawing tools')
const layerMenuReady = analysisMenuOptions('layer', MODULE_METADATA, CHART_ANALYSIS_MODULES, true)
same(layerMenuReady.map((option) => option.id), ALL_LAYERS, 'Layers menu lists the six layer metadata records')
check(layerMenuReady.every((option) => !option.disabled && option.reason === undefined), 'Layers menu enables every installed layer once data selection is complete')
check(analysisMenuOptions('layer', MODULE_METADATA, CHART_ANALYSIS_MODULES, false).every((option) => option.disabled && option.reason === 'Select Exchange, Symbol and Timeframe first.'), 'Layers menu stays disabled with the selection reason before data selection')
same(analysisMenuOptions('layer', MODULE_METADATA, { indicators: [], drawingTools: [] }, true).map((option) => [option.disabled, option.reason]), ALL_LAYERS.map(() => [true, 'Implementation is not installed.']), 'Layers menu reports missing implementations without throwing')
same(liquidationSourceOptions(MODULE_METADATA), [
  { connectorId: 'binance-usdm', instrument: 'BTCUSDT', label: 'Binance USD-M' }, { connectorId: 'lighter', instrument: 'BTCUSDT', label: 'Lighter' },
], 'liquidation source options derive from connector metadata extended capabilities')
same(liquidationSourceOptions(MODULE_METADATA, 'BTC'), [
  { connectorId: 'binance-usdm', instrument: 'BTCUSDT', label: 'Binance USD-M' }, { connectorId: 'lighter', instrument: 'BTCUSDT', label: 'Lighter' },
], 'liquidation source options fall back to the declared capability instrument')
same(priceLevelsSourceOptions(MODULE_METADATA), [{ connectorId: 'marketlens', instrument: 'BTC', label: 'MarketLens Hyperliquid L4' }], 'price level source options derive from MarketLens priceLevels metadata')
check(DEFAULT_LIQUIDATIONS_SOURCE.connectorId === 'binance-usdm' && DEFAULT_LIQUIDATIONS_SOURCE.instrument === 'BTCUSDT' && DEFAULT_PRICE_LEVELS_SOURCE.connectorId === 'marketlens' && DEFAULT_PRICE_LEVELS_SOURCE.instrument === 'BTC', 'default layer sources match the shipped Binance and MarketLens profiles')
same([timeframeIntervalMs('1m'), timeframeIntervalMs('15m'), timeframeIntervalMs('1w')], [60_000, 900_000, 604_800_000], 'chart timeframe selection maps to approved candle interval durations')
const emptyLayers: readonly ChartLayerSeries[] = []
const aggregatedAttachment = createChartLayerAttachment(emptyLayers, AGGREGATED_LIQUIDATIONS_ID)!
same(aggregatedAttachment, {
  attachment: { id: AGGREGATED_LIQUIDATIONS_ID, moduleId: AGGREGATED_LIQUIDATIONS_ID, placement: 'pane', settings: {}, visible: true, paneOrder: 1 },
  descriptors: LIQUIDATION_DESCRIPTORS, series: [{ key: 'long', points: [] }, { key: 'short', points: [] }],
}, 'aggregated liquidation layer attaches as a separate pane with long/short histogram descriptors')
const eventAttachment = createChartLayerAttachment([aggregatedAttachment], LIQUIDATION_EVENT_MARKS_ID)!
same(eventAttachment, { attachment: { id: LIQUIDATION_EVENT_MARKS_ID, moduleId: LIQUIDATION_EVENT_MARKS_ID, placement: 'overlay', settings: DEFAULT_LIQUIDATION_EVENT_MARKS_SETTINGS, visible: true }, descriptors: [], series: [], markers: [] }, 'event marks layer attaches as an overlay marker layer carrying the 0xDeck default settings')
const levelAttachment = createChartLayerAttachment([aggregatedAttachment, eventAttachment], LIQUIDATION_LEVELS_ID)!
same(levelAttachment, { attachment: { id: LIQUIDATION_LEVELS_ID, moduleId: LIQUIDATION_LEVELS_ID, placement: 'overlay', settings: {}, visible: true }, descriptors: [], series: [] }, 'price level layer attaches as an overlay series layer')
const positionAttachment = createChartLayerAttachment([aggregatedAttachment], POSITION_MARKERS_ID)!
same(positionAttachment.attachment, { id: POSITION_MARKERS_ID, moduleId: POSITION_MARKERS_ID, placement: 'overlay', settings: {}, visible: true }, 'position markers attach as an overlay marker layer')
same(positionAttachment.markers, [], 'position markers start with an empty marker list')
eq(createChartLayerAttachment([aggregatedAttachment], AGGREGATED_LIQUIDATIONS_ID), undefined, 'attaching the same layer twice is rejected')
eq(createChartLayerAttachment(emptyLayers, 'missing-layer'), undefined, 'unknown layer modules are rejected')
check(chartLayerDefinition(POSITION_MARKERS_ID)?.identity.displayName === POSITION_MARKERS_NAME && isChartLayerModule(TAKE_PROFIT_LEVELS_ID) && !isChartLayerModule('ema'), 'layer definition lookup is limited to registered layer modules')
const existingPane: ChartLayerSeries = { attachment: { id: 'rsi-1', moduleId: 'rsi', placement: 'pane', settings: {}, visible: true, paneOrder: 2 }, descriptors: [], series: [] }
same(createChartLayerAttachment([existingPane], AGGREGATED_LIQUIDATIONS_ID)?.attachment.paneOrder, 3, 'new pane layers take the next pane order after existing pane layers')
const paneLayers = [existingPane, createChartLayerAttachment([existingPane], AGGREGATED_LIQUIDATIONS_ID)!]
same(orderedPaneSlots(paneLayers).map((slot) => slot.price ? 'price' : slot.id), ['price', 'rsi-1', AGGREGATED_LIQUIDATIONS_ID], 'pane slots order pane layers below the price pane by pane order')
same(orderedPaneSlots(movePaneLayer(paneLayers, AGGREGATED_LIQUIDATIONS_ID, 'up')).map((slot) => slot.price ? 'price' : slot.id), ['price', AGGREGATED_LIQUIDATIONS_ID, 'rsi-1'], 'moving a layer pane up swaps its pane order')
const abovePrice = movePaneLayer(movePaneLayer(paneLayers, AGGREGATED_LIQUIDATIONS_ID, 'up'), AGGREGATED_LIQUIDATIONS_ID, 'up')
same(orderedPaneSlots(abovePrice).map((slot) => slot.price ? 'price' : slot.id), [AGGREGATED_LIQUIDATIONS_ID, 'price', 'rsi-1'], 'pane order controls can move a layer pane above the price pane')

// Theme tokens and per-layer semantic palettes.
const baseTheme = chartColors({ background: '#fdf6e3', foreground: 'oklch(0.27 0.022 55)', mutedForeground: 'oklch(0.47 0.028 60)', up: 'oklch(0.5 0.11 152)', down: 'oklch(0.48 0.185 27.5)', series: ['#123456', '#234567', '#345678', '#456789', '#56789a'] })
check(baseTheme.long === baseTheme.up && baseTheme.short === baseTheme.down, 'chart colors fall back to up/down tokens when semantic long/short tokens are absent')
const themedColors = chartColors({
  background: '#fdf6e3', foreground: 'oklch(0.27 0.022 55)', mutedForeground: 'oklch(0.47 0.028 60)', up: 'oklch(0.87 0 0)', down: 'oklch(0.704 0.191 22.216)',
  long: 'oklch(0.5 0.11 152)', short: 'oklch(0.48 0.185 27.5)', series: ['#123456', '#234567', '#345678', '#456789', '#56789a'],
})
check(themedColors.long.startsWith('rgb(') && themedColors.short.startsWith('rgb(') && themedColors.long !== themedColors.short && themedColors.long !== themedColors.up && themedColors.short !== themedColors.down, 'chart colors resolve distinct semantic long and short tokens')
const layerColors = chartLayerAnalysisColors(themedColors)
same(layerColors.series, themedColors.series, 'layer analysis colors preserve the default indicator series palette')
same(layerColors.layers, {
  [AGGREGATED_LIQUIDATIONS_ID]: [themedColors.long, themedColors.short], [LIQUIDATION_LEVELS_ID]: [themedColors.long, themedColors.short],
  [STOP_LOSS_LEVELS_ID]: [themedColors.long, themedColors.short], [TAKE_PROFIT_LEVELS_ID]: [themedColors.long, themedColors.short],
}, 'aggregated liquidation and every price level layer receive the semantic long/short palette')
check(layerColors.paneSeparator === themedColors.paneSeparator && layerColors.paneSeparatorHover === themedColors.paneSeparatorHover && layerColors.lineWidth === themedColors.lineWidth, 'layer analysis colors preserve pane separators and appearance line width')

// MarketLens books hold tens of thousands of levels; the chart adapter caps each side by quantity before the existing mapper builds series.
{
  const many = (side: 'long' | 'short'): PriceLevel[] => Array.from({ length: 20 }, (_, index) => level('liquidation', side, (side === 'long' ? 40_000 : 50_000) + index, index + 1))
  const capped = capPriceLevelsSnapshot(priceSnapshot('liquidation', [...many('long'), ...many('short')]))
  eq(capped.levels.length, MAX_PRICE_LEVELS_PER_SIDE * 2, 'level cap keeps the largest per-side positions only')
  same(capped.levels.filter((item) => item.side === 'long').map((item) => item.quantity).sort((a, b) => b - a), [20, 19, 18, 17, 16, 15, 14, 13], 'long levels keep the eight largest quantities deterministically')
  same(capped.levels.filter((item) => item.side === 'short').map((item) => item.quantity).sort((a, b) => b - a), [20, 19, 18, 17, 16, 15, 14, 13], 'short levels keep the eight largest quantities deterministically')
  const small = priceSnapshot('liquidation', many('long').slice(0, 5))
  eq(capPriceLevelsSnapshot(small), small, 'small snapshots pass through the cap unchanged')
  const fx = fixtureRuntime(), session = fx.runtime.createSession({ colors: THEME, candles })
  session.sync({ activeLayerIds: [LIQUIDATION_LEVELS_ID, STOP_LOSS_LEVELS_ID, TAKE_PROFIT_LEVELS_ID], selectionReady: true, intervalMs: MIN })
  fx.marketlens.emitPriceLevels(priceSnapshot('liquidation', [...many('long'), ...many('short')]))
  const bounded = session.snapshot()
  eq(bounded.frames[LIQUIDATION_LEVELS_ID].descriptors.length, 16, 'bounded liquidation profile emits eight long/short series slots')
  eq(bounded.frames[LIQUIDATION_LEVELS_ID].series.reduce((total, series) => total + series.points.length, 0), 16 * candles.length, 'bounded level series still anchor across loaded candles')
  same(bounded.statuses[LIQUIDATION_LEVELS_ID].detail, 'levels 16 · long 8 · short 8 · points 64 · skipped 0', 'bounded profile status reports capped counts')
  const malformedSmall = [null, { ...level('liquidation', 'long', 40_000), quantity: 0 }, ...many('long').slice(0, 4)] as unknown as PriceLevel[]
  fx.marketlens.emitPriceLevels(priceSnapshot('liquidation', malformedSmall))
  same([session.snapshot().statuses[LIQUIDATION_LEVELS_ID].message, matchDetail(session.snapshot().statuses[LIQUIDATION_LEVELS_ID].detail, 'levels'), matchDetail(session.snapshot().statuses[LIQUIDATION_LEVELS_ID].detail, 'skipped')], ['', 4, 2], 'malformed levels in a small snapshot still flow through existing validation and skipped counts')
  session.dispose()
}
{
  const calls: string[] = []
  const exchange = {
    watchMyTrades: async () => { calls.push('watch'); return [] as const },
    unWatchMyTrades: async () => 'sent',
    unWatchLiquidations: async () => 'sent',
    unWatchTrades: async () => 'sent',
    close: async () => { calls.push('close'); return 'closed' },
  }
  const quiet = quietExchange(exchange, ['unWatchMyTrades', 'unWatchLiquidations', 'unWatchTrades'])
  check((quiet as { unWatchMyTrades?: unknown }).unWatchMyTrades === undefined && (quiet as { unWatchLiquidations?: unknown }).unWatchLiquidations === undefined && (quiet as { unWatchTrades?: unknown }).unWatchTrades === undefined, 'quiet exchange suppresses racing async unWatch methods before socket close')
  same(await quiet.watchMyTrades(), [], 'quiet exchange preserves watch methods')
  eq(await quiet.close(), 'closed', 'quiet exchange preserves close as the hard stop')
  same(calls, ['watch', 'close'], 'quiet exchange call paths stay isolated to watch and close')
}

// Live integration: six layers over one shared runtime, candles, source controls, statuses, visibility, malformed/error isolation.
{
  const fx = fixtureRuntime(null), session = fx.runtime.createSession({ colors: THEME, candles })
  const updates: ChartLayerSessionSnapshot[] = []
  const unsubscribe = session.subscribe((snapshot) => updates.push(snapshot))
  session.sync({ activeLayerIds: ALL_LAYERS, selectionReady: true, intervalMs: MIN, visibility: Object.fromEntries(ALL_LAYERS.map((id) => [id, true])) })
  const started = session.snapshot()
  same(Object.keys(started.statuses), ALL_LAYERS, 'syncing all six layers reports a status for every layer ID')
  same([started.statuses[AGGREGATED_LIQUIDATIONS_ID].status, started.statuses[AGGREGATED_LIQUIDATIONS_ID].statusLabel, started.statuses[AGGREGATED_LIQUIDATIONS_ID].message], ['loading', 'Loading', 'Waiting for liquidation events…'], 'liquidations start in loading state with a waiting message')
  same([started.statuses[LIQUIDATION_EVENT_MARKS_ID].status, started.statuses[STOP_LOSS_LEVELS_ID].status, started.statuses[TAKE_PROFIT_LEVELS_ID].status], ['loading', 'loading', 'loading'], 'event marks and price level profiles start loading')
  same([started.statuses[POSITION_MARKERS_ID].status, started.statuses[POSITION_MARKERS_ID].statusLabel, started.statuses[POSITION_MARKERS_ID].message], ['unavailable', 'Unavailable', 'Select a tracked wallet to show position markers.'], 'position markers report unavailable until a tracked wallet is selected')
  eq(fx.binance.activeLiquidations(), 1, 'aggregated layer and event marks share one Binance liquidations subscription')
  same(fx.marketlens.priceLevelRecords.map((record) => record.profile).sort(), ['liquidation', 'stop-loss', 'take-profit'], 'price level layers open one MarketLens profile stream each')
  eq(fx.marketlens.activePriceLevels(), 3, 'all three MarketLens profile streams are active')
  eq(fx.lighter.activeLiquidations() + fx.lighter.activeFills() + fx.hyperliquid.activeFills(), 0, 'unused connectors stay idle until a source or wallet selects them')
  same(started.sources, { liquidations: DEFAULT_LIQUIDATIONS_SOURCE, 'price-levels': DEFAULT_PRICE_LEVELS_SOURCE }, 'snapshot exposes current layer sources')
  same(started.statuses[AGGREGATED_LIQUIDATIONS_ID].source, 'binance-usdm · liquidations · BTCUSDT', 'liquidation status reports its connector, data type and instrument')
  same(started.statuses[STOP_LOSS_LEVELS_ID].source, 'marketlens · priceLevels · BTC · stop-loss', 'price level status reports connector, instrument and profile')
  fx.runtime.setWallet({ venue: 'hyperliquid', address: ADDRESS })
  const walletSelected = session.snapshot()
  eq(fx.hyperliquid.activeFills(), 1, 'selecting a tracked wallet opens one Hyperliquid Account Fills stream')
  same([fx.hyperliquid.fillRecords[0].instrument, fx.hyperliquid.fillRecords[0].address], [ACCOUNT_FILLS_INSTRUMENT, ADDRESS], 'Account Fills subscription targets BTC and the selected public address')
  same([walletSelected.wallet, walletSelected.statuses[POSITION_MARKERS_ID].status, walletSelected.statuses[POSITION_MARKERS_ID].source], [{ venue: 'hyperliquid', address: ADDRESS }, 'loading', `hyperliquid · accountFills · BTC · ${ADDRESS}`], 'wallet selection updates the position marker source and status')
  const firstEvents = [liq(10_000, 'long', 42_100, 1_000_000), liq(20_000, 'short', 42_300, 100_000), liq(2 * MIN + 30_000, 'short', 42_200, 10_000_000)]
  for (const event of firstEvents) fx.binance.emitLiquidation(event)
  const liveLiq = session.snapshot()
  same(liveLiq.statuses[AGGREGATED_LIQUIDATIONS_ID].status, 'live', 'liquidation events turn the aggregated layer live')
  same(liveLiq.statuses[AGGREGATED_LIQUIDATIONS_ID].detail, 'events 3 · points 3 · skipped 0', 'aggregated status reports event and point counts')
  same(liveLiq.frames[AGGREGATED_LIQUIDATIONS_ID].descriptors, LIQUIDATION_DESCRIPTORS, 'aggregated frame carries long/short histogram descriptors')
  same(liveLiq.frames[AGGREGATED_LIQUIDATIONS_ID].series, [
    { key: 'long', points: [{ time: T0, value: -1_000_000 }] }, { key: 'short', points: [{ time: T0, value: 100_000 }, { time: T0 + 2 * MIN, value: 10_000_000 }] },
  ], 'histogram series are long negative below zero and short positive above zero')
  same(liveLiq.frames[LIQUIDATION_EVENT_MARKS_ID].markers, [
    { time: T0, price: 42_100, position: 'atPriceMiddle', shape: 'arrowDown', color: THEME.long, size: 2.5 },
    { time: T0, price: 42_300, position: 'atPriceMiddle', shape: 'arrowUp', color: THEME.short, size: 1 },
    { time: T0 + 2 * MIN, price: 42_200, position: 'atPriceMiddle', shape: 'arrowUp', color: THEME.short, size: 4 },
  ], 'event marks map to candle open times with semantic side shapes/colors and the bounded notional-derived size')
  same(liveLiq.statuses[LIQUIDATION_EVENT_MARKS_ID].detail, 'events 3 · markers 3 · skipped 0', 'event marks status reports matched markers')
  fx.binance.emitLiquidation({ ...liq(3 * MIN, 'long', 42_050, 50), notional: 0 })
  const malformedLiq = session.snapshot()
  same([malformedLiq.statuses[AGGREGATED_LIQUIDATIONS_ID].detail, malformedLiq.statuses[LIQUIDATION_EVENT_MARKS_ID].detail], ['events 4 · points 3 · skipped 1', 'events 4 · markers 3 · skipped 1'], 'malformed liquidation events increment skipped counts per layer without breaking mapping')
  session.setCandles([])
  const missingCandles = session.snapshot()
  same([missingCandles.statuses[AGGREGATED_LIQUIDATIONS_ID].status, missingCandles.statuses[LIQUIDATION_EVENT_MARKS_ID].status, missingCandles.statuses[LIQUIDATION_EVENT_MARKS_ID].message, missingCandles.frames[LIQUIDATION_EVENT_MARKS_ID].markers], ['live', 'unavailable', 'No candles loaded to place liquidation event marks.', []], 'missing candle context keeps the histogram live while event marks report unavailable and clear')
  session.setCandles(candles)
  check(session.snapshot().statuses[LIQUIDATION_EVENT_MARKS_ID].status === 'live' && session.snapshot().frames[LIQUIDATION_EVENT_MARKS_ID].markers?.length === 3, 'restoring candles remaps buffered liquidation events')
  fx.marketlens.emitPriceLevels(priceSnapshot('liquidation', [level('liquidation', 'long', 41_900), level('liquidation', 'short', 42_500)]))
  const liveLiquidationLevels = session.snapshot().frames[LIQUIDATION_LEVELS_ID]
  same(liveLiquidationLevels.descriptors.map((descriptor) => descriptor.key), ['long-0', 'short-0'], 'liquidation profile emits alternating long/short level slots')
  same(liveLiquidationLevels.series, [
    { key: 'long-0', points: candles.map((candle) => ({ time: candle.openTime, value: 41_900 })) },
    { key: 'short-0', points: candles.map((candle) => ({ time: candle.openTime, value: 42_500 })) },
  ], 'liquidation levels draw horizontal lines across loaded candles')
  fx.marketlens.emitPriceLevels(priceSnapshot('stop-loss', [level('stop-loss', 'long', 41_800), level('stop-loss', 'short', 42_400), level('stop-loss', 'short', 42_600)]))
  fx.marketlens.emitPriceLevels(priceSnapshot('take-profit', [level('take-profit', 'long', 42_150), level('take-profit', 'short', 42_300)]))
  const liveProfiles = session.snapshot()
  same([liveProfiles.statuses[LIQUIDATION_LEVELS_ID].status, liveProfiles.statuses[STOP_LOSS_LEVELS_ID].status, liveProfiles.statuses[TAKE_PROFIT_LEVELS_ID].status], ['live', 'live', 'live'], 'all three price level profiles turn live independently')
  same(liveProfiles.frames[STOP_LOSS_LEVELS_ID].descriptors.map((descriptor) => [descriptor.key, (descriptor as unknown as { side?: string }).side, (descriptor as unknown as { price?: number }).price ?? null]), [
    ['long-0', 'long', 41_800], ['short-0', 'short', 42_400], ['long-1', 'long', null], ['short-1', 'short', 42_600],
  ], 'uneven price level sides keep placeholder slots so long/short palette alternation stays aligned')
  same(liveProfiles.statuses[STOP_LOSS_LEVELS_ID].detail, 'levels 3 · long 1 · short 2 · points 12 · skipped 0', 'price level status reports level side counts and series points')
  eq(updates.length >= 3, true, 'controller updates notify session subscribers')
  const firstFills = [fill('hyperliquid', 10_000, 'buy', 42_005, 'b-1'), fill('hyperliquid', MIN + 20_000, 'sell', 42_095, 's-1')]
  for (const item of firstFills) fx.hyperliquid.emitFill(item)
  const liveMarkers = session.snapshot()
  same(liveMarkers.frames[POSITION_MARKERS_ID].markers, [
    { time: T0, price: 42_005, position: 'atPriceMiddle', shape: 'arrowUp', color: THEME.long, size: 1 },
    { time: T0 + MIN, price: 42_095, position: 'atPriceMiddle', shape: 'arrowDown', color: THEME.short, size: 1 },
  ], 'position markers map fills to candle times with buy/sell arrows and semantic colors')
  same(liveMarkers.statuses[POSITION_MARKERS_ID].detail, 'fills 2 · markers 2 · buy 1 · sell 1 · skipped 0', 'position marker status reports fill and side counts')
  fx.hyperliquid.emitFill({ ...fill('hyperliquid', 3 * MIN, 'buy', 42_000, 'bad'), quantity: 0 })
  fx.hyperliquid.emitFill(fill('hyperliquid', 3 * MIN + 1_000, 'buy', 42_000, 'other', OTHER))
  same(session.snapshot().statuses[POSITION_MARKERS_ID].detail, 'fills 4 · markers 2 · buy 1 · sell 1 · skipped 2', 'malformed or other-wallet fills increment skipped counts without breaking markers')
  session.setLayerVisible(POSITION_MARKERS_ID, false)
  check(session.snapshot().frames[POSITION_MARKERS_ID].markers?.length === 2, 'per-layer visibility keeps the controller snapshot data available for the host to hide')
  session.setLayerVisible(POSITION_MARKERS_ID, true)
  fx.marketlens.emitPriceLevels(priceSnapshot('take-profit', []))
  same([session.snapshot().statuses[TAKE_PROFIT_LEVELS_ID].status, session.snapshot().statuses[TAKE_PROFIT_LEVELS_ID].message, session.snapshot().frames[TAKE_PROFIT_LEVELS_ID].series.length], ['live', 'No current levels in this profile.', 0], 'empty price level profiles stay live with zero series')
  for (const record of fx.marketlens.priceLevelRecords) if (record.active && record.profile === 'stop-loss') record.listener.onPriceLevels({ ...priceSnapshot('liquidation', []), profile: 'take-profit' })
  same([session.snapshot().statuses[STOP_LOSS_LEVELS_ID].status, session.snapshot().statuses[STOP_LOSS_LEVELS_ID].message], ['error', 'Malformed stop-loss price levels snapshot.'], 'malformed profile snapshots surface an error on that profile only')
  check(session.snapshot().statuses[LIQUIDATION_LEVELS_ID].status === 'live' && session.snapshot().statuses[TAKE_PROFIT_LEVELS_ID].status === 'live', 'malformed stop-loss snapshots leave healthy profiles live')
  fx.marketlens.emitPriceLevels(priceSnapshot('stop-loss', [level('stop-loss', 'long', 41_800)]))
  same([session.snapshot().statuses[STOP_LOSS_LEVELS_ID].status, session.snapshot().statuses[STOP_LOSS_LEVELS_ID].message], ['live', ''], 'the next valid profile snapshot recovers from a malformed snapshot')
  fx.marketlens.failPriceLevels('liquidation', new Error('levels down'))
  same([session.snapshot().statuses[LIQUIDATION_LEVELS_ID].status, session.snapshot().statuses[LIQUIDATION_LEVELS_ID].message, session.snapshot().frames[LIQUIDATION_LEVELS_ID].series.length], ['error', 'levels down', 2], 'price level stream errors retain existing series on the affected profile')
  fx.marketlens.emitPriceLevels(priceSnapshot('liquidation', [level('liquidation', 'long', 41_700)]))
  same(session.snapshot().statuses[LIQUIDATION_LEVELS_ID].status, 'live', 'the next liquidation level snapshot clears a transient error')
  session.setCandles([])
  const missingLevelCandles = session.snapshot()
  same([missingLevelCandles.statuses[LIQUIDATION_LEVELS_ID].status, missingLevelCandles.statuses[LIQUIDATION_LEVELS_ID].message, missingLevelCandles.frames[LIQUIDATION_LEVELS_ID].series.length, missingLevelCandles.statuses[POSITION_MARKERS_ID].status, missingLevelCandles.statuses[POSITION_MARKERS_ID].message], ['unavailable', 'No candles loaded to place price levels.', 2, 'unavailable', 'No candles loaded to place position markers.'], 'missing candles mark level and marker layers unavailable while retaining counts')
  session.setCandles(candles)
  check(session.snapshot().statuses[LIQUIDATION_LEVELS_ID].status === 'live' && session.snapshot().statuses[POSITION_MARKERS_ID].status === 'live', 'restoring candles re-anchors price levels and position markers')
  fx.binance.failLiquidations(new Error('stream down'))
  const failedLiq = session.snapshot()
  same([failedLiq.statuses[AGGREGATED_LIQUIDATIONS_ID].status, failedLiq.statuses[AGGREGATED_LIQUIDATIONS_ID].message, failedLiq.statuses[LIQUIDATION_EVENT_MARKS_ID].status, failedLiq.frames[AGGREGATED_LIQUIDATIONS_ID].series.length], ['error', 'stream down', 'error', 2], 'liquidation stream errors surface per layer while retaining buffered data')
  fx.binance.emitLiquidation(liq(3 * MIN + 50_000, 'long', 42_050, 50))
  same(session.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].status, 'live', 'the next liquidation event recovers from a transient stream error')
  fx.hyperliquid.failFills(new Error('fills down'))
  same([session.snapshot().statuses[POSITION_MARKERS_ID].status, session.snapshot().statuses[POSITION_MARKERS_ID].message, session.snapshot().frames[POSITION_MARKERS_ID].markers?.length], ['error', 'fills down', 2], 'account fill stream errors retain existing markers')
  fx.hyperliquid.emitFill(fill('hyperliquid', 4 * MIN, 'sell', 42_200, 's-2'))
  same(session.snapshot().statuses[POSITION_MARKERS_ID].status, 'live', 'the next account fill clears a transient fill error')
  session.setColors({ long: 'rgb(9, 8, 7)', short: 'rgb(6, 5, 4)' })
  const themed = session.snapshot()
  same([themed.frames[LIQUIDATION_EVENT_MARKS_ID].markers?.[0].color, themed.frames[POSITION_MARKERS_ID].markers?.[0].color], ['rgb(9, 8, 7)', 'rgb(9, 8, 7)'], 'theme changes recolor liquidation and position markers')
  session.setIntervalMs(30_000)
  const reIntervaled = session.snapshot()
  check(reIntervaled.statuses[AGGREGATED_LIQUIDATIONS_ID].status === 'live' && reIntervaled.frames[AGGREGATED_LIQUIDATIONS_ID].series[0].points.length >= 1, 'changing the candle interval re-aggregates buffered events')
  session.setIntervalMs(0)
  same([session.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].status, session.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].message], ['unavailable', 'Select a valid candle interval for liquidations.'], 'invalid candle intervals surface unavailable without dropping the session')
  session.setIntervalMs(MIN)
  session.setLiquidationsSource({ connectorId: 'lighter', instrument: 'BTCUSDT' })
  const switched = session.snapshot()
  same([fx.binance.liquidationRecords[0].unsubscribes, fx.lighter.activeLiquidations(), switched.statuses[AGGREGATED_LIQUIDATIONS_ID].source, switched.statuses[AGGREGATED_LIQUIDATIONS_ID].status], [1, 1, 'lighter · liquidations · BTCUSDT', 'loading'], 'switching the liquidation source releases the old stream and starts the selected connector')
  fx.lighter.emitLiquidation({ ...liq(10_000, 'long', 42_100, 300), venue: 'lighter' })
  same([session.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].status, session.snapshot().frames[AGGREGATED_LIQUIDATIONS_ID].series[0].points], ['live', [{ time: T0, value: -300 }]], 'events after the source switch stream through the new connector without duplicate processing')
  session.setLiquidationsSource({ connectorId: 'missing', instrument: 'BTCUSDT' })
  same([session.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].status, session.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].message, session.snapshot().statuses[LIQUIDATION_EVENT_MARKS_ID].message], ['error', 'Unknown connector "missing".', 'Unknown connector "missing".'], 'unknown liquidation connectors surface an error per layer')
  session.setLiquidationsSource({ connectorId: '', instrument: 'BTCUSDT' })
  same([session.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].status, session.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].message], ['unavailable', 'Select a connector and instrument for liquidations.'], 'missing liquidation source reports unavailable without subscribing')
  session.setPriceLevelsSource({ connectorId: 'missing', instrument: 'BTC' })
  check(session.snapshot().statuses[LIQUIDATION_LEVELS_ID].status === 'error' && session.snapshot().statuses[LIQUIDATION_LEVELS_ID].message === 'Unknown connector "missing".' && fx.marketlens.activePriceLevels() === 0, 'unknown price level connectors surface per-profile errors without opening streams')
  session.setPriceLevelsSource(DEFAULT_PRICE_LEVELS_SOURCE)
  same([fx.marketlens.activePriceLevels(), session.snapshot().statuses[LIQUIDATION_LEVELS_ID].status], [3, 'loading'], 'restoring the MarketLens source reopens all three profile streams')
  session.dispose(); session.dispose(); unsubscribe()
  same([fx.binance.activeLiquidations(), fx.marketlens.activePriceLevels(), fx.hyperliquid.activeFills(), fx.lighter.activeLiquidations(), fx.lighter.activeFills()], [0, 0, 0, 0, 0], 'disposing the last session releases every shared upstream subscription')
}

// Event marks settings: saved 0xDeck filters and side toggles flow from the session into the live marker pipeline.
{
  const fx = fixtureRuntime(null), session = fx.runtime.createSession({ colors: THEME, candles, eventMarksSettings: { showShort: false } })
  session.sync({ activeLayerIds: [LIQUIDATION_EVENT_MARKS_ID], selectionReady: true, intervalMs: MIN })
  for (const event of [liq(10_000, 'long', 42_100, 1_000_000), liq(20_000, 'short', 42_300, 5_000_000), liq(30_000, 'long', 42_200, 100_000)]) fx.binance.emitLiquidation(event)
  const filtered = session.snapshot()
  same([filtered.frames[LIQUIDATION_EVENT_MARKS_ID].markers, filtered.statuses[LIQUIDATION_EVENT_MARKS_ID].detail], [[
    { time: T0, price: 42_100, position: 'atPriceMiddle', shape: 'arrowDown', color: THEME.long, size: 2.5 },
    { time: T0, price: 42_200, position: 'atPriceMiddle', shape: 'arrowDown', color: THEME.long, size: 1 },
  ], 'events 3 · markers 2 · skipped 0'], 'saved event marks settings filter live markers by side and notional threshold without counting them as skipped')
  session.dispose()
  eq(fx.binance.activeLiquidations(), 0, 'disposing a settings-filtered session releases the liquidations stream')
}

// Shared engine subscriptions, late consumers, wallet sync across sessions and last-consumer release.
{
  const fx = fixtureRuntime({ venue: 'hyperliquid', address: ADDRESS })
  const first = fx.runtime.createSession({ colors: THEME, candles })
  first.sync({ activeLayerIds: ALL_LAYERS, selectionReady: true, intervalMs: MIN, visibility: Object.fromEntries(ALL_LAYERS.map((id) => [id, true])) })
  eq(first.snapshot().wallet?.venue, 'hyperliquid', 'a session starts from the shared tracked wallet selection')
  eq(fx.hyperliquid.activeFills(), 1, 'the first session opens the Hyperliquid fill stream')
  for (const item of [fill('hyperliquid', 10_000, 'buy', 42_100, 'a')]) fx.hyperliquid.emitFill(item)
  fx.marketlens.emitPriceLevels(priceSnapshot('liquidation', [level('liquidation', 'long', 41_900)]))
  const second = fx.runtime.createSession({ colors: THEME, candles })
  second.sync({ activeLayerIds: ALL_LAYERS, selectionReady: true, intervalMs: MIN, visibility: Object.fromEntries(ALL_LAYERS.map((id) => [id, true])) })
  same([fx.binance.liquidationRecords.length, fx.marketlens.priceLevelRecords.length, fx.hyperliquid.fillRecords.length], [1, 3, 1], 'a second chart session shares the same engine streams without extra upstream subscriptions')
  same([second.snapshot().statuses[LIQUIDATION_LEVELS_ID].status, second.snapshot().frames[LIQUIDATION_LEVELS_ID].series[0].points.length], ['live', 4], 'shared Price Levels consumers replay the latest snapshot')
  same([second.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].status, second.snapshot().statuses[POSITION_MARKERS_ID].status], ['loading', 'loading'], 'shared completed-event streams start fresh for late consumers without replaying old events')
  fx.hyperliquid.emitFill(fill('hyperliquid', 20_000, 'sell', 42_200, 'b'))
  fx.binance.emitLiquidation(liq(10_000, 'short', 42_300, 500))
  same([first.snapshot().statuses[POSITION_MARKERS_ID].detail, second.snapshot().statuses[POSITION_MARKERS_ID].detail, first.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].status, second.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].status], ['fills 2 · markers 2 · buy 1 · sell 1 · skipped 0', 'fills 1 · markers 1 · buy 0 · sell 1 · skipped 0', 'live', 'live'], 'matching chart sessions receive subsequent fills and liquidation events from one upstream')
  fx.runtime.setWallet({ venue: 'lighter', address: ADDRESS })
  same([fx.hyperliquid.fillRecords[0].unsubscribes, fx.lighter.activeFills(), first.snapshot().statuses[POSITION_MARKERS_ID].source, second.snapshot().statuses[POSITION_MARKERS_ID].source], [1, 1, `lighter · accountFills · BTC · ${ADDRESS}`, `lighter · accountFills · BTC · ${ADDRESS}`], 'live wallet venue selection routes every chart session to the Lighter stream and releases Hyperliquid')
  fx.lighter.emitFill({ ...fill('lighter', 5_000, 'buy', 42_050, 'l-1'), venue: 'lighter' })
  same([first.snapshot().frames[POSITION_MARKERS_ID].markers?.length, second.snapshot().frames[POSITION_MARKERS_ID].markers?.length, first.snapshot().statuses[POSITION_MARKERS_ID].status], [1, 1, 'live'], 'Lighter fills reach every chart session after the venue switch')
  const recordCount = fx.lighter.fillRecords.length
  fx.runtime.setWallet({ venue: 'lighter', address: ADDRESS })
  eq(fx.lighter.fillRecords.length, recordCount, 'selecting the same shared wallet is a no-op')
  fx.runtime.setWallet(null)
  same([fx.lighter.activeFills(), first.snapshot().statuses[POSITION_MARKERS_ID].status, first.snapshot().statuses[POSITION_MARKERS_ID].message, first.snapshot().frames[POSITION_MARKERS_ID].markers?.length], [0, 'unavailable', 'Select a tracked wallet to show position markers.', 0], 'clearing the shared wallet releases streams and reports unavailable for every chart')
  fx.runtime.setWallet({ venue: 'hyperliquid', address: ADDRESS })
  eq(fx.hyperliquid.activeFills(), 1, 'reselecting a wallet reopens the shared upstream once')
  fx.runtime.setWallet({ venue: 'hyperliquid', address: `0x${'1'.repeat(64)}` } as never)
  same([first.snapshot().statuses[POSITION_MARKERS_ID].status, first.snapshot().statuses[POSITION_MARKERS_ID].message, first.snapshot().statuses[POSITION_MARKERS_ID].source], ['unavailable', 'Tracked wallet selection must be a read-only public address for a supported venue.', 'accountFills · BTC'], 'invalid or credential-shaped wallet selections are rejected without opening a stream')
  fx.runtime.setWallet({ venue: 'hyperliquid', address: ADDRESS })
  first.setCandles([]); second.setCandles([])
  same([first.snapshot().frames[AGGREGATED_LIQUIDATIONS_ID].series[0].points.length, first.snapshot().frames[LIQUIDATION_EVENT_MARKS_ID].markers?.length], [0, 0], 'missing candles clear mapped data for a session')
  first.setCandles(candles); second.setCandles(candles)
  second.dispose()
  same([fx.binance.activeLiquidations(), fx.marketlens.activePriceLevels(), fx.hyperliquid.activeFills()], [1, 3, 1], 'disposing one shared session keeps the upstream alive for the remaining consumer')
  fx.binance.emitLiquidation(liq(20_000, 'long', 42_000, 100)); fx.hyperliquid.emitFill(fill('hyperliquid', 20_000, 'buy', 42_000, 'c'))
  check(first.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].status === 'live' && first.snapshot().statuses[POSITION_MARKERS_ID].status === 'live', 'the remaining shared consumer keeps streaming after the sibling disposes')
  first.dispose()
  same([fx.binance.activeLiquidations(), fx.marketlens.activePriceLevels(), fx.hyperliquid.activeFills(), fx.binance.liquidationRecords[0].unsubscribes, fx.hyperliquid.fillRecords.at(-1)?.unsubscribes], [0, 0, 0, 1, 1], 'disposing the last consumer stops each shared upstream once')
}

// Lifecycle: empty selection, layer removal, per-family release, candles and interval sync.
{
  const fx = fixtureRuntime({ venue: 'hyperliquid', address: ADDRESS }), session = fx.runtime.createSession({ colors: THEME, candles })
  session.sync({ activeLayerIds: ALL_LAYERS, selectionReady: false, intervalMs: undefined, visibility: Object.fromEntries(ALL_LAYERS.map((id) => [id, true])) })
  const idle = session.snapshot()
  check(Object.values(idle.statuses).every((status) => status.status === 'idle' && status.statusLabel === LAYER_STATUS_LABELS.idle && status.message === 'Select Exchange, Symbol and Timeframe to load layers.'), 'an incomplete chart selection reports idle status with the selection message')
  check(Object.values(idle.frames).every((frame) => frame.descriptors.length === 0 || frame.series.every((series) => series.points.length === 0)), 'an incomplete selection clears layer frames')
  same([fx.binance.activeLiquidations(), fx.marketlens.activePriceLevels(), fx.hyperliquid.activeFills()], [0, 0, 0], 'an incomplete selection opens no layer streams')
  session.sync({ activeLayerIds: ALL_LAYERS, selectionReady: true, intervalMs: MIN, visibility: Object.fromEntries(ALL_LAYERS.map((id) => [id, true])) })
  same([fx.binance.activeLiquidations(), fx.marketlens.activePriceLevels(), fx.hyperliquid.activeFills()], [1, 3, 1], 'a complete selection starts all layer families')
  session.sync({ activeLayerIds: [LIQUIDATION_LEVELS_ID, STOP_LOSS_LEVELS_ID, TAKE_PROFIT_LEVELS_ID, POSITION_MARKERS_ID], selectionReady: true, intervalMs: MIN })
  same([fx.binance.activeLiquidations(), fx.marketlens.activePriceLevels(), fx.hyperliquid.activeFills()], [0, 3, 1], 'removing both liquidation layers releases the liquidations stream only')
  session.sync({ activeLayerIds: [POSITION_MARKERS_ID], selectionReady: true, intervalMs: MIN })
  same([fx.marketlens.activePriceLevels(), fx.hyperliquid.activeFills()], [0, 1], 'removing all price level layers releases the three MarketLens streams only')
  session.sync({ activeLayerIds: [], selectionReady: true, intervalMs: MIN })
  same([fx.hyperliquid.activeFills(), Object.keys(session.snapshot().frames).length, Object.keys(session.snapshot().statuses).length], [0, 0, 0], 'removing the position markers layer releases its stream and drops frames/statuses')
  session.sync({ activeLayerIds: [AGGREGATED_LIQUIDATIONS_ID], selectionReady: true, intervalMs: MIN })
  same([fx.binance.liquidationRecords.length, fx.binance.activeLiquidations(), Object.keys(session.snapshot().statuses)], [2, 1, [AGGREGATED_LIQUIDATIONS_ID]], 're-adding one liquidation layer opens one shared stream and reports only attached layer IDs')
  fx.binance.emitLiquidation(liq(10_000, 'long', 42_100, 1000)); fx.binance.emitLiquidation(liq(40_000, 'short', 42_400, 400))
  check(session.snapshot().frames[AGGREGATED_LIQUIDATIONS_ID].series[1].points.length === 1, 'one-minute aggregation folds both events into a single short bucket')
  session.setIntervalMs(30_000)
  same(session.snapshot().frames[AGGREGATED_LIQUIDATIONS_ID].series.map((series) => series.points), [
    [{ time: T0, value: -1000 }], [{ time: T0 + 30_000, value: 400 }],
  ], 'switching interval to 30 seconds splits events into distinct buckets')
  session.setCandles([])
  same(session.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].status, 'live', 'aggregated histogram stays live without candles')
  session.sync({ activeLayerIds: [AGGREGATED_LIQUIDATIONS_ID], selectionReady: false, intervalMs: undefined })
  same([fx.binance.activeLiquidations(), session.snapshot().statuses[AGGREGATED_LIQUIDATIONS_ID].status], [0, 'idle'], 'losing the candle selection releases the stream and returns the layer idle')
  session.dispose()
}

// Chart analysis state integration: attach, update data/markers, visibility, reorder and removal controls.
{
  const instance = 'layer-runtime-state-test'
  attachAnalysisLayer(instance, aggregatedAttachment); attachAnalysisLayer(instance, eventAttachment); attachAnalysisLayer(instance, levelAttachment); attachAnalysisLayer(instance, positionAttachment)
  same(chartAnalysisState(instance).layers.map((layer) => layer.attachment.id), [AGGREGATED_LIQUIDATIONS_ID, LIQUIDATION_EVENT_MARKS_ID, LIQUIDATION_LEVELS_ID, POSITION_MARKERS_ID], 'layer attachments register into shared chart analysis state')
  setAnalysisLayerData(instance, AGGREGATED_LIQUIDATIONS_ID, LIQUIDATION_DESCRIPTORS, [{ key: 'long', points: [{ time: T0, value: -10 }] }, { key: 'short', points: [] }])
  setAnalysisLayerMarkers(instance, POSITION_MARKERS_ID, [{ time: T0, price: 42_000, position: 'atPriceMiddle', shape: 'arrowUp', color: THEME.long }])
  same([chartAnalysisState(instance).layers[0].series[0].points, chartAnalysisState(instance).layers[3].markers?.[0].shape], [[{ time: T0, value: -10 }], 'arrowUp'], 'layer data and marker state updates flow through shared analysis state')
  setAnalysisLayerVisible(instance, POSITION_MARKERS_ID, false)
  eq(chartAnalysisState(instance).layers[3].attachment.visible, false, 'layer visibility controls toggle analysis attachments')
  reorderAnalysisLayer(instance, AGGREGATED_LIQUIDATIONS_ID, 'up')
  same([chartAnalysisState(instance).layers[0].attachment.paneOrder, orderedPaneSlots(chartAnalysisState(instance).layers).map((slot) => slot.price ? 'price' : slot.id)], [-1, [AGGREGATED_LIQUIDATIONS_ID, 'price']], 'pane-order controls reorder layer panes in analysis state')
  removeAnalysisLayer(instance, LIQUIDATION_LEVELS_ID)
  check(!chartAnalysisState(instance).layers.some((layer) => layer.attachment.id === LIQUIDATION_LEVELS_ID) && chartAnalysisState(instance).layers.length === 3, 'removal controls drop one layer while preserving sibling layers')
}

// Chart host adapter: marker plugins, visibility, per-layer palettes and pane lifecycle.
{
  interface FakePane { height: number; paneIndex(): number; moveTo(index: number): void; getHeight(): number; setHeight(height: number): void; addSeries(definition: unknown, options: Record<string, unknown>): never; getHTMLElement(): null }
  const panes: FakePane[] = []
  const allSeries: Array<{ definition: unknown; options: Record<string, unknown>; data: unknown[]; setData(data: unknown[]): void; applyOptions(options: Record<string, unknown>): void; getPane(): unknown }> = []
  const moveLog: number[] = [], markerPluginRecords: Array<{ markers: unknown[]; setCalls: number; detached: number }> = [], markerPlugins: Array<{ setMarkers(markers: unknown[]): void; detach(): void }> = []
  const createSeries = (definition: unknown, options: Record<string, unknown>, pane: unknown) => {
    const record = { definition, options: { ...options }, data: [] as unknown[], setData(data: unknown[]) { record.data = data }, applyOptions(next: Record<string, unknown>) { record.options = { ...record.options, ...next } }, getPane: () => pane }
    allSeries.push(record)
    return record
  }
  const createPane = (index: number): FakePane => {
    const record: FakePane = {
      height: 200,
      paneIndex: () => panes.indexOf(record),
      moveTo(target: number) { const from = panes.indexOf(record); if (from === target || target < 0 || target >= panes.length) return; moveLog.push(target); panes.splice(from, 1); panes.splice(target, 0, record) },
      getHeight: () => record.height,
      setHeight(height: number) { record.height = height },
      addSeries(definition: unknown, options: Record<string, unknown>) { return createSeries(definition, options, record) as never },
      getHTMLElement: () => null,
    }
    panes.splice(index, 0, record)
    return record
  }
  const pricePane = createPane(0)
  const chart = {
    panes: () => [...panes],
    addPane: (_atBottom?: boolean) => createPane(panes.length),
    removePane: (index: number) => { panes.splice(index, 1) },
    addSeries: (definition: unknown, options: Record<string, unknown>, paneIndex = 0) => createSeries(definition, options, panes[paneIndex]),
    removeSeries: (api: unknown) => { const index = allSeries.indexOf(api as typeof allSeries[number]); if (index >= 0) allSeries.splice(index, 1) },
    subscribeClick: () => {}, unsubscribeClick: () => {},
  }
  const priceSeries = createSeries('candles', {}, pricePane)
  const lwc = {
    LineSeries: 'Line', AreaSeries: 'Area', HistogramSeries: 'Histogram',
    createSeriesMarkers: (_series: unknown, markers: unknown[]) => {
      const record = { markers: [...markers], setCalls: 1, detached: 0 }
      const plugin = { setMarkers(next: unknown[]) { record.markers = [...next]; record.setCalls += 1 }, detach() { record.detached += 1 } }
      markerPluginRecords.push(record); markerPlugins.push(plugin)
      return plugin
    },
  }
  const host = createChartAnalysisHost({ chart: chart as never, priceSeries: priceSeries as never, lwc: lwc as never })
  const palette = chartLayerAnalysisColors(themedColors)
  host.applyColors({ series: palette.series, paneSeparator: palette.paneSeparator, paneSeparatorHover: palette.paneSeparatorHover, lineWidth: palette.lineWidth, layers: palette.layers })
  const overlayIndicator: ChartLayerSeries = { attachment: { id: 'ema-1', moduleId: 'ema', placement: 'overlay', settings: {}, visible: true }, descriptors: [{ key: 'value', label: 'EMA', kind: 'line' }], series: [{ key: 'value', points: [{ time: T0, value: 42_000 }] }] }
  const aggregatedLayer: ChartLayerSeries = { ...aggregatedAttachment, series: [{ key: 'long', points: [{ time: T0, value: -100 }] }, { key: 'short', points: [{ time: T0, value: 100 }] }] }
  const priceLevelLayer: ChartLayerSeries = { attachment: levelAttachment.attachment, descriptors: [{ key: 'long-0', label: 'Long 41900', kind: 'line' }, { key: 'short-0', label: 'Short 42500', kind: 'line' }, { key: 'long-1', label: 'Long 41700', kind: 'line' }, { key: 'short-1', label: 'Short 42700', kind: 'line' }], series: [{ key: 'long-0', points: [] }, { key: 'short-0', points: [] }, { key: 'long-1', points: [] }, { key: 'short-1', points: [] }] }
  const eventMarker: ChartMarker = { time: T0 + 30_000, price: 42_000, position: 'atPriceMiddle', shape: 'arrowDown', color: THEME.long }
  const positionMarker: ChartMarker = { time: T0 + 40_000, price: 42_100, position: 'atPriceMiddle', shape: 'arrowUp', color: THEME.short }
  const eventMarksLayer: ChartLayerSeries = { ...eventAttachment, markers: [eventMarker] }
  const positionMarkersLayer: ChartLayerSeries = { ...positionAttachment, markers: [positionMarker] }
  host.applyLayers([overlayIndicator, aggregatedLayer, priceLevelLayer, eventMarksLayer, positionMarkersLayer])
  check(panes.length === 2 && host.panes().map((pane) => pane.id).join(',') === 'price,aggregated-liquidations', 'pane layer adds a separate native pane below the price pane')
  const byDefinition = (definition: unknown) => allSeries.filter((series) => series.definition === definition)
  same(byDefinition('Line').map((series) => series.options.color), [palette.series[0], palette.layers[LIQUIDATION_LEVELS_ID][0], palette.layers[LIQUIDATION_LEVELS_ID][1], palette.layers[LIQUIDATION_LEVELS_ID][0], palette.layers[LIQUIDATION_LEVELS_ID][1]], 'indicator lines keep the default palette while price level slots alternate semantic long/short colors')
  same(byDefinition('Histogram').map((series) => series.options.color), [palette.layers[AGGREGATED_LIQUIDATIONS_ID][0], palette.layers[AGGREGATED_LIQUIDATIONS_ID][1]], 'aggregated liquidation histogram slots use semantic long/short colors')
  same([markerPluginRecords.length, markerPlugins.length], [2, 2], 'each visible marker layer attaches one native series markers plugin')
  same(markerPluginRecords.map((record) => record.markers), [
    [{ time: Math.floor((T0 + 30_000) / 1000), position: 'atPriceMiddle', shape: 'arrowDown', color: THEME.long, price: 42_000, size: 1 }],
    [{ time: Math.floor((T0 + 40_000) / 1000), position: 'atPriceMiddle', shape: 'arrowUp', color: THEME.short, price: 42_100, size: 1 }],
  ], 'host adapter converts layer markers from UTC milliseconds to native seconds with shapes and colors')
  const nextPosition: ChartMarker = { time: T0 + 90_000, price: 42_200, position: 'atPriceMiddle', shape: 'arrowUp', color: THEME.long, size: 2 }
  host.applyLayers([overlayIndicator, aggregatedLayer, priceLevelLayer, eventMarksLayer, { ...positionMarkersLayer, markers: [nextPosition] }])
  same([markerPluginRecords.length, markerPluginRecords[1].setCalls, markerPluginRecords[1].markers[0]].slice(0, 3), [2, 2, { time: Math.floor((T0 + 90_000) / 1000), position: 'atPriceMiddle', shape: 'arrowUp', color: THEME.long, price: 42_200, size: 2 }], 'marker updates reuse the native plugin through setMarkers')
  host.applyLayers([overlayIndicator, aggregatedLayer, priceLevelLayer, eventMarksLayer, { ...positionMarkersLayer, attachment: { ...positionMarkersLayer.attachment, visible: false } }])
  same([markerPluginRecords[1].detached, markerPluginRecords[0].detached], [1, 0], 'hiding a marker layer detaches only its native plugin')
  host.applyLayers([overlayIndicator, aggregatedLayer, priceLevelLayer, eventMarksLayer, positionMarkersLayer])
  same([markerPluginRecords.length, markerPluginRecords[2].markers.length], [3, 1], 'showing a marker layer re-attaches a native plugin with current markers')
  host.applyColors({ series: ['#aaa'], paneSeparator: 'sep', paneSeparatorHover: 'hover', lineWidth: 3, layers: { [AGGREGATED_LIQUIDATIONS_ID]: ['#L2', '#S2'], [LIQUIDATION_LEVELS_ID]: ['#L2', '#S2'] } })
  same([allSeries.find((series) => series.definition === 'Line')!.options.color, byDefinition('Histogram').map((series) => series.options.color)], ['#aaa', ['#L2', '#S2']], 'theme updates recolor default indicator lines and semantic layer series')
  host.applyLayers([overlayIndicator, priceLevelLayer, eventMarksLayer, positionMarkersLayer])
  same([panes.length, host.panes().map((pane) => pane.id).join(',')], [1, 'price'], 'removing a pane layer removes its native pane')
  host.dispose()
  same(markerPluginRecords.map((record) => record.detached), [1, 1, 1], 'host disposal detaches every native marker plugin')
}

// Source boundaries and shipped chart/UI wiring.
const toolSource = readFileSync(new URL('../candlestick/CandlestickChartTool.tsx', import.meta.url), 'utf8')
const toolRuntimeSource = toolSource.replace(/import type[\s\S]*?from 'lightweight-charts'\n/, '')
check(!/from\s*['"]lightweight-charts['"]|(?<!typeof )import\(\s*['"]lightweight-charts['"]\s*\)/.test(toolRuntimeSource.replace(/import\(\s*['"]lightweight-charts['"]\s*\)/g, 'dynamic()')), 'chart Tool keeps Lightweight Charts dynamically imported only')
check(toolSource.includes("import('lightweight-charts')") && !/(?:from|import\()\s*['"]ccxt/i.test(toolSource), 'chart Tool preserves the lazy chart library boundary and has no CCXT import')
check(toolSource.includes("analysisMenuOptions('layer'") && toolSource.includes('createChartLayerAttachment('), 'chart Header adds a Layers menu over the static layer registration')
check(toolSource.includes('chartLayerRuntime.createSession()') && toolSource.includes('session.sync({') && toolSource.includes('session.dispose()'), 'chart Body owns one layer session lifecycle per chart instance')
check(toolSource.includes('layerSessionRef.current?.setCandles(') && toolSource.includes('timeframeIntervalMs('), 'chart Body feeds shared candles and interval mapping into the layer session')
check(toolSource.includes('WalletPicker') && toolSource.includes('chartLayerRuntime.setWallet('), 'chart Body mounts the existing wallet picker and forwards live tracked-wallet selections')
check(toolSource.includes('chartLayerAnalysisColors(') && toolSource.includes('setAnalysisLayerData(') && toolSource.includes('setAnalysisLayerMarkers('), 'chart Tool wires layer palettes, series, descriptors and markers into the chart analysis host')
const runtimeSource = readFileSync(new URL('./layerRuntime.ts', import.meta.url), 'utf8')
check(!/from\s*['"](?:lightweight-charts|ccxt)/.test(runtimeSource) && !/(?<!createCcxtLazyLoader\()import\(\s*['"]lightweight-charts['"]\s*\)/.test(runtimeSource), 'layer runtime has no static chart-library or CCXT import')
check(/createCcxtLazyLoader[<(]/.test(runtimeSource) && /import\('ccxt\/pro\/(?:hyperliquid|lighter)\.js'\)/.test(runtimeSource), 'layer runtime keeps CCXT imports lazy through the shared loader')
check(runtimeSource.includes('quietExchange(') && runtimeSource.includes("'unWatchMyTrades'") && runtimeSource.includes("'unWatchLiquidations'"), 'layer runtime suppresses racing async unwatch sends before socket close')
check(!/\bWebSocket\b/.test(runtimeSource), 'layer runtime opens no direct WebSocket')
check(runtimeSource.includes('createLiquidationLayers(') && runtimeSource.includes('createPriceLevelsLayers(') && runtimeSource.includes('createPositionMarkersLayers('), 'layer runtime reuses all three existing layer controllers')
check(runtimeSource.includes('createLiquidationsEngine(') && runtimeSource.includes('createPriceLevelsEngine(') && runtimeSource.includes('createAccountFillsEngine('), 'layer runtime reuses the shared Liquidations, Price Levels and Account Fills engines')
check(runtimeSource.includes('createBinanceUsdmConnector(') && runtimeSource.includes('createMarketLensConnector(') && runtimeSource.includes('createHyperliquidConnector(') && runtimeSource.includes('createLighterConnector('), 'layer runtime uses the existing Binance, MarketLens, Hyperliquid and Lighter connectors')
check(runtimeSource.includes('runtime.subscribeWallet(') && runtimeSource.includes('positionController?.setWallet('), 'layer runtime keeps live wallet selections synchronized across chart sessions')
const uiSource = readFileSync(new URL('../../ui/chart/ChartAnalysisUi.tsx', import.meta.url), 'utf8')
check(uiSource.includes('data-layer-source=') && uiSource.includes('data-layer-source-select=') && uiSource.includes('data-layer-message=') && uiSource.includes('data-layer-detail='), 'LayerSurface renders generic layer source, source select, message and detail controls')
check(uiSource.includes('data-layer-visible=') && uiSource.includes('data-layer-move=') && uiSource.includes('data-layer-remove=') && uiSource.includes('data-layer-status='), 'LayerSurface preserves visibility, pane-order, removal and status controls')
check(!/\b(?:ema|rsi|cvd|vwap|liquidation)\b/i.test(uiSource), 'chart analysis UI remains generic after layer controls')

// Default runtime shape stays browser-safe on import without opening streams.
check(Array.isArray(CHART_LAYER_MODULES) && CHART_LAYER_MODULES.length === 6 && DEFAULT_LAYER_THEME.long.length > 0 && typeof chartLayerRuntime.createSession === 'function', 'shipped layer runtime singleton exposes sessions and default theme tokens')

console.log(`PASS: chart layer runtime checks (${checks} assertions)`)
