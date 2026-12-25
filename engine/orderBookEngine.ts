import type { Connector, OrderBook, OrderBookListener, OrderBookSubscription } from '../contracts/index.ts'
import {
  failSharedStream, publishToConsumers, releaseConsumer, reportListenerError,
  type SharedStreamState, type StreamConsumer, type StreamSettings,
} from './sharedStream.ts'

/** Request identifying one shared Order Book stream; settings share only when equal (key order ignored). */
export interface OrderBookStreamRequest { connectorId: string; dataType: 'orderBook'; instrument: string; settings?: StreamSettings }
/** Shared Order Book stream engine; the first consumer starts upstream and matching requests share it. */
export interface OrderBookEngine { subscribeOrderBook(request: OrderBookStreamRequest, listener: OrderBookListener): OrderBookSubscription }
interface SharedOrderBookStream extends SharedStreamState<OrderBookListener> { latest?: OrderBook }
const INERT_SUBSCRIPTION: OrderBookSubscription = { unsubscribe() {} }
const dispose = (stream: SharedOrderBookStream): void => { stream.latest = undefined }
function orderBookStreamKey(request: OrderBookStreamRequest): string {
  // Mirrors sharedStreamKey for the extended orderBook data type (not in the base DataType union).
  const settings = request.settings
  const entries = settings ? Object.keys(settings).sort().map((key) => [key, settings[key]] as const) : []
  return JSON.stringify([request.connectorId, request.dataType, request.instrument, entries])
}
function supportsRequest(connector: Connector, request: OrderBookStreamRequest): boolean {
  return connector.orderBookAvailableData?.some((c) => c.instruments.includes(request.instrument)) === true
    && typeof connector.subscribeOrderBook === 'function'
}
/** Creates an Order Book engine backed by the injected Connector implementations. */
export function createOrderBookEngine(connectors: readonly Connector[]): OrderBookEngine {
  const connectorById = new Map<string, Connector>()
  for (const connector of connectors) {
    const id = connector.identity.id
    if (connectorById.has(id)) throw new Error(`Duplicate connector ID "${id}" for Order Book engine.`)
    connectorById.set(id, connector)
  }
  const streams = new Map<string, SharedOrderBookStream>()
  const deliverError = (stream: SharedOrderBookStream, error: unknown): void => {
    if (streams.get(stream.key) !== stream) return
    for (const consumer of [...stream.consumers]) if (consumer.active && stream.consumers.has(consumer)) reportListenerError(consumer.listener, error)
  }
  function subscribeOrderBook(request: OrderBookStreamRequest, listener: OrderBookListener): OrderBookSubscription {
    const key = orderBookStreamKey(request), existing = streams.get(key)
    if (existing) {
      const consumer: StreamConsumer<OrderBookListener> = { listener, active: true }
      existing.consumers.add(consumer)
      if (existing.latest) { try { listener.onOrderBook(existing.latest) } catch (error) { reportListenerError(listener, error) } }
      return { unsubscribe: () => releaseConsumer(streams, existing, consumer, dispose) }
    }
    const connector = connectorById.get(request.connectorId)
    if (!connector) { reportListenerError(listener, new Error(`Unknown connector "${request.connectorId}".`)); return INERT_SUBSCRIPTION }
    if (!supportsRequest(connector, request)) {
      reportListenerError(listener, new Error(`Connector "${request.connectorId}" does not supply ${request.dataType} for ${request.instrument}.`))
      return INERT_SUBSCRIPTION
    }
    const stream: SharedOrderBookStream = { key, consumers: new Set() }
    const consumer: StreamConsumer<OrderBookListener> = { listener, active: true }
    stream.consumers.add(consumer)
    streams.set(key, stream)
    try {
      stream.upstream = connector.subscribeOrderBook!(request.instrument, {
        onOrderBook: (orderBook) => {
          if (streams.get(key) !== stream) return
          stream.latest = orderBook
          publishToConsumers(stream.consumers, (current) => current.onOrderBook(orderBook))
        },
        onError: (error) => deliverError(stream, error),
      })
    } catch (error) { failSharedStream(streams, stream, error, dispose); return INERT_SUBSCRIPTION }
    return { unsubscribe: () => releaseConsumer(streams, stream, consumer, dispose) }
  }
  return { subscribeOrderBook }
}
