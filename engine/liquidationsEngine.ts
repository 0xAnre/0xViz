import type { Connector, LiquidationsListener, LiquidationsSubscription } from '../contracts/index.ts'
import { failSharedStream, publishToConsumers, releaseConsumer, reportListenerError, type SharedStreamState, type StreamConsumer, type StreamSettings } from './sharedStream.ts'

/** Request identifying one shared Liquidations stream; settings share only when equal (key order ignored). */
export interface LiquidationsStreamRequest { connectorId: string; dataType: 'liquidations'; instrument: string; settings?: StreamSettings }
/** Shared Liquidations stream engine; the first consumer starts upstream and matching requests share it. */
export interface LiquidationsEngine { subscribeLiquidations(request: LiquidationsStreamRequest, listener: LiquidationsListener): LiquidationsSubscription }
interface SharedLiquidationsStream extends SharedStreamState<LiquidationsListener> {}
const INERT_SUBSCRIPTION: LiquidationsSubscription = { unsubscribe() {} }
function liquidationsStreamKey(request: LiquidationsStreamRequest): string {
  // Mirrors sharedStreamKey for the extended liquidations data type (not in the base DataType union).
  const settings = request.settings
  const entries = settings ? Object.keys(settings).sort().map((key) => [key, settings[key]] as const) : []
  return JSON.stringify([request.connectorId, request.dataType, request.instrument, entries])
}
function supportsRequest(connector: Connector, request: LiquidationsStreamRequest): boolean {
  return connector.liquidationAvailableData?.some((c) => c.instruments.includes(request.instrument)) === true && typeof connector.subscribeLiquidations === 'function'
}
/** Creates a Liquidations engine backed by the injected Connector implementations. */
export function createLiquidationsEngine(connectors: readonly Connector[]): LiquidationsEngine {
  const connectorById = new Map<string, Connector>()
  for (const connector of connectors) {
    const id = connector.identity.id
    if (connectorById.has(id)) throw new Error(`Duplicate connector ID "${id}" for Liquidations engine.`)
    connectorById.set(id, connector)
  }
  const streams = new Map<string, SharedLiquidationsStream>()
  const deliverError = (stream: SharedLiquidationsStream, error: unknown): void => {
    if (streams.get(stream.key) !== stream) return
    for (const consumer of [...stream.consumers]) if (consumer.active && stream.consumers.has(consumer)) reportListenerError(consumer.listener, error)
  }
  function subscribeLiquidations(request: LiquidationsStreamRequest, listener: LiquidationsListener): LiquidationsSubscription {
    const key = liquidationsStreamKey(request), existing = streams.get(key)
    if (existing) {
      // Liquidations are completed events, so a late consumer shares the upstream and receives new events only.
      const consumer: StreamConsumer<LiquidationsListener> = { listener, active: true }
      existing.consumers.add(consumer)
      return { unsubscribe: () => releaseConsumer(streams, existing, consumer) }
    }
    const connector = connectorById.get(request.connectorId)
    if (!connector) { reportListenerError(listener, new Error(`Unknown connector "${request.connectorId}".`)); return INERT_SUBSCRIPTION }
    if (!supportsRequest(connector, request)) { reportListenerError(listener, new Error(`Connector "${request.connectorId}" does not supply ${request.dataType} for ${request.instrument}.`)); return INERT_SUBSCRIPTION }
    const stream: SharedLiquidationsStream = { key, consumers: new Set() }
    const consumer: StreamConsumer<LiquidationsListener> = { listener, active: true }
    stream.consumers.add(consumer)
    streams.set(key, stream)
    try {
      stream.upstream = connector.subscribeLiquidations!(request.instrument, {
        onLiquidation: (liquidation) => { if (streams.get(key) !== stream) return; publishToConsumers(stream.consumers, (current) => current.onLiquidation(liquidation)) },
        onError: (error) => deliverError(stream, error),
      })
    } catch (error) { failSharedStream(streams, stream, error); return INERT_SUBSCRIPTION }
    return { unsubscribe: () => releaseConsumer(streams, stream, consumer) }
  }
  return { subscribeLiquidations }
}
