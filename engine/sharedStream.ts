import type { DataSelection } from '../contracts/index.ts'

/** Primitive stream settings that participate in subscription sharing. */
export type StreamSettings = Readonly<Record<string, string | number | boolean>>
/** Request identifying one shared stream; settings key order is ignored. */
export interface SharedStreamRequest extends DataSelection { settings?: StreamSettings }
/** Listener error surface shared by stream consumers. */
export interface StreamListener { onError?(error: unknown): void }
/** One consumer attached to a shared stream. */
export interface StreamConsumer<TListener extends StreamListener> { readonly listener: TListener; active: boolean }
/** Upstream subscription owned by one shared stream. */
export interface StreamUpstream { unsubscribe(): void }
/** Generic shared stream state: identity, attached consumers and one upstream subscription. */
export interface SharedStreamState<TListener extends StreamListener> {
  readonly key: string
  readonly consumers: Set<StreamConsumer<TListener>>
  upstream?: StreamUpstream
}

/** Canonical key: connector, data type, instrument and sorted settings. */
export function sharedStreamKey(request: SharedStreamRequest): string {
  const settings = request.settings
  const entries = settings ? Object.keys(settings).sort().map((key) => [key, settings[key]] as const) : []
  return JSON.stringify([request.connectorId, request.dataType, request.instrument, entries])
}

/** Reports a listener error without letting it escape into the engine loop. */
export function reportListenerError(listener: StreamListener, error: unknown): void {
  try { listener.onError?.(error) } catch { /* reporting errors must never crash the engine */ }
}

/** Delivers one update to each active consumer, isolating listener exceptions. */
export function publishToConsumers<TListener extends StreamListener>(
  consumers: ReadonlySet<StreamConsumer<TListener>>, deliver: (listener: TListener) => void,
): void {
  for (const consumer of [...consumers]) {
    if (!consumer.active || !consumers.has(consumer)) continue
    try { deliver(consumer.listener) } catch (error) { reportListenerError(consumer.listener, error) }
  }
}

/** Stops an upstream subscription; stop failures stay isolated from unrelated streams. */
export function stopUpstream(upstream: StreamUpstream | undefined): void {
  try { upstream?.unsubscribe() } catch { /* an upstream stop failure stays isolated */ }
}

/** Releases one consumer; the last consumer removes the stream, disposes state and stops upstream once. */
export function releaseConsumer<TListener extends StreamListener, TStream extends SharedStreamState<TListener>>(
  streams: Map<string, TStream>, stream: TStream, consumer: StreamConsumer<TListener>, dispose?: (stream: TStream) => void,
): void {
  if (!consumer.active) return
  consumer.active = false
  stream.consumers.delete(consumer)
  if (stream.consumers.size > 0) return
  if (streams.get(stream.key) === stream) streams.delete(stream.key)
  const upstream = stream.upstream
  stream.upstream = undefined
  dispose?.(stream)
  stopUpstream(upstream)
}

/** Detaches consumers from a failed stream start or failed stream and reports the failure to each. */
export function failSharedStream<TListener extends StreamListener, TStream extends SharedStreamState<TListener>>(
  streams: Map<string, TStream>, stream: TStream, error: unknown, dispose?: (stream: TStream) => void,
): void {
  if (streams.get(stream.key) !== stream) return
  streams.delete(stream.key)
  const attached = [...stream.consumers]
  stream.consumers.clear()
  for (const consumer of attached) consumer.active = false
  const upstream = stream.upstream
  stream.upstream = undefined
  dispose?.(stream)
  stopUpstream(upstream)
  for (const consumer of attached) reportListenerError(consumer.listener, error)
}
