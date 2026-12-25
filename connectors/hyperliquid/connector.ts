import type { AccountFill, AccountFillsCapability, AccountFillsConnector, AccountFillsListener, AccountFillsSubscription, DataCapability, ModuleIdentity, TradesListener, TradesSubscription } from '../../contracts/index.ts'
import { ACCOUNT_FILLS_INSTRUMENT, normalisePublicWalletAddress } from '../../contracts/index.ts'
import { createCcxtLazyLoader } from '../shared/ccxtLoader.ts'
/** Hyperliquid connector identity; mirrors the static registry metadata record. */
export const HYPERLIQUID_IDENTITY: ModuleIdentity = { id: 'hyperliquid', displayName: 'Hyperliquid', version: '0.1.0', author: '0xViz' }
export const HYPERLIQUID_AVAILABLE_DATA: readonly DataCapability[] = [], HYPERLIQUID_ACCOUNT_FILLS_DATA: readonly AccountFillsCapability[] = [{ dataType: 'accountFills', instruments: [ACCOUNT_FILLS_INSTRUMENT] }]
const VENUE = 'hyperliquid', INSTRUMENT = ACCOUNT_FILLS_INSTRUMENT
/**
 * CCXT First (ccxt@4.5.99): ccxt/pro/hyperliquid.js declares has.watchMyTrades and uses the public
 * userFills WebSocket/info endpoint via handlePublicAddress (public `user`/`walletAddress`, no
 * credentials). Read-only Account Fills are CCXT-supported, so no native fallback is required;
 * the module is lazy-loaded only on first use (no eager CCXT import).
 */
export interface HyperliquidAccountFillsExchange { watchMyTrades(symbol?: string, since?: number, limit?: number, params?: Record<string, unknown>): Promise<readonly unknown[]>; unWatchMyTrades?(symbol?: string, params?: Record<string, unknown>): Promise<unknown>; close?(): Promise<unknown> | unknown }
export interface HyperliquidConnectorOptions { /** Test seam: CCXT client factory per tracked public address. */ createExchange?: (address: string) => Promise<HyperliquidAccountFillsExchange>; reconnectDelayMs?: (attempt: number) => number }
const defaultReconnectDelayMs = (attempt: number): number => Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5))
const positiveNumber = (value: unknown): number | null => { if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null; if (typeof value !== 'string' || value.trim() === '') return null; const parsed = Number(value); return Number.isFinite(parsed) && parsed > 0 ? parsed : null }
/** Maps one CCXT unified trade to Account Fills for the declared BTC market, dropping malformed values; side preserves the tracked account's execution/order side for maker and taker fills (CCXT trade.side) without inversion. */
export function normaliseHyperliquidAccountFill(raw: unknown, address: string): AccountFill | null {
  if (typeof raw !== 'object' || raw === null) return null
  const trade = raw as Record<string, unknown>, symbol = trade.symbol, timestamp = trade.timestamp, side = trade.side, rawId = trade.id, price = positiveNumber(trade.price), quantity = positiveNumber(trade.amount)
  const tradeId = typeof rawId === 'string' ? rawId : typeof rawId === 'number' && Number.isSafeInteger(rawId) && rawId >= 0 ? String(rawId) : ''
  if (typeof symbol !== 'string' || (symbol !== INSTRUMENT && !symbol.startsWith(`${INSTRUMENT}/`)) || typeof timestamp !== 'number' || !Number.isSafeInteger(timestamp) || timestamp < 0 || price === null || quantity === null || (side !== 'buy' && side !== 'sell') || tradeId === '') return null
  return { timestamp, venue: VENUE, address, symbol: INSTRUMENT, price, quantity, side, tradeId }
}
/** Creates the Hyperliquid Account Fills connector; the CCXT Pro module imports lazily on first exchange creation. */
export function createHyperliquidConnector(options: HyperliquidConnectorOptions = {}): AccountFillsConnector {
  const createExchange = options.createExchange ?? ((address: string) => createCcxtLazyLoader<HyperliquidAccountFillsExchange>(() => import('ccxt/pro/hyperliquid.js'), { walletAddress: address, enableRateLimit: true }).create()), reconnectDelayMs = options.reconnectDelayMs ?? defaultReconnectDelayMs
  return {
    identity: HYPERLIQUID_IDENTITY, availableData: HYPERLIQUID_AVAILABLE_DATA, accountFillsAvailableData: HYPERLIQUID_ACCOUNT_FILLS_DATA,
    subscribeTrades(instrument: string, _listener: TradesListener): TradesSubscription { throw new Error(`Unsupported instrument "${instrument}" for ${HYPERLIQUID_IDENTITY.id}: trades are not supplied.`) },
    subscribeAccountFills(instrument: string, address: string, listener: AccountFillsListener): AccountFillsSubscription {
      if (instrument !== INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${HYPERLIQUID_IDENTITY.id}.`)
      const tracked = normalisePublicWalletAddress(address)
      if (tracked === null) throw new Error(`Invalid public wallet address for ${HYPERLIQUID_IDENTITY.id}; read-only public addresses only.`)
      let active = true, activeClient: HyperliquidAccountFillsExchange | undefined, wakeRetry: (() => void) | undefined
      const closedClients = new WeakSet<HyperliquidAccountFillsExchange>()
      const notifyError = (error: unknown): void => { try { listener.onError?.(error) } catch { /* listener errors stay isolated */ } }
      const closeClient = async (client: HyperliquidAccountFillsExchange): Promise<void> => { if (closedClients.has(client)) return; closedClients.add(client); try { await client.close?.() } catch { /* teardown is best effort */ } }
      const stopClient = (client: HyperliquidAccountFillsExchange): void => { try { const pending = client.unWatchMyTrades?.(); if (pending) void Promise.resolve(pending).catch(() => {}) } catch { /* close() is the hard stop */ }; void closeClient(client) }
      const waitRetry = (ms: number): Promise<void> => new Promise((resolve) => { if (!active || ms <= 0) return resolve(); const timer = setTimeout(() => { wakeRetry = undefined; resolve() }, ms); wakeRetry = () => { clearTimeout(timer); wakeRetry = undefined; resolve() } })
      const deliver = (raw: unknown): void => { const fill = normaliseHyperliquidAccountFill(raw, tracked); if (fill === null) return; try { listener.onAccountFill(fill) } catch (error) { notifyError(error) } }
      const run = async (): Promise<void> => {
        let attempt = 0
        while (active) {
          let client: HyperliquidAccountFillsExchange | undefined
          try {
            client = await createExchange(tracked); if (!active) break
            activeClient = client
            while (active) { const batch = await client.watchMyTrades(); if (!active) break; attempt = 0; if (!Array.isArray(batch)) continue; for (const raw of batch) deliver(raw) }
          } catch (error) { if (active) notifyError(error) } finally { if (client) { if (activeClient === client) activeClient = undefined; await closeClient(client) } }
          if (!active) break
          await waitRetry(reconnectDelayMs(attempt)); attempt += 1
        }
      }
      void run().catch((error) => { if (active) notifyError(error) })
      return { unsubscribe(): void { if (!active) return; active = false; wakeRetry?.(); const client = activeClient; activeClient = undefined; if (client) stopClient(client) } }
    },
  }
}
