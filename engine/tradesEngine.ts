import type { Connector, DataSelection, Trade, TradesListener, TradesSubscription } from '../contracts/index.ts'

/** Primitive stream settings that participate in subscription sharing. */
export type TradesStreamSettings = Readonly<Record<string, string | number | boolean>>

/** Request identifying one shared Trades stream. */
export interface TradesStreamRequest extends DataSelection {
  /** Stream settings; consumers share only when these match (key order ignored). */
  settings?: TradesStreamSettings
}

/** Minimal Shared Trades engine used by Tools and later calculations. */
export interface TradesEngine {
  /** Subscribes one consumer; starts upstream on the first and reuses it for matching requests. */
  subscribeTrades(request: TradesStreamRequest, consumer: TradesListener): TradesSubscription
  /** Latest trade price derived once per distinct stream, or undefined when inactive. */
  getLastPrice(request: TradesStreamRequest): number | undefined
}

interface StreamConsumer { listener: TradesListener; active: boolean }
interface SharedTradesStream { key: string; consumers: Set<StreamConsumer>; upstream?: TradesSubscription; lastPrice?: number }

const INERT_SUBSCRIPTION: TradesSubscription = { unsubscribe() {} }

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
    stream.lastPrice = trade.price // derive Last Price once per distinct stream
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
    const stream: SharedTradesStream = { key, consumers: new Set() }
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
      for (const attachedConsumer of attachedConsumers) {
        reportError(attachedConsumer.listener, error)
      }
      return INERT_SUBSCRIPTION
    }
    return { unsubscribe: () => release(stream, consumer) }
  }

  return { subscribeTrades, getLastPrice: (request) => streams.get(streamKey(request))?.lastPrice }
}
