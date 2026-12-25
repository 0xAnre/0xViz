import type { Connector, PriceLevelProfile, PriceLevelsListener, PriceLevelsSnapshot, PriceLevelsSubscription } from '../contracts/index.ts'
import { failSharedStream, publishToConsumers, releaseConsumer, reportListenerError, type SharedStreamState, type StreamConsumer, type StreamSettings } from './sharedStream.ts'
/** Request and engine for shared Price Levels profile streams; settings share only when equal (key order ignored) and late consumers replay the latest snapshot. */
export interface PriceLevelsStreamRequest { connectorId: string; dataType: 'priceLevels'; instrument: string; profile: PriceLevelProfile; settings?: StreamSettings }
export interface PriceLevelsEngine { subscribePriceLevels(request: PriceLevelsStreamRequest, listener: PriceLevelsListener): PriceLevelsSubscription }
interface SharedPriceLevelsStream extends SharedStreamState<PriceLevelsListener> { latest?: PriceLevelsSnapshot }
const INERT_SUBSCRIPTION: PriceLevelsSubscription = { unsubscribe() {} }, dispose = (stream: SharedPriceLevelsStream): void => { stream.latest = undefined }
function priceLevelsStreamKey(request: PriceLevelsStreamRequest): string {
  const settings = request.settings, entries = settings ? Object.keys(settings).sort().map((key) => [key, settings[key]] as const) : []
  return JSON.stringify([request.connectorId, request.dataType, request.instrument, request.profile, entries])
}
function supportsRequest(connector: Connector, request: PriceLevelsStreamRequest): boolean {
  return connector.priceLevelsAvailableData?.some((c) => c.instruments.includes(request.instrument) && c.profiles.includes(request.profile)) === true && typeof connector.subscribePriceLevels === 'function'
}
/** Creates a Price Levels engine backed by the injected Connector implementations. */
export function createPriceLevelsEngine(connectors: readonly Connector[]): PriceLevelsEngine {
  const connectorById = new Map<string, Connector>()
  for (const connector of connectors) { const id = connector.identity.id; if (connectorById.has(id)) throw new Error(`Duplicate connector ID "${id}" for Price Levels engine.`); connectorById.set(id, connector) }
  const streams = new Map<string, SharedPriceLevelsStream>()
  const deliverError = (stream: SharedPriceLevelsStream, error: unknown): void => {
    if (streams.get(stream.key) !== stream) return
    for (const consumer of [...stream.consumers]) if (consumer.active && stream.consumers.has(consumer)) reportListenerError(consumer.listener, error)
  }
  function subscribePriceLevels(request: PriceLevelsStreamRequest, listener: PriceLevelsListener): PriceLevelsSubscription {
    const key = priceLevelsStreamKey(request), existing = streams.get(key)
    if (existing) {
      const consumer: StreamConsumer<PriceLevelsListener> = { listener, active: true }; existing.consumers.add(consumer)
      if (existing.latest) { try { listener.onPriceLevels(existing.latest) } catch (error) { reportListenerError(listener, error) } }
      return { unsubscribe: () => releaseConsumer(streams, existing, consumer, dispose) }
    }
    const connector = connectorById.get(request.connectorId)
    if (!connector) { reportListenerError(listener, new Error(`Unknown connector "${request.connectorId}".`)); return INERT_SUBSCRIPTION }
    if (!supportsRequest(connector, request)) { reportListenerError(listener, new Error(`Connector "${request.connectorId}" does not supply ${request.dataType} for ${request.instrument}.`)); return INERT_SUBSCRIPTION }
    const stream: SharedPriceLevelsStream = { key, consumers: new Set() }, consumer: StreamConsumer<PriceLevelsListener> = { listener, active: true }
    stream.consumers.add(consumer); streams.set(key, stream)
    try {
      stream.upstream = connector.subscribePriceLevels!(request.instrument, request.profile, {
        onPriceLevels: (snapshot) => { if (streams.get(key) !== stream) return; stream.latest = snapshot; publishToConsumers(stream.consumers, (current) => current.onPriceLevels(snapshot)) },
        onError: (error) => deliverError(stream, error),
      })
    } catch (error) { failSharedStream(streams, stream, error, dispose); return INERT_SUBSCRIPTION }
    return { unsubscribe: () => releaseConsumer(streams, stream, consumer, dispose) }
  }
  return { subscribePriceLevels }
}
