import type {
  Candle, CandleSeriesEngine, CandleSeriesListener, CandleSeriesRequest, CandleSeriesSubscription,
  CandlesListener, CandlesSubscription, Connector,
} from '../contracts/index.ts'
import { candleSeriesKey } from '../contracts/index.ts'

// Shared candle series: start live updates first, buffer them while REST history loads,
// merge per open time with live updates winning overlaps, and share one sorted series.
// Older pages load on demand from the same shared stream: one request in flight per series,
// merged ahead of the window, deduped ascending, and stopped at an empty or no-progress page.

/** Request for one older candle page prepended to an active shared series. */
export interface OlderCandlesRequest {
  /** Exclusive upper openTime boundary (epoch ms), normally the current oldest candle. */
  before: number
  /** Maximum number of older candles to fetch for this page; a positive safe integer. */
  limit: number
}

/** Outcome of one on-demand older-history request on a shared candle series. */
export interface OlderCandlesResult {
  /**
   * `merged`: older candles were prepended and republished to every consumer.
   * `exhausted`: the provider horizon was reached (empty, clamped or no-progress page).
   * `busy`: another older page is already in flight for this series.
   * `stale`: the series was released or replaced, or the boundary predates its oldest candle.
   * `inactive`: no active loaded series exists for the request.
   */
  status: 'merged' | 'exhausted' | 'busy' | 'stale' | 'inactive'
  /** Count of candles newly added ahead of the current window. */
  added: number
}

/** Shared Candle series engine used by Tools: merged live series plus on-demand older pages. */
export interface CandlesEngine extends CandleSeriesEngine {
  /**
   * Fetches and merges one older candle page into an active shared series identified by `request`.
   * One request is in flight per shared series; stale series results are ignored; provider
   * failures reject the call and are reported to attached consumers without synthetic candles.
   */
  loadOlderCandles(request: CandleSeriesRequest, older: OlderCandlesRequest): Promise<OlderCandlesResult>
}

interface StreamConsumer { listener: CandleSeriesListener; active: boolean }

interface SharedCandleStream {
  key: string
  connector: Connector
  consumers: Set<StreamConsumer>
  upstream?: CandlesSubscription
  /** Live updates received while history is pending, keyed by candle open time. */
  liveBuffer: Map<number, Candle>
  /** Merged candles keyed by open time once history loads; live updates override history. */
  merged?: Map<number, Candle>
  /** Frozen sorted series shared by every consumer until the next update. */
  series?: readonly Candle[]
  /** True while one older page is in flight for this shared series. */
  olderInFlight: boolean
  /** True once an older page added no candle, so the provider horizon stops further paging. */
  olderExhausted: boolean
}

const INERT_SUBSCRIPTION: CandleSeriesSubscription = { unsubscribe() {} }

function reportError(listener: CandleSeriesListener, error: unknown): void {
  try { listener.onError?.(error) } catch { /* Reporting errors must never crash the engine or other consumers. */ }
}

function stopUpstream(upstream: CandlesSubscription | undefined): void {
  try { upstream?.unsubscribe() } catch { /* An upstream stop failure stays isolated from unrelated streams. */ }
}

function supportsRequest(connector: Connector, request: CandleSeriesRequest): boolean {
  const supplies = connector.availableData.some((c) => c.dataType === request.dataType && c.instruments.includes(request.instrument))
  return supplies && typeof connector.fetchCandleHistory === 'function' && typeof connector.subscribeCandles === 'function'
}

function isValidOlderRequest(older: OlderCandlesRequest): boolean {
  return Number.isSafeInteger(older.before) && older.before >= 0 && Number.isSafeInteger(older.limit) && older.limit > 0
}

/** Creates a Candle series engine backed by the injected Connector implementations. */
export function createCandlesEngine(connectors: readonly Connector[]): CandlesEngine {
  const connectorById = new Map<string, Connector>()
  for (const connector of connectors) {
    const id = connector.identity.id
    if (connectorById.has(id)) throw new Error(`Duplicate connector ID "${id}" for Candles engine.`)
    connectorById.set(id, connector)
  }
  const streams = new Map<string, SharedCandleStream>()

  function deliverSeries(consumer: StreamConsumer, series: readonly Candle[]): void {
    try { consumer.listener.onCandles(series) } catch (error) { reportError(consumer.listener, error) }
  }

  function disposeStream(stream: SharedCandleStream): void {
    stream.liveBuffer.clear()
    stream.merged?.clear()
    stream.merged = undefined
    stream.series = undefined
  }

  function publish(stream: SharedCandleStream): void {
    const merged = stream.merged
    if (!merged) return
    const series: readonly Candle[] = Object.freeze([...merged.values()].sort((a, b) => a.openTime - b.openTime))
    stream.series = series
    for (const consumer of [...stream.consumers]) {
      if (consumer.active && stream.consumers.has(consumer)) deliverSeries(consumer, series)
    }
  }

  function receiveLiveCandle(stream: SharedCandleStream, candle: Candle): void {
    if (streams.get(stream.key) !== stream) return
    const merged = stream.merged
    if (!merged) { stream.liveBuffer.set(candle.openTime, candle); return }
    merged.set(candle.openTime, candle)
    publish(stream)
  }

  function receiveLiveError(stream: SharedCandleStream, error: unknown): void {
    if (streams.get(stream.key) !== stream) return
    for (const consumer of [...stream.consumers]) {
      if (consumer.active && stream.consumers.has(consumer)) reportError(consumer.listener, error)
    }
  }

  function applyHistory(stream: SharedCandleStream, history: readonly Candle[]): void {
    if (streams.get(stream.key) !== stream) return
    const merged = new Map<number, Candle>()
    for (const candle of history) merged.set(candle.openTime, candle)
    for (const [openTime, candle] of stream.liveBuffer) merged.set(openTime, candle)
    stream.liveBuffer.clear()
    stream.merged = merged
    publish(stream)
  }

  function failStream(stream: SharedCandleStream, error: unknown): void {
    if (streams.get(stream.key) !== stream) return
    streams.delete(stream.key)
    const upstream = stream.upstream
    stream.upstream = undefined
    const attachedConsumers = [...stream.consumers]
    stream.consumers.clear()
    for (const attachedConsumer of attachedConsumers) attachedConsumer.active = false
    disposeStream(stream)
    stopUpstream(upstream)
    for (const attachedConsumer of attachedConsumers) reportError(attachedConsumer.listener, error)
  }

  function release(stream: SharedCandleStream, consumer: StreamConsumer): void {
    if (!consumer.active) return
    consumer.active = false
    stream.consumers.delete(consumer)
    if (stream.consumers.size > 0) return
    if (streams.get(stream.key) === stream) streams.delete(stream.key)
    const upstream = stream.upstream
    stream.upstream = undefined
    disposeStream(stream)
    stopUpstream(upstream)
  }

  function subscribeCandles(request: CandleSeriesRequest, listener: CandleSeriesListener): CandleSeriesSubscription {
    const key = candleSeriesKey(request)
    const existing = streams.get(key)
    if (existing) {
      const consumer: StreamConsumer = { listener, active: true }
      existing.consumers.add(consumer)
      if (existing.series) deliverSeries(consumer, existing.series)
      return { unsubscribe: () => release(existing, consumer) }
    }
    const connector = connectorById.get(request.connectorId)
    if (!connector) { reportError(listener, new Error(`Unknown connector "${request.connectorId}".`)); return INERT_SUBSCRIPTION }
    if (!supportsRequest(connector, request)) {
      reportError(listener, new Error(`Connector "${request.connectorId}" does not supply ${request.dataType} for ${request.instrument}.`))
      return INERT_SUBSCRIPTION
    }
    const stream: SharedCandleStream = { key, connector, consumers: new Set(), liveBuffer: new Map(), olderInFlight: false, olderExhausted: false }
    const consumer: StreamConsumer = { listener, active: true }
    stream.consumers.add(consumer)
    streams.set(key, stream)
    let history: Promise<readonly Candle[]>
    try {
      const upstreamListener: CandlesListener = {
        onCandle: (candle) => receiveLiveCandle(stream, candle),
        onError: (error) => receiveLiveError(stream, error),
      }
      stream.upstream = connector.subscribeCandles!(request.instrument, request.timeframe, upstreamListener)
      history = connector.fetchCandleHistory!(request.instrument, request.timeframe)
    } catch (error) {
      // A failed start must not leave a dead stream, attached consumers or buffered updates behind.
      failStream(stream, error)
      return INERT_SUBSCRIPTION
    }
    Promise.resolve(history).then(
      (candles) => applyHistory(stream, candles),
      (error) => failStream(stream, error),
    )
    return { unsubscribe: () => release(stream, consumer) }
  }

  async function loadOlderCandles(request: CandleSeriesRequest, older: OlderCandlesRequest): Promise<OlderCandlesResult> {
    if (!isValidOlderRequest(older)) throw new Error('Invalid older candle page request.')
    const stream = streams.get(candleSeriesKey(request))
    const oldest = stream?.series?.[0]?.openTime
    if (!stream || !stream.merged || oldest === undefined) return { status: 'inactive', added: 0 }
    // A boundary older than the loaded window would leave a gap, so treat it as a stale selection.
    if (older.before < oldest) return { status: 'stale', added: 0 }
    if (stream.olderInFlight) return { status: 'busy', added: 0 }
    if (stream.olderExhausted) return { status: 'exhausted', added: 0 }
    stream.olderInFlight = true
    try {
      const page = await stream.connector.fetchCandleHistory!(request.instrument, request.timeframe, { before: older.before, limit: older.limit })
      if (streams.get(stream.key) !== stream) return { status: 'stale', added: 0 }
      const merged = stream.merged
      if (!merged) return { status: 'stale', added: 0 }
      let added = 0
      // Older pages never overwrite candles already in the window, so live updates keep precedence.
      for (const candle of page) {
        if (merged.has(candle.openTime)) continue
        merged.set(candle.openTime, candle)
        added += 1
      }
      if (added === 0) {
        stream.olderExhausted = true
        return { status: 'exhausted', added: 0 }
      }
      publish(stream)
      return { status: 'merged', added }
    } catch (error) {
      if (streams.get(stream.key) !== stream) return { status: 'stale', added: 0 }
      for (const consumer of [...stream.consumers]) {
        if (consumer.active && stream.consumers.has(consumer)) reportError(consumer.listener, error)
      }
      throw error
    } finally {
      if (streams.get(stream.key) === stream) stream.olderInFlight = false
    }
  }

  return { subscribeCandles, loadOlderCandles }
}
