import type { Connector, DataSelection, Trade, TradesListener, TradesSubscription } from '../contracts/index.ts'

/** Primitive stream settings that participate in subscription sharing. */
export type TradesStreamSettings = Readonly<Record<string, string | number | boolean>>

/** Request identifying one shared Trades stream. */
export interface TradesStreamRequest extends DataSelection {
  /** Stream settings; consumers share only when these match (key order ignored). */
  settings?: TradesStreamSettings
}

/**
 * Maximum recent-trade samples retained per shared Trades stream.
 * The series window is a fixed ring buffer, so memory stays bounded regardless of trade rate.
 */
export const TRADES_SERIES_CAPACITY = 1024

/** One real-time price sample derived from a normalised live Trade. */
export interface TradesSeriesSample {
  /** Exchange trade time, milliseconds since Unix epoch (UTC). */
  readonly timestamp: number
  /** Execution price in the stream's quote currency per base unit. */
  readonly price: number
}

/**
 * Immutable snapshot of a shared stream's bounded recent-Trades series.
 * Samples are actual live trades in arrival order, oldest first.
 */
export interface TradesSeriesSnapshot {
  /** Retained live samples ordered oldest first; never more than TRADES_SERIES_CAPACITY. */
  readonly samples: readonly TradesSeriesSample[]
  /** Latest actual trade price, or undefined before the stream's first trade. */
  readonly lastPrice: number | undefined
}

/** Minimal Shared Trades engine used by Tools and later calculations. */
export interface TradesEngine {
  /** Subscribes one consumer; starts upstream on the first and reuses it for matching requests. */
  subscribeTrades(request: TradesStreamRequest, consumer: TradesListener): TradesSubscription
  /** Latest trade price derived once per distinct stream, or undefined when inactive. */
  getLastPrice(request: TradesStreamRequest): number | undefined
  /**
   * Ordered bounded recent-trade series and Last Price derived once per distinct stream,
   * or undefined when the stream is inactive. The snapshot is cached between trades and
   * replaced when a new trade arrives.
   */
  getTradesSeries(request: TradesStreamRequest): TradesSeriesSnapshot | undefined
}

interface StreamConsumer { listener: TradesListener; active: boolean }
interface SharedTradesStream {
  key: string
  consumers: Set<StreamConsumer>
  upstream?: TradesSubscription
  lastPrice?: number
  samples: Array<TradesSeriesSample | undefined>
  nextSlot: number
  size: number
  cachedSeries?: TradesSeriesSnapshot
}

const INERT_SUBSCRIPTION: TradesSubscription = { unsubscribe() {} }

function appendSeriesSample(stream: SharedTradesStream, timestamp: number, price: number): void {
  stream.samples[stream.nextSlot] = Object.freeze({ timestamp, price })
  stream.nextSlot = (stream.nextSlot + 1) % TRADES_SERIES_CAPACITY
  if (stream.size < TRADES_SERIES_CAPACITY) stream.size += 1
  stream.cachedSeries = undefined
}

function seriesSnapshot(stream: SharedTradesStream): TradesSeriesSnapshot {
  if (stream.cachedSeries) return stream.cachedSeries
  const samples: TradesSeriesSample[] = []
  const start = stream.size < TRADES_SERIES_CAPACITY ? 0 : stream.nextSlot
  for (let index = 0; index < stream.size; index += 1) {
    const sample = stream.samples[(start + index) % TRADES_SERIES_CAPACITY]
    if (sample) samples.push(sample)
  }
  const snapshot: TradesSeriesSnapshot = Object.freeze({
    samples: Object.freeze(samples),
    lastPrice: stream.lastPrice,
  })
  stream.cachedSeries = snapshot
  return snapshot
}

function disposeSeries(stream: SharedTradesStream): void {
  stream.samples.fill(undefined)
  stream.nextSlot = 0
  stream.size = 0
  stream.lastPrice = undefined
  stream.cachedSeries = undefined
}

function streamKey(request: TradesStreamRequest): string {
  const settings = request.settings
  const entries = settings
    ? Object.keys(settings).sort().map((key) => [key, settings[key]] as const)
    : []
  return JSON.stringify([request.connectorId, request.dataType, request.instrument, entries])
}

function supportsRequest(connector: Connector, request: TradesStreamRequest): boolean {
  return connector.availableData.some(
    (c) => c.dataType === request.dataType && c.instruments.includes(request.instrument),
  )
}

function reportError(listener: TradesListener, error: unknown): void {
  try {
    listener.onError?.(error)
  } catch {
    // Reporting errors must never crash the engine or other consumers.
  }
}

/** Creates a Trades engine backed by the injected Connector implementations. */
export function createTradesEngine(connectors: readonly Connector[]): TradesEngine {
  const connectorById = new Map<string, Connector>()
  for (const connector of connectors) {
    const id = connector.identity.id
    if (connectorById.has(id)) throw new Error(`Duplicate connector ID "${id}" for Trades engine.`)
    connectorById.set(id, connector)
  }
  const streams = new Map<string, SharedTradesStream>()

  function deliverTrade(stream: SharedTradesStream, trade: Trade): void {
    if (streams.get(stream.key) !== stream) return
    const price = trade.price // derive Last Price and the series sample once per distinct stream
    stream.lastPrice = price
    appendSeriesSample(stream, trade.timestamp, price)
    for (const consumer of [...stream.consumers]) {
      if (!stream.consumers.has(consumer)) continue
      try {
        consumer.listener.onTrade(trade)
      } catch (error) {
        reportError(consumer.listener, error)
      }
    }
  }

  function deliverError(stream: SharedTradesStream, error: unknown): void {
    if (streams.get(stream.key) !== stream) return
    for (const consumer of [...stream.consumers]) {
      if (stream.consumers.has(consumer)) reportError(consumer.listener, error)
    }
  }

  function release(stream: SharedTradesStream, consumer: StreamConsumer): void {
    if (!consumer.active) return
    consumer.active = false
    stream.consumers.delete(consumer)
    if (stream.consumers.size > 0) return
    streams.delete(stream.key)
    const upstream = stream.upstream
    stream.upstream = undefined
    disposeSeries(stream)
    try {
      upstream?.unsubscribe()
    } catch {
      // An upstream stop failure stays isolated from unrelated streams.
    }
  }

  function subscribeTrades(
    request: TradesStreamRequest,
    listener: TradesListener,
  ): TradesSubscription {
    const key = streamKey(request)
    const existing = streams.get(key)
    if (existing) {
      const consumer: StreamConsumer = { listener, active: true }
      existing.consumers.add(consumer)
      return { unsubscribe: () => release(existing, consumer) }
    }
    const connector = connectorById.get(request.connectorId)
    if (!connector) {
      reportError(listener, new Error(`Unknown connector "${request.connectorId}".`))
      return INERT_SUBSCRIPTION
    }
    if (!supportsRequest(connector, request)) {
      reportError(
        listener,
        new Error(
          `Connector "${request.connectorId}" does not supply ${request.dataType} for ${request.instrument}.`,
        ),
      )
      return INERT_SUBSCRIPTION
    }
    const stream: SharedTradesStream = {
      key,
      consumers: new Set(),
      samples: new Array<TradesSeriesSample | undefined>(TRADES_SERIES_CAPACITY),
      nextSlot: 0,
      size: 0,
    }
    const consumer: StreamConsumer = { listener, active: true }
    stream.consumers.add(consumer)
    streams.set(key, stream)
    try {
      stream.upstream = connector.subscribeTrades(request.instrument, {
        onTrade: (trade) => deliverTrade(stream, trade),
        onError: (error) => deliverError(stream, error),
      })
    } catch (error) {
      // A failed start must not leave a dead stream or attached consumers behind,
      // and every consumer attached at failure time must still be notified.
      if (streams.get(key) === stream) streams.delete(key)
      const attachedConsumers = [...stream.consumers]
      stream.consumers.clear()
      for (const attachedConsumer of attachedConsumers) {
        attachedConsumer.active = false
      }
      disposeSeries(stream)
      for (const attachedConsumer of attachedConsumers) {
        reportError(attachedConsumer.listener, error)
      }
      return INERT_SUBSCRIPTION
    }
    return { unsubscribe: () => release(stream, consumer) }
  }

  return {
    subscribeTrades,
    getLastPrice: (request) => streams.get(streamKey(request))?.lastPrice,
    getTradesSeries: (request) => {
      const stream = streams.get(streamKey(request))
      return stream ? seriesSnapshot(stream) : undefined
    },
  }
}
