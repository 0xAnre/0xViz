import type { AccountFillsConnector, AccountFillsListener, AccountFillsSubscription, Connector } from '../contracts/index.ts'
import { normalisePublicWalletAddress } from '../contracts/index.ts'
import { failSharedStream, publishToConsumers, releaseConsumer, reportListenerError, type SharedStreamState, type StreamConsumer, type StreamSettings } from './sharedStream.ts'
/** Request identifying one shared Account Fills stream; tracked public address and settings participate in sharing (settings key order ignored). */
export interface AccountFillsStreamRequest { connectorId: string; dataType: 'accountFills'; instrument: string; address: string; settings?: StreamSettings }
/** Shared Account Fills stream engine; the first consumer starts upstream and matching requests share it. */
export interface AccountFillsEngine { subscribeAccountFills(request: AccountFillsStreamRequest, listener: AccountFillsListener): AccountFillsSubscription }
interface SharedAccountFillsStream extends SharedStreamState<AccountFillsListener> {}
const INERT_SUBSCRIPTION: AccountFillsSubscription = { unsubscribe() {} }
function accountFillsStreamKey(request: AccountFillsStreamRequest, address: string): string {
  // Mirrors sharedStreamKey for the extended accountFills data type (not in the base DataType union) and includes the tracked address.
  const settings = request.settings, entries = settings ? Object.keys(settings).sort().map((key) => [key, settings[key]] as const) : []
  return JSON.stringify([request.connectorId, request.dataType, request.instrument, address, entries])
}
function supportsRequest(connector: Connector, request: AccountFillsStreamRequest): connector is AccountFillsConnector { const source = connector as Partial<AccountFillsConnector>; return source.accountFillsAvailableData?.some((c) => c.instruments.includes(request.instrument)) === true && typeof source.subscribeAccountFills === 'function' }
/** Creates an Account Fills engine backed by the injected Connector implementations. */
export function createAccountFillsEngine(connectors: readonly Connector[]): AccountFillsEngine {
  const connectorById = new Map<string, Connector>()
  for (const connector of connectors) { const id = connector.identity.id; if (connectorById.has(id)) throw new Error(`Duplicate connector ID "${id}" for Account Fills engine.`); connectorById.set(id, connector) }
  const streams = new Map<string, SharedAccountFillsStream>()
  const deliverError = (stream: SharedAccountFillsStream, error: unknown): void => { if (streams.get(stream.key) !== stream) return; for (const consumer of [...stream.consumers]) if (consumer.active && stream.consumers.has(consumer)) reportListenerError(consumer.listener, error) }
  function subscribeAccountFills(request: AccountFillsStreamRequest, listener: AccountFillsListener): AccountFillsSubscription {
    const address = normalisePublicWalletAddress(request.address), key = address === null ? '' : accountFillsStreamKey(request, address), existing = address === null ? undefined : streams.get(key)
    if (existing) {
      // Account Fills are completed events: a late consumer shares the upstream and receives subsequent fills only (no replay).
      const consumer: StreamConsumer<AccountFillsListener> = { listener, active: true }
      existing.consumers.add(consumer)
      return { unsubscribe: () => releaseConsumer(streams, existing, consumer) }
    }
    const connector = connectorById.get(request.connectorId)
    if (!connector) { reportListenerError(listener, new Error(`Unknown connector "${request.connectorId}".`)); return INERT_SUBSCRIPTION }
    if (!supportsRequest(connector, request)) { reportListenerError(listener, new Error(`Connector "${request.connectorId}" does not supply ${request.dataType} for ${request.instrument}.`)); return INERT_SUBSCRIPTION }
    if (address === null) { reportListenerError(listener, new Error('Account Fills require a read-only public wallet address.')); return INERT_SUBSCRIPTION }
    const stream: SharedAccountFillsStream = { key, consumers: new Set() }, consumer: StreamConsumer<AccountFillsListener> = { listener, active: true }
    stream.consumers.add(consumer); streams.set(key, stream)
    try {
      stream.upstream = connector.subscribeAccountFills(request.instrument, address, {
        onAccountFill: (fill) => { if (streams.get(key) !== stream) return; publishToConsumers(stream.consumers, (current) => current.onAccountFill(fill)) },
        onError: (error) => deliverError(stream, error),
      })
    } catch (error) { failSharedStream(streams, stream, error); return INERT_SUBSCRIPTION }
    return { unsubscribe: () => releaseConsumer(streams, stream, consumer) }
  }
  return { subscribeAccountFills }
}
