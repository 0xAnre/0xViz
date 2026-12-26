import type { ISeriesApi, ISeriesMarkersPluginApi, SeriesMarker, Time, UTCTimestamp } from 'lightweight-charts'
import type { AccountFill, AccountFillSide, AccountFillsSubscription, Candle } from '../../../contracts/index.ts'
import { ACCOUNT_FILLS_INSTRUMENT, normalisePublicWalletAddress } from '../../../contracts/index.ts'
import { AccountFillsHistoryUnavailableError, normaliseAccountFillsRange, type AccountFillsRange } from '../../../contracts/accountFills.ts'
import type { AccountFillsEngine, AccountFillsHistoryRequest, AccountFillsStreamRequest } from '../../../engine/accountFillsEngine.ts'
import type { StreamSettings } from '../../../engine/index.ts'
import { TRACKED_WALLET_VENUES, loadWalletSelection, type TrackedWalletSelection } from '../../../workspace/wallets/index.ts'
import type { ChartLayerSeries } from '../../chart/chartHost.ts'

export const POSITION_MARKERS_ID = 'position-markers', POSITION_MARKERS_NAME = 'Position Markers', DEFAULT_MAX_FILLS = 4096
export interface PositionMarkersTheme { readonly long: string; readonly short: string }
export interface PositionMarkersTarget { readonly venue: string; readonly instrument: string; readonly address: string }
export type CandleOpenTime = Pick<Candle, 'openTime'>
/** One mapped marker at its corresponding candle open time and fill execution price (UTC milliseconds). */
export interface PositionMarker { readonly time: number; readonly price: number; readonly side: AccountFillSide; readonly tradeId: string }
export interface PositionMarkersMapping { readonly marks: readonly PositionMarker[]; readonly matched: number; readonly skipped: number }
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
const finitePositive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
/** Normalised runtime guard for malformed or incomplete Account Fills. */
export function isValidAccountFill(fill: AccountFill | null | undefined): fill is AccountFill {
  if (typeof fill !== 'object' || fill === null) return false
  return Number.isSafeInteger(fill.timestamp) && fill.timestamp >= 0 && nonEmpty(fill.venue) && normalisePublicWalletAddress(fill.address) !== null && nonEmpty(fill.symbol) && finitePositive(fill.price) && finitePositive(fill.quantity) && (fill.side === 'buy' || fill.side === 'sell') && nonEmpty(fill.tradeId)
}
/** Maps each Account Fill to the loaded candle containing it; malformed, unmatched or other-wallet fills are skipped and counted. */
export function mapPositionMarkers(fills: readonly AccountFill[], candles: readonly CandleOpenTime[], intervalMs: number, target?: PositionMarkersTarget): PositionMarkersMapping {
  const times = [...new Set(candles.map((candle) => candle.openTime).filter((time) => Number.isFinite(time)))].sort((left, right) => left - right)
  if (times.length === 0 || !Number.isFinite(intervalMs) || intervalMs <= 0) return { marks: [], matched: 0, skipped: fills.length }
  const expectedAddress = target === undefined ? '' : target.address.trim().toLowerCase(), marks: PositionMarker[] = []
  let skipped = 0
  for (const fill of fills) {
    if (!isValidAccountFill(fill) || (target !== undefined && (fill.venue !== target.venue || fill.symbol !== target.instrument || fill.address.trim().toLowerCase() !== expectedAddress))) { skipped += 1; continue }
    let low = 0, high = times.length - 1, found = -1
    while (low <= high) { const mid = (low + high) >> 1; if (times[mid] <= fill.timestamp) { found = mid; low = mid + 1 } else high = mid - 1 }
    if (found < 0 || fill.timestamp >= times[found] + intervalMs) { skipped += 1; continue }
    marks.push({ time: times[found], price: fill.price, side: fill.side, tradeId: fill.tradeId })
  }
  marks.sort((left, right) => left.time - right.time || left.price - right.price || left.side.localeCompare(right.side) || left.tradeId.localeCompare(right.tradeId))
  return { marks, matched: marks.length, skipped }
}
export type PositionMarkersHistoryState = 'idle' | 'loading' | 'live' | 'error' | 'unavailable'
/** Trade identity for merging historical and live fills: venue, tracked address and venue trade id. */
export const accountFillIdentity = (fill: AccountFill): string => `${fill.venue}|${fill.address.trim().toLowerCase()}|${fill.tradeId}`
export const positionMarkerColor = (side: AccountFillSide, theme: PositionMarkersTheme): string => side === 'buy' ? theme.long : theme.short
export const positionMarkerShape = (side: AccountFillSide): 'arrowUp' | 'arrowDown' => side === 'buy' ? 'arrowUp' : 'arrowDown'
export type PositionMarkersPlugin = ISeriesMarkersPluginApi<Time>
/** Maps mapped fills onto native Lightweight Charts price-anchored markers with semantic side tokens. */
export function toSeriesMarkers(marks: readonly PositionMarker[], theme: PositionMarkersTheme): SeriesMarker<Time>[] {
  return marks.map((mark) => ({ time: Math.floor(mark.time / 1000) as UTCTimestamp, position: 'atPriceMiddle', shape: positionMarkerShape(mark.side), color: positionMarkerColor(mark.side, theme), price: mark.price, size: 1 }))
}
export function updatePositionMarkers(plugin: Pick<PositionMarkersPlugin, 'setMarkers'>, marks: readonly PositionMarker[], theme: PositionMarkersTheme, visible = true): void {
  plugin.setMarkers(visible ? toSeriesMarkers(marks, theme) : [])
}
/** Creates the native markers plugin for the candle price pane; callers own detach and visibility updates. */
export function applyPositionMarkers(lwc: LightweightChartsModule, priceSeries: ISeriesApi<'Candlestick'>, marks: readonly PositionMarker[], theme: PositionMarkersTheme, visible = true): PositionMarkersPlugin {
  return lwc.createSeriesMarkers(priceSeries, visible ? toSeriesMarkers(marks, theme) : [])
}
type LightweightChartsModule = typeof import('lightweight-charts')
/** Strict runtime guard for the shared tracked-wallet selection: public address, supported venue and no credential fields. */
export function isValidWalletSelection(value: unknown): value is TrackedWalletSelection {
  return isRecord(value) && Object.keys(value).every((key) => key === 'venue' || key === 'address') && typeof value.venue === 'string' && (TRACKED_WALLET_VENUES as readonly string[]).includes(value.venue) && normalisePublicWalletAddress(value.address) !== null
}
const normaliseWallet = (value: unknown): TrackedWalletSelection | null => {
  if (!isValidWalletSelection(value)) return null
  const address = normalisePublicWalletAddress(value.address)
  return address === null ? null : { venue: value.venue, address }
}
export type PositionMarkersLayerState = 'idle' | 'loading' | 'live' | 'error' | 'unavailable'
export interface PositionMarkersSource { readonly connectorId: string; readonly dataType: 'accountFills'; readonly instrument: string; readonly address: string }
export interface PositionMarkersLayer extends ChartLayerSeries { readonly marks: readonly PositionMarker[] }
export interface PositionMarkersStatus {
  readonly id: string; readonly label: string; readonly source: PositionMarkersSource; readonly status: PositionMarkersLayerState; readonly message?: string
  readonly fillCount: number; readonly markerCount: number; readonly buyCount: number; readonly sellCount: number; readonly skippedCount: number
  readonly historyStatus: PositionMarkersHistoryState; readonly historyMessage?: string
}
export interface PositionMarkersSnapshot { readonly layer: PositionMarkersLayer; readonly status: PositionMarkersStatus }
export interface PositionMarkersOptions {
  readonly engine: AccountFillsEngine; readonly instrument?: string; readonly wallet?: TrackedWalletSelection | null; readonly settings?: StreamSettings
  readonly candles?: readonly CandleOpenTime[]; readonly intervalMs: number; readonly maxFills?: number
}
export interface PositionMarkersController {
  snapshot(): PositionMarkersSnapshot; subscribe(listener: (snapshot: PositionMarkersSnapshot) => void): () => void
  start(): void; stop(): void; setCandles(candles: readonly CandleOpenTime[]): void; setIntervalMs(intervalMs: number): void
  setWallet(wallet: TrackedWalletSelection | null): void; setVisible(layerId: string, visible: boolean): void
}
/** One shared Account Fills stream per chart feeds the marker layer; snapshots are immutable and computed once per update. */
export function createPositionMarkersLayers(options: PositionMarkersOptions): PositionMarkersController {
  const instrument = options.instrument ?? ACCOUNT_FILLS_INSTRUMENT
  const requestedMaxFills = options.maxFills, maxFills = requestedMaxFills !== undefined && Number.isFinite(requestedMaxFills) && requestedMaxFills >= 1 ? Math.floor(requestedMaxFills) : DEFAULT_MAX_FILLS
  const listeners = new Set<(snapshot: PositionMarkersSnapshot) => void>()
  let wallet = normaliseWallet(options.wallet === undefined ? loadWalletSelection() : options.wallet), invalidWallet = options.wallet !== undefined && options.wallet !== null && wallet === null
  let candles = [...(options.candles ?? [])], fills: AccountFill[] = [], intervalMs = options.intervalMs
  let started = false, visible = true, error: string | undefined, unavailable: string | undefined, subscription: AccountFillsSubscription | undefined
  const fillKeys = new Set<string>()
  let historyGeneration = 0, historyKey = '', historyStatus: PositionMarkersHistoryState = 'idle', historyMessage: string | undefined
  const invalidReason = (): string | undefined =>
    !instrument.trim() ? 'Select an instrument for position markers.'
      : !Number.isFinite(intervalMs) || intervalMs <= 0 ? 'Select a valid candle interval for position markers.'
        : wallet === null ? (invalidWallet ? 'Tracked wallet selection must be a read-only public address for a supported venue.' : 'Select a tracked wallet to show position markers.') : undefined
  const clearFills = (): void => { fills = []; fillKeys.clear() }
  const trimFills = (): void => { while (fills.length > maxFills) { const removed = fills.shift(); if (removed !== undefined && isValidAccountFill(removed)) fillKeys.delete(accountFillIdentity(removed)) } }
  /** Half-open UTC ms range spanning the loaded candles plus one interval; invalid or empty candles yield no request. */
  const historyRange = (): AccountFillsRange | undefined => {
    if (!Number.isFinite(intervalMs) || intervalMs <= 0) return undefined
    let first = Number.POSITIVE_INFINITY, last = Number.NEGATIVE_INFINITY
    for (const candle of candles) { if (!Number.isFinite(candle.openTime)) continue; first = Math.min(first, candle.openTime); last = Math.max(last, candle.openTime) }
    return Number.isFinite(first) ? normaliseAccountFillsRange({ startTime: Math.max(0, Math.trunc(first)), endTime: Math.trunc(last) + Math.trunc(intervalMs) }) ?? undefined : undefined
  }
  /** Fetches historical fills for the loaded candle range; results merge only while the wallet/venue/instrument/interval/range key is current. */
  const requestHistory = (): void => {
    const range = started && unavailable === undefined && invalidReason() === undefined ? historyRange() : undefined
    const key = wallet === null || range === undefined ? '' : JSON.stringify([wallet.venue, wallet.address, instrument, intervalMs, range.startTime, range.endTime])
    if (key === historyKey) return
    historyKey = key; historyGeneration += 1; historyMessage = undefined
    if (key === '' || wallet === null || range === undefined) { historyStatus = 'idle'; return }
    const request: AccountFillsHistoryRequest = { connectorId: wallet.venue, instrument, address: wallet.address, startTime: range.startTime, endTime: range.endTime }
    const generation = historyGeneration, expectedAddress = request.address.toLowerCase()
    historyStatus = 'loading'
    const settle = (next: PositionMarkersHistoryState, message?: string, incoming?: readonly AccountFill[]): void => {
      if (generation !== historyGeneration || !started) return
      if (incoming !== undefined) {
        for (const fill of [...incoming].sort((a, b) => a.timestamp - b.timestamp)) {
          if (!isValidAccountFill(fill) || fill.venue !== request.connectorId || fill.symbol !== instrument || fill.address.trim().toLowerCase() !== expectedAddress || fill.timestamp < request.startTime || fill.timestamp >= request.endTime) continue
          const identity = accountFillIdentity(fill); if (fillKeys.has(identity)) continue
          fillKeys.add(identity); fills.push(fill)
        }
        fills.sort((a, b) => a.timestamp - b.timestamp); trimFills()
      }
      historyStatus = next; historyMessage = message; publish()
    }
    options.engine.fetchAccountFillsHistory(request).then(
      (incoming) => settle('live', undefined, incoming),
      (cause: unknown) => settle(cause instanceof AccountFillsHistoryUnavailableError ? 'unavailable' : 'error', cause instanceof Error && cause.message !== '' ? cause.message : 'Historical account fills failed.'),
    )
  }
  const build = (): PositionMarkersSnapshot => {
    const target = wallet === null ? undefined : { venue: wallet.venue, instrument, address: wallet.address }
    const mapping = mapPositionMarkers(fills, candles, intervalMs, target), buyCount = mapping.marks.filter((mark) => mark.side === 'buy').length
    const layer: PositionMarkersLayer = { attachment: { id: POSITION_MARKERS_ID, moduleId: POSITION_MARKERS_ID, placement: 'overlay', settings: { instrument, intervalMs }, visible }, descriptors: [], series: [], marks: mapping.marks }
    let status: PositionMarkersLayerState = started ? 'loading' : 'idle', message: string | undefined
    if (started) {
      if (error !== undefined) { status = 'error'; message = error }
      else if (unavailable !== undefined) { status = 'unavailable'; message = unavailable }
      else if (fills.length > 0 && candles.length === 0) { status = 'unavailable'; message = 'No candles loaded to place position markers.' }
      else {
        if (fills.length > 0) status = 'live'; else message = 'Waiting for account fills…'
        if ((historyStatus === 'error' || historyStatus === 'unavailable') && historyMessage !== undefined) message = historyMessage
      }
    }
    const source: PositionMarkersSource = { connectorId: wallet?.venue ?? '', dataType: 'accountFills', instrument, address: wallet?.address ?? '' }
    return {
      layer, status: { id: POSITION_MARKERS_ID, label: POSITION_MARKERS_NAME, source, status, ...(message === undefined ? {} : { message }), historyStatus, ...(historyMessage === undefined ? {} : { historyMessage }), fillCount: fills.length, markerCount: mapping.matched, buyCount, sellCount: mapping.marks.length - buyCount, skippedCount: mapping.skipped },
    }
  }
  let current = build()
  const publish = (): void => { current = build(); for (const listener of [...listeners]) { try { listener(current) } catch { /* subscriber failures must not break the shared stream */ } } }
  const releaseStream = (): void => { const active = subscription; subscription = undefined; try { active?.unsubscribe() } catch { /* teardown stays isolated from the next subscription */ } }
  const openStream = (): void => {
    if (wallet === null) return
    const request: AccountFillsStreamRequest = { connectorId: wallet.venue, dataType: 'accountFills', instrument, address: wallet.address, ...(options.settings === undefined ? {} : { settings: options.settings }) }
    subscription = options.engine.subscribeAccountFills(request, {
      onAccountFill: (fill) => { if (!started) return; const identity = isValidAccountFill(fill) ? accountFillIdentity(fill) : undefined; if (identity !== undefined) { if (fillKeys.has(identity)) return; fillKeys.add(identity) } fills.push(fill); trimFills(); error = undefined; publish() },
      onError: (cause) => { if (!started) return; error = cause instanceof Error ? cause.message : 'Account Fills stream failed.'; publish() },
    })
  }
  return {
    snapshot: () => current,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    start() {
      if (started) return
      started = true; clearFills(); error = undefined; unavailable = invalidReason()
      historyGeneration += 1; historyKey = ''; historyStatus = 'idle'; historyMessage = undefined
      if (unavailable === undefined) { openStream(); requestHistory() }
      publish()
    },
    stop() {
      if (!started) return
      started = false; clearFills(); error = undefined; unavailable = undefined
      historyGeneration += 1; historyKey = ''; historyStatus = 'idle'; historyMessage = undefined
      publish(); releaseStream()
    },
    setCandles(next) { candles = [...next]; if (started) requestHistory(); publish() },
    setIntervalMs(next) { intervalMs = next; if (started) { unavailable = invalidReason(); if (unavailable === undefined) requestHistory() } publish() },
    setWallet(next) {
      const candidate = normaliseWallet(next), invalid = next !== null && candidate === null
      if (candidate === null && !invalid && wallet === null && !invalidWallet) return
      if (candidate !== null && wallet !== null && candidate.venue === wallet.venue && candidate.address === wallet.address) return
      wallet = candidate; invalidWallet = invalid
      if (!started) { unavailable = invalidReason(); publish(); return }
      error = undefined; clearFills(); releaseStream(); unavailable = invalidReason()
      historyGeneration += 1; historyKey = ''; historyStatus = 'idle'; historyMessage = undefined
      if (unavailable === undefined) { openStream(); requestHistory() }
      publish()
    },
    setVisible(layerId, next) { if (layerId !== POSITION_MARKERS_ID || visible === next) return; visible = next; publish() },
  }
}
