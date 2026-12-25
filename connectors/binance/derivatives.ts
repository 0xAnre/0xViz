// Shared CCXT polling-stream lifecycle for Binance USD-M Open Interest and Funding Rate.
// Reuses the #66 Shared Data Engine stream hooks: one upstream per distinct connector/dataType/instrument
// stream, delivery to every active consumer, and release on the last consumer.
import type { StreamConsumer, StreamListener, StreamUpstream } from '../../engine/sharedStream.ts'
import { failSharedStream, publishToConsumers, releaseConsumer, reportListenerError } from '../../engine/sharedStream.ts'

export type BinanceUsdmDerivativeDataType = 'openInterest' | 'fundingRate'
export interface DerivativeSubscription { unsubscribe(): void }
export interface PollingExchange { close?(): Promise<unknown> | unknown }
export interface PollingUpstreamOptions<TExchange extends PollingExchange, TPayload> {
  createExchange(): Promise<TExchange>
  fetch(exchange: TExchange): Promise<unknown>
  normalise(raw: unknown): TPayload | null
  deliver(payload: TPayload): void
  notifyError(error: unknown): void
  reconnectDelayMs(attempt: number): number
  pollIntervalMs(): number
}
interface SharedDerivativeStream<TListener extends StreamListener> { key: string; consumers: Set<StreamConsumer<TListener>>; upstream?: StreamUpstream }

/** Canonical key mirroring sharedStreamKey; the base DataType contract does not include these types yet. */
export function derivativeStreamKey(connectorId: string, dataType: BinanceUsdmDerivativeDataType, instrument: string): string {
  return JSON.stringify([connectorId, dataType, instrument, []])
}
/** Starts one polled CCXT upstream: fetch snapshot, normalise, deliver, wait, reconnect on error. */
export function startPollingUpstream<TExchange extends PollingExchange, TPayload>(options: PollingUpstreamOptions<TExchange, TPayload>): StreamUpstream {
  const { createExchange, fetch: fetchSnapshot, normalise, deliver, notifyError, reconnectDelayMs, pollIntervalMs } = options
  let active = true, activeClient: TExchange | undefined, wakeWait: (() => void) | undefined
  const closedClients = new WeakSet<TExchange>()
  const closeClient = async (client: TExchange): Promise<void> => {
    if (closedClients.has(client)) return
    closedClients.add(client)
    try { await client.close?.() } catch { /* teardown is best effort and must not surface */ }
  }
  const wait = (ms: number): Promise<void> => new Promise((resolve) => {
    if (!active || ms <= 0) return resolve()
    const timer = setTimeout(() => { wakeWait = undefined; resolve() }, ms)
    wakeWait = () => { clearTimeout(timer); wakeWait = undefined; resolve() }
  })
  const run = async (): Promise<void> => {
    let attempt = 0
    while (active) {
      let client: TExchange | undefined
      try {
        client = await createExchange()
        if (!active) break
        activeClient = client
        while (active) {
          const raw = await fetchSnapshot(client)
          if (!active) break
          attempt = 0
          const observation = normalise(raw)
          if (observation !== null) deliver(observation)
          await wait(pollIntervalMs())
        }
      } catch (error) {
        if (active) notifyError(error)
      } finally {
        if (client) {
          if (activeClient === client) activeClient = undefined
          await closeClient(client)
        }
      }
      if (!active) break
      await wait(reconnectDelayMs(attempt))
      attempt += 1
    }
  }
  void run().catch((error) => { if (active) notifyError(error) })
  return {
    unsubscribe(): void {
      if (!active) return
      active = false
      wakeWait?.()
      const client = activeClient
      activeClient = undefined
      if (client) void closeClient(client)
    },
  }
}
/** Shares one upstream polling stream per key; first consumer starts it, later consumers reuse it, last release stops it. */
export function createSharedDerivativeStream<TListener extends StreamListener>(connectorId: string, dataType: BinanceUsdmDerivativeDataType) {
  const streams = new Map<string, SharedDerivativeStream<TListener>>()
  return function subscribe<TPayload>(
    instrument: string, listener: TListener,
    start: (deliver: (payload: TPayload) => void, notifyError: (error: unknown) => void) => StreamUpstream,
    notify: (listener: TListener, payload: TPayload) => void,
  ): DerivativeSubscription {
    const key = derivativeStreamKey(connectorId, dataType, instrument)
    const existing = streams.get(key)
    if (existing) {
      const existingConsumer: StreamConsumer<TListener> = { listener, active: true }
      existing.consumers.add(existingConsumer)
      return { unsubscribe: () => releaseConsumer(streams, existing, existingConsumer) }
    }
    const stream: SharedDerivativeStream<TListener> = { key, consumers: new Set() }
    const consumer: StreamConsumer<TListener> = { listener, active: true }
    stream.consumers.add(consumer)
    streams.set(key, stream)
    try {
      stream.upstream = start(
        (payload) => {
          if (streams.get(key) !== stream) return
          publishToConsumers(stream.consumers, (consumerListener) => notify(consumerListener, payload))
        },
        (error) => {
          if (streams.get(key) !== stream) return
          for (const current of [...stream.consumers]) if (current.active && stream.consumers.has(current)) reportListenerError(current.listener, error)
        },
      )
    } catch (error) {
      failSharedStream(streams, stream, error)
      return { unsubscribe(): void {} }
    }
    return { unsubscribe: () => releaseConsumer(streams, stream, consumer) }
  }
}
