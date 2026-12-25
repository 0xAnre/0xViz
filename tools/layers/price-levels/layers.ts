import type { AnalysisPoint, AnalysisSeries, AnalysisSeriesDescriptor, Candle, LayerAttachment, PriceLevel, PriceLevelProfile, PriceLevelSide, PriceLevelsSnapshot, PriceLevelsSubscription } from '../../../contracts/index.ts'
import type { PriceLevelsEngine, PriceLevelsStreamRequest, StreamSettings } from '../../../engine/index.ts'

export const LIQUIDATION_LEVELS_ID = 'liquidation-levels', STOP_LOSS_LEVELS_ID = 'stop-loss-levels', TAKE_PROFIT_LEVELS_ID = 'take-profit-levels'
export const LIQUIDATION_LEVELS_NAME = 'Liquidation Levels', STOP_LOSS_LEVELS_NAME = 'Stop Loss Levels', TAKE_PROFIT_LEVELS_NAME = 'Take Profit Levels'
export interface PriceLevelsProfileLayer { readonly id: string; readonly label: string; readonly profile: PriceLevelProfile }
/** One price-pane overlay layer per Price Levels profile, in display order. */
export const PRICE_LEVELS_LAYERS: readonly PriceLevelsProfileLayer[] = [{ id: LIQUIDATION_LEVELS_ID, label: LIQUIDATION_LEVELS_NAME, profile: 'liquidation' }, { id: STOP_LOSS_LEVELS_ID, label: STOP_LOSS_LEVELS_NAME, profile: 'stop-loss' }, { id: TAKE_PROFIT_LEVELS_ID, label: TAKE_PROFIT_LEVELS_NAME, profile: 'take-profit' }]
export interface PriceLevelsTheme { readonly long: string; readonly short: string }
export interface PriceLevelsColors extends PriceLevelsTheme { readonly paneSeparator: string; readonly paneSeparatorHover: string; readonly lineWidth?: number }
export interface PriceLevelsAnalysisColors { readonly series: readonly string[]; readonly paneSeparator: string; readonly paneSeparatorHover: string; readonly lineWidth?: number }
/** Theme-aware semantic palette: long level slots use the --long token, short level slots the --short token. */
export function priceLevelsAnalysisColors(colors: PriceLevelsColors): PriceLevelsAnalysisColors {
  return { series: [colors.long, colors.short], paneSeparator: colors.paneSeparator, paneSeparatorHover: colors.paneSeparatorHover, ...(colors.lineWidth === undefined ? {} : { lineWidth: colors.lineWidth }) }
}
export interface PriceLevelsSeriesDescriptor extends AnalysisSeriesDescriptor { readonly side: PriceLevelSide; readonly price?: number }
export interface PriceLevelsLayer { readonly attachment: LayerAttachment; readonly descriptors: readonly PriceLevelsSeriesDescriptor[]; readonly series: readonly AnalysisSeries[] }
export type CandleOpenTime = Pick<Candle, 'openTime'>
export interface PriceLevelsMapping { readonly descriptors: readonly PriceLevelsSeriesDescriptor[]; readonly series: readonly AnalysisSeries[]; readonly levelCount: number; readonly longCount: number; readonly shortCount: number; readonly pointCount: number; readonly skippedCount: number }
const finitePositive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0
const isProfile = (value: unknown): value is PriceLevelProfile => value === 'liquidation' || value === 'stop-loss' || value === 'take-profit'
/** Normalised runtime guard for malformed or partial current price levels. */
export function isValidPriceLevel(level: PriceLevel | null | undefined): level is PriceLevel {
  return level !== null && level !== undefined && isProfile(level.profile) && (level.side === 'long' || level.side === 'short') && Number.isFinite(level.timestamp) && level.timestamp >= 0 && finitePositive(level.price) && finitePositive(level.quantity)
}
/** Maps current levels into alternating long/short line slots across loaded candle open times; a missing side keeps an empty placeholder slot. */
export function mapPriceLevels(levels: readonly PriceLevel[], candles: readonly CandleOpenTime[]): PriceLevelsMapping {
  const times = [...new Set(candles.map((candle) => candle.openTime).filter((time) => Number.isFinite(time)))].sort((left, right) => left - right)
  const long: PriceLevel[] = [], short: PriceLevel[] = []
  let skippedCount = 0
  for (const level of levels) {
    if (!isValidPriceLevel(level)) { skippedCount += 1; continue }
    if (level.side === 'long') long.push(level); else short.push(level)
  }
  const byPrice = (left: PriceLevel, right: PriceLevel): number => left.price - right.price || left.timestamp - right.timestamp
  long.sort(byPrice); short.sort(byPrice)
  const descriptors: PriceLevelsSeriesDescriptor[] = [], series: AnalysisSeries[] = [], slots = Math.max(long.length, short.length)
  let pointCount = 0
  for (let index = 0; index < slots; index += 1) {
    for (const side of ['long', 'short'] as const) {
      const level: PriceLevel | undefined = (side === 'long' ? long : short)[index], key = `${side}-${index}`, sideLabel = side === 'long' ? 'Long' : 'Short'
      const points: AnalysisPoint[] = level && times.length > 0 ? times.map((time) => ({ time, value: level.price })) : []
      descriptors.push({ key, label: level ? `${sideLabel} ${level.price}` : `${sideLabel} level`, kind: 'line', side, ...(level ? { price: level.price } : {}) })
      series.push({ key, points }); pointCount += points.length
    }
  }
  return { descriptors, series, levelCount: long.length + short.length, longCount: long.length, shortCount: short.length, pointCount, skippedCount }
}
export type PriceLevelsLayerState = 'idle' | 'loading' | 'live' | 'error' | 'unavailable'
export interface PriceLevelsSource { readonly connectorId: string; readonly dataType: 'priceLevels'; readonly instrument: string; readonly profile: PriceLevelProfile }
export interface PriceLevelsLayerStatus { readonly id: string; readonly label: string; readonly profile: PriceLevelProfile; readonly source: PriceLevelsSource; readonly status: PriceLevelsLayerState; readonly message?: string; readonly levelCount: number; readonly longCount: number; readonly shortCount: number; readonly pointCount: number; readonly skippedCount: number; readonly updatedAt?: number }
export interface PriceLevelsLayersSnapshot { readonly layers: readonly PriceLevelsLayer[]; readonly statuses: readonly PriceLevelsLayerStatus[] }
export interface PriceLevelsLayersOptions { readonly engine: PriceLevelsEngine; readonly connectorId: string; readonly instrument: string; readonly settings?: StreamSettings; readonly candles?: readonly CandleOpenTime[] }
export interface PriceLevelsLayersController { snapshot(): PriceLevelsLayersSnapshot; subscribe(listener: (snapshot: PriceLevelsLayersSnapshot) => void): () => void; start(): void; stop(): void; setCandles(candles: readonly CandleOpenTime[]): void; setVisible(layerId: string, visible: boolean): void }
/** One shared Engine stream per profile feeds all three overlay layers; snapshots are immutable and computed once per update. */
export function createPriceLevelsLayers(options: PriceLevelsLayersOptions): PriceLevelsLayersController {
  const listeners = new Set<(snapshot: PriceLevelsLayersSnapshot) => void>(), visibility = new Map(PRICE_LEVELS_LAYERS.map((layer) => [layer.id, true]))
  const layerIds = new Set(PRICE_LEVELS_LAYERS.map((layer) => layer.id))
  let candles = [...(options.candles ?? [])], snapshots: Partial<Record<PriceLevelProfile, PriceLevelsSnapshot>> = {}, errors: Partial<Record<PriceLevelProfile, string>> = {}
  let started = false, unavailable: string | undefined, subscriptions: PriceLevelsSubscription[] = []
  const invalidReason = (): string | undefined => !options.connectorId.trim() || !options.instrument.trim() ? 'Select a connector and instrument for price levels.' : undefined
  const build = (): PriceLevelsLayersSnapshot => {
    const layers: PriceLevelsLayer[] = [], statuses: PriceLevelsLayerStatus[] = []
    for (const definition of PRICE_LEVELS_LAYERS) {
      const snapshot = snapshots[definition.profile], levels = snapshot?.levels ?? [], mapping = mapPriceLevels(levels, candles), error = errors[definition.profile]
      const attachment: LayerAttachment = { id: definition.id, moduleId: definition.id, placement: 'overlay', settings: { profile: definition.profile }, visible: visibility.get(definition.id) ?? true }
      layers.push({ attachment, descriptors: mapping.descriptors, series: mapping.series })
      let status: PriceLevelsLayerState = started ? 'loading' : 'idle', message: string | undefined
      if (started) {
        if (error !== undefined) { status = 'error'; message = error }
        else if (unavailable !== undefined) { status = 'unavailable'; message = unavailable }
        else if (snapshot !== undefined) {
          if (mapping.levelCount > 0 && mapping.pointCount === 0) { status = 'unavailable'; message = 'No candles loaded to place price levels.' }
          else { status = 'live'; if (mapping.levelCount === 0) message = mapping.skippedCount > 0 ? 'No valid current levels in this profile.' : 'No current levels in this profile.' }
        } else message = `Waiting for price levels from ${definition.profile}…`
      }
      const updatedAt = snapshot !== undefined && Number.isFinite(snapshot.timestamp) ? snapshot.timestamp : undefined
      statuses.push({ id: definition.id, label: definition.label, profile: definition.profile, source: { connectorId: options.connectorId, dataType: 'priceLevels', instrument: options.instrument, profile: definition.profile }, status, ...(message === undefined ? {} : { message }),
        levelCount: mapping.levelCount, longCount: mapping.longCount, shortCount: mapping.shortCount, pointCount: mapping.pointCount, skippedCount: mapping.skippedCount, ...(updatedAt === undefined ? {} : { updatedAt }) })
    }
    return { layers, statuses }
  }
  let current = build()
  const publish = (): void => { current = build(); for (const listener of [...listeners]) { try { listener(current) } catch { /* subscriber failures must not break the shared stream */ } } }
  return {
    snapshot: () => current,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    start() {
      if (started) return
      started = true; unavailable = invalidReason(); snapshots = {}; errors = {}
      if (unavailable !== undefined) { publish(); return }
      publish()
      for (const definition of PRICE_LEVELS_LAYERS) {
        const request: PriceLevelsStreamRequest = { connectorId: options.connectorId, dataType: 'priceLevels', instrument: options.instrument, profile: definition.profile, ...(options.settings === undefined ? {} : { settings: options.settings }) }
        const subscription = options.engine.subscribePriceLevels(request, {
          onPriceLevels: (snapshot) => {
            if (!started) return
            if (!snapshot || snapshot.profile !== definition.profile || !Array.isArray(snapshot.levels)) { errors[definition.profile] = `Malformed ${definition.profile} price levels snapshot.`; publish(); return }
            snapshots[definition.profile] = snapshot; delete errors[definition.profile]; publish()
          },
          onError: (cause) => { if (!started) return; errors[definition.profile] = cause instanceof Error ? cause.message : 'Price levels stream failed.'; publish() },
        })
        subscriptions.push(subscription)
      }
    },
    stop() {
      if (!started) return
      const active = subscriptions; subscriptions = []; started = false; unavailable = undefined; snapshots = {}; errors = {}
      publish(); for (const subscription of active) { try { subscription.unsubscribe() } catch { /* teardown stays isolated from the next subscription */ } }
    },
    setCandles(next) { candles = [...next]; publish() },
    setVisible(layerId, visible) { if (!layerIds.has(layerId) || visibility.get(layerId) === visible) return; visibility.set(layerId, visible); publish() },
  }
}
