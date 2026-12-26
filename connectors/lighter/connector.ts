import type { AccountFill, AccountFillsCapability, AccountFillsConnector, AccountFillsListener, AccountFillsSubscription, DataCapability, Liquidation, LiquidationCapability, LiquidationsListener, LiquidationsSubscription, LiquidationSide, ModuleIdentity, OrderBook, OrderBookCapability, OrderBookLevel, OrderBookListener, OrderBookSubscription, Trade, TradesListener, TradesSubscription } from '../../contracts/index.ts'
import { ACCOUNT_FILLS_INSTRUMENT, normalisePublicWalletAddress } from '../../contracts/index.ts'
import { normaliseAccountFillsRange, type AccountFillsRange } from '../../contracts/accountFills.ts'
import { createCcxtLazyLoader } from '../shared/ccxtLoader.ts'
const VENUE = 'lighter', INSTRUMENT = ACCOUNT_FILLS_INSTRUMENT, MARKET_INSTRUMENT = 'BTCUSDT', CCXT_SYMBOL = 'BTC/USDC:USDC'
/** Lighter connector identity; mirrors the static registry metadata record. */
export const LIGHTER_IDENTITY: ModuleIdentity = { id: 'lighter', displayName: 'Lighter', version: '0.1.0', author: '0xViz' }
export const LIGHTER_AVAILABLE_DATA: readonly DataCapability[] = [{ dataType: 'trades', instruments: [MARKET_INSTRUMENT] }], LIGHTER_ORDER_BOOK_DATA: readonly OrderBookCapability[] = [{ dataType: 'orderBook', instruments: [MARKET_INSTRUMENT] }], LIGHTER_LIQUIDATIONS_DATA: readonly LiquidationCapability[] = [{ dataType: 'liquidations', instruments: [MARKET_INSTRUMENT] }], LIGHTER_ACCOUNT_FILLS_DATA: readonly AccountFillsCapability[] = [{ dataType: 'accountFills', instruments: [ACCOUNT_FILLS_INSTRUMENT] }]
/**
 * CCXT First (ccxt@4.5.99): ccxt/pro/lighter.js declares has.watchMyTrades and uses the public
 * account_all_trades/{accountIndex} WebSocket channel via subscribePublic (no signing/auth);
 * handleAccountIndex derives the public account index from `walletAddress` via the public
 * accountsByL1Address endpoint without a private key, and fetchMyTrades reads the public trades
 * endpoint. Read-only Account Fills are CCXT-supported, so no native fallback is required; the
 * module is lazy-loaded only on first use (no eager CCXT import).
 */
export interface LighterAccountFillsExchange { watchMyTrades(symbol?: string, since?: number, limit?: number, params?: Record<string, unknown>): Promise<readonly unknown[]>; fetchMyTrades?(symbol?: string, since?: number, limit?: number, params?: Record<string, unknown>): Promise<readonly unknown[]>; unWatchMyTrades?(symbol?: string, params?: Record<string, unknown>): Promise<unknown>; close?(): Promise<unknown> | unknown }
/** Public market-stream surface of ccxt/pro/lighter.js for the declared BTCUSDT (ccxt BTC/USDC:USDC) perpetual; CCXT declares fetchTrades/watchTrades/fetchOrderBook/watchOrderBook/watchLiquidations, while fetchOHLCV has watchOHLCV=false (candles deferred) and fetchOpenInterest/fetchFundingRate are false. */
export interface LighterMarketExchange { watchTrades(symbol: string): Promise<readonly unknown[]>; unWatchTrades?(symbol: string): Promise<unknown>; watchOrderBook(symbol: string): Promise<unknown>; unWatchOrderBook?(symbol: string): Promise<unknown>; watchLiquidations(symbol: string): Promise<readonly unknown[]>; unWatchLiquidations?(symbol: string): Promise<unknown>; close?(): Promise<unknown> | unknown }
/** Lighter connector: declared Trades, Order Book, Liquidations and preserved Account Fills capabilities. */
export interface LighterConnector extends AccountFillsConnector { readonly orderBookAvailableData: readonly OrderBookCapability[]; readonly liquidationAvailableData: readonly LiquidationCapability[]; subscribeOrderBook(instrument: string, listener: OrderBookListener): OrderBookSubscription; subscribeLiquidations(instrument: string, listener: LiquidationsListener): LiquidationsSubscription }
export interface LighterConnectorOptions { /** Test seams: CCXT client factories per tracked public address and per public market stream. */ createExchange?: (address: string) => Promise<LighterAccountFillsExchange>; createMarketExchange?: () => Promise<LighterMarketExchange>; reconnectDelayMs?: (attempt: number) => number }
const defaultReconnectDelayMs = (attempt: number): number => Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5))
/** Lighter's public /trades page cap is 100; the public per-account history window is ~3000 trades. */
const LIGHTER_FILL_HISTORY_PAGE_LIMIT = 100, MAX_LIGHTER_FILL_HISTORY_PAGES = 30
const positiveNumber = (value: unknown): number | null => { if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null; if (typeof value !== 'string' || value.trim() === '') return null; const parsed = Number(value); return Number.isFinite(parsed) && parsed > 0 ? parsed : null }
const isTimestamp = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const ccxtTradeId = (value: unknown): string | null => typeof value === 'string' ? (value.length > 0 ? value : null) : typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : null
/** Maps one CCXT unified trade on BTC/USDC:USDC to the #16 Trade contract; malformed values are dropped. */
export function normaliseLighterTrade(raw: unknown, instrument: string): Trade | null {
  if (instrument !== MARKET_INSTRUMENT || typeof raw !== 'object' || raw === null) return null
  const trade = raw as Record<string, unknown>, timestamp = trade.timestamp, price = positiveNumber(trade.price), quantity = positiveNumber(trade.amount), tradeId = ccxtTradeId(trade.id), side = trade.side
  if (trade.symbol !== CCXT_SYMBOL || !isTimestamp(timestamp) || price === null || quantity === null || tradeId === null || (side !== 'buy' && side !== 'sell')) return null
  return { timestamp, venue: VENUE, symbol: instrument, price, quantity, side, tradeId }
}
function orderBookLevels(raw: unknown): OrderBookLevel[] | null {
  if (!Array.isArray(raw)) return null
  const levels: OrderBookLevel[] = []
  for (const item of raw) { if (!Array.isArray(item) || item.length < 2) return null; const price = positiveNumber(item[0]), quantity = positiveNumber(item[1]); if (price === null || quantity === null) return null; levels.push({ price, quantity }) }
  return levels
}
/** Maps one CCXT unified full order book snapshot on BTC/USDC:USDC to the #33 OrderBook contract; malformed books are dropped. */
export function normaliseLighterOrderBook(raw: unknown, instrument: string): OrderBook | null {
  if (instrument !== MARKET_INSTRUMENT || typeof raw !== 'object' || raw === null) return null
  const book = raw as Record<string, unknown>, timestamp = book.timestamp
  if (book.symbol !== CCXT_SYMBOL || !isTimestamp(timestamp)) return null
  const bids = orderBookLevels(book.bids), asks = orderBookLevels(book.asks)
  return bids === null || asks === null ? null : { timestamp, venue: VENUE, symbol: instrument, bids, asks }
}
/** Maps one CCXT unified live liquidation on BTC/USDC:USDC to the #35 Liquidations contract; side is the liquidated position. */
export function normaliseLighterLiquidation(raw: unknown, instrument: string): Liquidation | null {
  if (instrument !== MARKET_INSTRUMENT || typeof raw !== 'object' || raw === null) return null
  const event = raw as Record<string, unknown>, timestamp = event.timestamp, price = positiveNumber(event.price), quantity = positiveNumber(event.baseValue), rawSide = event.side
  const side: LiquidationSide | null = rawSide === 'sell' ? 'long' : rawSide === 'buy' ? 'short' : null
  if (event.symbol !== CCXT_SYMBOL || !isTimestamp(timestamp) || price === null || quantity === null || side === null) return null
  const quoteValue = event.quoteValue, notional = quoteValue === undefined || quoteValue === null ? price * quantity : positiveNumber(quoteValue)
  if (notional === null || !Number.isFinite(notional) || notional <= 0) return null
  return { timestamp, venue: VENUE, symbol: instrument, side, price, quantity, notional }
}
function normaliseBatch<T>(raw: unknown, normalise: (item: unknown) => T | null): readonly T[] {
  if (!Array.isArray(raw)) return []
  const payloads: T[] = []
  for (const item of raw) { const payload = normalise(item); if (payload !== null) payloads.push(payload) }
  return payloads
}
interface MarketStreamConfig<TListener extends { onError?(error: unknown): void }, TPayload> { readonly createExchange: () => Promise<LighterMarketExchange>; readonly reconnectDelayMs: (attempt: number) => number; readonly listener: TListener; readonly watch: (client: LighterMarketExchange) => Promise<unknown>; readonly unwatch: (client: LighterMarketExchange) => Promise<unknown> | unknown; readonly normalise: (raw: unknown) => readonly TPayload[]; readonly notify: (listener: TListener, payload: TPayload) => void }
/** Shared lifecycle for one market stream: reconnect with capped backoff, malformed-payload drops and idempotent teardown that awaits unWatch (bounded) before close. */
function subscribeMarketStream<TListener extends { onError?(error: unknown): void }, TPayload>(config: MarketStreamConfig<TListener, TPayload>): { unsubscribe(): void } {
  const { createExchange, reconnectDelayMs, listener, watch, unwatch, normalise, notify } = config
  let active = true, activeClient: LighterMarketExchange | undefined, wakeRetry: (() => void) | undefined
  const closedClients = new WeakSet<LighterMarketExchange>(), stopPromises = new WeakMap<LighterMarketExchange, Promise<void>>()
  const notifyError = (error: unknown): void => { try { listener.onError?.(error) } catch { /* listener errors stay isolated */ } }
  const waitBounded = (pending: Promise<unknown>): Promise<void> => new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => { settled = true; resolve() }, 1000)
    const finish = (): void => { if (settled) return; settled = true; clearTimeout(timer); resolve() }
    pending.then(finish, finish)
  })
  const closeClient = async (client: LighterMarketExchange): Promise<void> => { if (closedClients.has(client)) return; closedClients.add(client); try { await client.close?.() } catch { /* teardown is best effort */ } }
  const stopClient = (client: LighterMarketExchange): Promise<void> => {
    const existing = stopPromises.get(client); if (existing) return existing
    const pending = (async () => { try { const unsubscribed = unwatch(client); if (unsubscribed) await waitBounded(Promise.resolve(unsubscribed).catch(() => {})) } catch { /* close() is the hard stop */ }; await closeClient(client) })()
    stopPromises.set(client, pending); return pending
  }
  const waitRetry = (ms: number): Promise<void> => new Promise((resolve) => {
    if (!active || ms <= 0) return resolve()
    const timer = setTimeout(() => { wakeRetry = undefined; resolve() }, ms); wakeRetry = () => { clearTimeout(timer); wakeRetry = undefined; resolve() }
  })
  const run = async (): Promise<void> => {
    let attempt = 0
    while (active) {
      let client: LighterMarketExchange | undefined, started = false
      try {
        client = await createExchange(); if (!active) break
        activeClient = client; started = true
        while (active) { const raw = await watch(client); if (!active) break; attempt = 0; for (const payload of normalise(raw)) { if (!active) break; try { notify(listener, payload) } catch (error) { notifyError(error) } } }
      } catch (error) { if (active) notifyError(error) } finally {
        if (client) { if (activeClient === client) activeClient = undefined; if (!active && started) await stopClient(client); else await closeClient(client) }
      }
      if (!active) break
      await waitRetry(reconnectDelayMs(attempt)); attempt += 1
    }
  }
  void run().catch((error) => { if (active) notifyError(error) })
  return { unsubscribe(): void { if (!active) return; active = false; wakeRetry?.(); const client = activeClient; activeClient = undefined; if (client) void stopClient(client) } }
}
/** Maps one CCXT unified trade to Account Fills for the declared BTC market, dropping malformed values; side preserves the tracked account's execution/order side for maker and taker fills (CCXT trade.side) without inversion. */
export function normaliseLighterAccountFill(raw: unknown, address: string): AccountFill | null {
  if (typeof raw !== 'object' || raw === null) return null
  const trade = raw as Record<string, unknown>, symbol = trade.symbol, timestamp = trade.timestamp, side = trade.side, rawId = trade.id, price = positiveNumber(trade.price), quantity = positiveNumber(trade.amount)
  const tradeId = typeof rawId === 'string' ? rawId : typeof rawId === 'number' && Number.isSafeInteger(rawId) && rawId >= 0 ? String(rawId) : ''
  if (typeof symbol !== 'string' || (symbol !== INSTRUMENT && !symbol.startsWith(`${INSTRUMENT}/`)) || typeof timestamp !== 'number' || !Number.isSafeInteger(timestamp) || timestamp < 0 || price === null || quantity === null || (side !== 'buy' && side !== 'sell') || tradeId === '') return null
  return { timestamp, venue: VENUE, address, symbol: INSTRUMENT, price, quantity, side, tradeId }
}
/** Creates the Lighter connector; the CCXT Pro module imports lazily on first exchange creation for market streams or Account Fills. */
export function createLighterConnector(options: LighterConnectorOptions = {}): LighterConnector {
  const createExchange = options.createExchange ?? ((address: string) => createCcxtLazyLoader<LighterAccountFillsExchange>(() => import('ccxt/pro/lighter.js'), { walletAddress: address, enableRateLimit: true }).create()), reconnectDelayMs = options.reconnectDelayMs ?? defaultReconnectDelayMs
  const marketLoader = createCcxtLazyLoader<LighterMarketExchange>(() => import('ccxt/pro/lighter.js'), { enableRateLimit: true }), createMarketExchange = options.createMarketExchange ?? (() => marketLoader.create())
  const subscribeMarket = <TListener extends { onError?(error: unknown): void }, TPayload>(listener: TListener, watch: (client: LighterMarketExchange) => Promise<unknown>, unwatch: (client: LighterMarketExchange) => Promise<unknown> | unknown, normalise: (raw: unknown) => readonly TPayload[], notify: (listener: TListener, payload: TPayload) => void): { unsubscribe(): void } => subscribeMarketStream<TListener, TPayload>({ createExchange: createMarketExchange, reconnectDelayMs, listener, watch, unwatch, normalise, notify })
  return {
    identity: LIGHTER_IDENTITY, availableData: LIGHTER_AVAILABLE_DATA, orderBookAvailableData: LIGHTER_ORDER_BOOK_DATA, liquidationAvailableData: LIGHTER_LIQUIDATIONS_DATA, accountFillsAvailableData: LIGHTER_ACCOUNT_FILLS_DATA,
    subscribeTrades(instrument: string, listener: TradesListener): TradesSubscription {
      if (instrument !== MARKET_INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${LIGHTER_IDENTITY.id}.`)
      return subscribeMarket(listener, (client) => client.watchTrades(CCXT_SYMBOL), (client) => client.unWatchTrades?.(CCXT_SYMBOL), (raw) => normaliseBatch(raw, (item) => normaliseLighterTrade(item, MARKET_INSTRUMENT)), (target, trade) => target.onTrade(trade))
    },
    subscribeOrderBook(instrument: string, listener: OrderBookListener): OrderBookSubscription {
      if (instrument !== MARKET_INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${LIGHTER_IDENTITY.id}.`)
      return subscribeMarket(listener, (client) => client.watchOrderBook(CCXT_SYMBOL), (client) => client.unWatchOrderBook?.(CCXT_SYMBOL), (raw) => { const book = normaliseLighterOrderBook(raw, MARKET_INSTRUMENT); return book === null ? [] : [book] }, (target, book) => target.onOrderBook(book))
    },
    subscribeLiquidations(instrument: string, listener: LiquidationsListener): LiquidationsSubscription {
      if (instrument !== MARKET_INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${LIGHTER_IDENTITY.id}.`)
      // CCXT shares the public trade channel for liquidations and has no unWatchLiquidations; fall back to unWatchTrades before close.
      return subscribeMarket(listener, (client) => client.watchLiquidations(CCXT_SYMBOL), (client) => client.unWatchLiquidations?.(CCXT_SYMBOL) ?? client.unWatchTrades?.(CCXT_SYMBOL), (raw) => normaliseBatch(raw, (item) => normaliseLighterLiquidation(item, MARKET_INSTRUMENT)), (target, liquidation) => target.onLiquidation(liquidation))
    },
    async fetchAccountFillsHistory(instrument: string, address: string, range: AccountFillsRange): Promise<readonly AccountFill[]> {
      if (instrument !== INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${LIGHTER_IDENTITY.id}.`)
      const tracked = normalisePublicWalletAddress(address), window = normaliseAccountFillsRange(range)
      if (tracked === null) throw new Error(`Invalid public wallet address for ${LIGHTER_IDENTITY.id}; read-only public addresses only.`)
      if (window === null) throw new Error(`Invalid Account Fills history range for ${LIGHTER_IDENTITY.id}.`)
      const client = await createExchange(tracked), byTradeId = new Map<string, AccountFill>()
      try {
        // CCXT fetchMyTrades reads the public account trades endpoint as the account derived from the
        // public wallet address (no auth token or API key). The endpoint pages backwards from `from`
        // (CCXT until) newest first and CCXT re-sorts rows ascending, carrying next_cursor on the newest
        // row's info; scan every row and follow the cursor into older pages.
        let cursor: string | undefined
        for (let page = 0; page < MAX_LIGHTER_FILL_HISTORY_PAGES; page += 1) {
          const fetchPage = client.fetchMyTrades?.bind(client)
          if (!fetchPage) throw new Error(`CCXT fetchMyTrades is unavailable for ${LIGHTER_IDENTITY.id}.`)
          const rows = await fetchPage(CCXT_SYMBOL, window.startTime, LIGHTER_FILL_HISTORY_PAGE_LIMIT, cursor === undefined ? { until: window.endTime } : { until: window.endTime, cursor })
          if (!Array.isArray(rows)) throw new Error('CCXT fetchMyTrades returned a non-array response.')
          let next: string | undefined
          for (const raw of rows) {
            const record = typeof raw === 'object' && raw !== null ? (raw as { info?: Record<string, unknown> }).info?.next_cursor : undefined
            if (typeof record === 'string' && record !== '') next = record
            const fill = normaliseLighterAccountFill(raw, tracked)
            const owner = typeof raw === 'object' && raw !== null && typeof (raw as Record<string, unknown>).address === 'string' ? normalisePublicWalletAddress((raw as Record<string, unknown>).address) : null
            if (fill === null || (owner !== null && owner.toLowerCase() !== tracked.toLowerCase()) || fill.timestamp < window.startTime || fill.timestamp >= window.endTime) continue
            if (!byTradeId.has(fill.tradeId)) byTradeId.set(fill.tradeId, fill)
          }
          if (next === undefined || next === cursor) break
          cursor = next
        }
      } finally { try { await client.close?.() } catch { /* teardown is best effort */ } }
      return [...byTradeId.values()].sort((a, b) => a.timestamp - b.timestamp || a.tradeId.localeCompare(b.tradeId))
    },
    subscribeAccountFills(instrument: string, address: string, listener: AccountFillsListener): AccountFillsSubscription {
      if (instrument !== INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${LIGHTER_IDENTITY.id}.`)
      const tracked = normalisePublicWalletAddress(address)
      if (tracked === null) throw new Error(`Invalid public wallet address for ${LIGHTER_IDENTITY.id}; read-only public addresses only.`)
      let active = true, activeClient: LighterAccountFillsExchange | undefined, wakeRetry: (() => void) | undefined
      const closedClients = new WeakSet<LighterAccountFillsExchange>()
      const notifyError = (error: unknown): void => { try { listener.onError?.(error) } catch { /* listener errors stay isolated */ } }
      const closeClient = async (client: LighterAccountFillsExchange): Promise<void> => { if (closedClients.has(client)) return; closedClients.add(client); try { await client.close?.() } catch { /* teardown is best effort */ } }
      const stopClient = (client: LighterAccountFillsExchange): void => { try { const pending = client.unWatchMyTrades?.(); if (pending) void Promise.resolve(pending).catch(() => {}) } catch { /* close() is the hard stop */ }; void closeClient(client) }
      const waitRetry = (ms: number): Promise<void> => new Promise((resolve) => { if (!active || ms <= 0) return resolve(); const timer = setTimeout(() => { wakeRetry = undefined; resolve() }, ms); wakeRetry = () => { clearTimeout(timer); wakeRetry = undefined; resolve() } })
      const deliver = (raw: unknown): void => { const fill = normaliseLighterAccountFill(raw, tracked); if (fill === null) return; try { listener.onAccountFill(fill) } catch (error) { notifyError(error) } }
      const run = async (): Promise<void> => {
        let attempt = 0
        while (active) {
          let client: LighterAccountFillsExchange | undefined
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
