import type { AccountFill, AccountFillsCapability, AccountFillsConnector, AccountFillsListener, AccountFillsSubscription, Candle, CandlesListener, CandlesSubscription, DataCapability, ModuleIdentity, OrderBook, OrderBookCapability, OrderBookLevel, OrderBookListener, OrderBookSubscription, Timeframe, Trade, TradesListener, TradesSubscription } from '../../contracts/index.ts'
import { ACCOUNT_FILLS_INSTRUMENT, normalisePublicWalletAddress, TIMEFRAMES } from '../../contracts/index.ts'
import { normaliseAccountFillsRange, type AccountFillsRange } from '../../contracts/accountFills.ts'
import { createCcxtLazyLoader } from '../shared/ccxtLoader.ts'
/** Hyperliquid connector identity; mirrors the static registry metadata record. */
export const HYPERLIQUID_IDENTITY: ModuleIdentity = { id: 'hyperliquid', displayName: 'Hyperliquid', version: '0.1.0', author: '0xViz' }
/** Base DataCapabilities: public BTCUSDT perpetual Trades and Candles. */
export const HYPERLIQUID_AVAILABLE_DATA: readonly DataCapability[] = [{ dataType: 'trades', instruments: ['BTCUSDT'] }, { dataType: 'candles', instruments: ['BTCUSDT'] }]
/** Declared extended Order Book capability: BTCUSDT perpetual full snapshots. */
export const HYPERLIQUID_ORDER_BOOK_DATA: readonly OrderBookCapability[] = [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }]
export const HYPERLIQUID_ACCOUNT_FILLS_DATA: readonly AccountFillsCapability[] = [{ dataType: 'accountFills', instruments: [ACCOUNT_FILLS_INSTRUMENT] }]
const VENUE = 'hyperliquid', INSTRUMENT = ACCOUNT_FILLS_INSTRUMENT, MARKET_INSTRUMENT = 'BTCUSDT', CCXT_SYMBOL = 'BTC/USDC:USDC'
/**
 * CCXT First (ccxt@4.5.99): ccxt/pro/hyperliquid.js declares has.watchMyTrades for #39 Account Fills
 * via the public userFills endpoint through handlePublicAddress (public `user`/`walletAddress`, no
 * credentials), and declares fetchOHLCV/watchOHLCV, fetchTrades/watchTrades and
 * fetchOrderBook/watchOrderBook with unWatchOHLCV/unWatchTrades/unWatchOrderBook. The unified BTC
 * perpetual symbol is BTC/USDC:USDC (base BTC, quote/settle USDC). Public Trades use watchTrades;
 * CCXT fetchTrades is userFills for a tracked address, so account-scoped fills remain #39 Account
 * Fills. The module is lazy-loaded only on first use (no eager CCXT import). Liquidations and Open
 * Interest/Funding Rate are excluded from this release (recorded on #68).
 */
export interface HyperliquidAccountFillsExchange { watchMyTrades(symbol?: string, since?: number, limit?: number, params?: Record<string, unknown>): Promise<readonly unknown[]>; fetchMyTrades?(symbol?: string, since?: number, limit?: number, params?: Record<string, unknown>): Promise<readonly unknown[]>; unWatchMyTrades?(symbol?: string, params?: Record<string, unknown>): Promise<unknown>; close?(): Promise<unknown> | unknown }
export interface HyperliquidMarketExchange {
  watchTrades(symbol: string): Promise<readonly unknown[]>
  unWatchTrades?(symbol: string): Promise<unknown>
  fetchOHLCV(symbol: string, timeframe: string, since?: number, limit?: number): Promise<readonly unknown[]>
  watchOHLCV(symbol: string, timeframe: string): Promise<readonly unknown[]>
  unWatchOHLCV?(symbol: string, timeframe?: string): Promise<unknown>
  watchOrderBook?(symbol: string): Promise<unknown>
  unWatchOrderBook?(symbol: string): Promise<unknown>
  close?(): Promise<unknown> | unknown
}
export interface HyperliquidConnectorOptions {
  /** Test seam: CCXT client factory per tracked public address for #39 Account Fills. */
  createExchange?: (address: string) => Promise<HyperliquidAccountFillsExchange>
  /** Test seam: CCXT client factory for public Trades, Candles and Order Book streams/history. */
  createMarketExchange?: () => Promise<HyperliquidMarketExchange>
  reconnectDelayMs?: (attempt: number) => number
  /** Test seam: bounded wait (ms) for unWatch before close on teardown (default 1000). */
  unwatchTimeoutMs?: number
}
/** Hyperliquid connector contract: public BTCUSDT market data plus preserved #39 Account Fills. */
export interface HyperliquidConnector extends AccountFillsConnector {
  readonly orderBookAvailableData: readonly OrderBookCapability[]
  fetchCandleHistory(instrument: string, timeframe: Timeframe, older?: { before: number; limit: number }): Promise<readonly Candle[]>
  subscribeCandles(instrument: string, timeframe: Timeframe, listener: CandlesListener): CandlesSubscription
  subscribeOrderBook(instrument: string, listener: OrderBookListener): OrderBookSubscription
}
const UNWATCH_TIMEOUT_MS = 1000
/** Upstream userFillsByTime response cap per page and bounded history page budget. */
const FILL_HISTORY_PAGE_SIZE = 2000, MAX_FILL_HISTORY_PAGES = 5
const TIMEFRAME_MS: Readonly<Record<Timeframe, number>> = { '1m': 60_000, '5m': 300_000, '15m': 900_000, '30m': 1_800_000, '1h': 3_600_000, '2h': 7_200_000, '4h': 14_400_000, '1d': 86_400_000, '1w': 604_800_000 }
const defaultReconnectDelayMs = (attempt: number): number => Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5))
const positiveNumber = (value: unknown): number | null => { if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null; if (typeof value !== 'string' || value.trim() === '') return null; const parsed = Number(value); return Number.isFinite(parsed) && parsed > 0 ? parsed : null }
const isTimeframe = (value: string): value is Timeframe => (TIMEFRAMES as readonly string[]).includes(value)
const nonNegativeNumber = (value: unknown): number | null => { if (typeof value !== 'number' && typeof value !== 'string') return null; if (typeof value === 'string' && value.trim() === '') return null; const parsed = typeof value === 'number' ? value : Number(value); return Number.isFinite(parsed) && parsed >= 0 ? parsed : null }
const isTimestamp = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const notifyListenerError = (listener: { onError?(error: unknown): void }, error: unknown): void => { try { listener.onError?.(error) } catch { /* listener errors stay isolated */ } }
/** Maps one CCXT unified trade to Account Fills for the declared BTC market, dropping malformed values; side preserves the tracked account's execution/order side for maker and taker fills (CCXT trade.side) without inversion. */
export function normaliseHyperliquidAccountFill(raw: unknown, address: string): AccountFill | null {
  if (typeof raw !== 'object' || raw === null) return null
  const trade = raw as Record<string, unknown>, symbol = trade.symbol, timestamp = trade.timestamp, side = trade.side, rawId = trade.id, price = positiveNumber(trade.price), quantity = positiveNumber(trade.amount)
  const tradeId = typeof rawId === 'string' ? rawId : typeof rawId === 'number' && Number.isSafeInteger(rawId) && rawId >= 0 ? String(rawId) : ''
  if (typeof symbol !== 'string' || (symbol !== INSTRUMENT && !symbol.startsWith(`${INSTRUMENT}/`)) || typeof timestamp !== 'number' || !Number.isSafeInteger(timestamp) || timestamp < 0 || price === null || quantity === null || (side !== 'buy' && side !== 'sell') || tradeId === '') return null
  return { timestamp, venue: VENUE, address, symbol: INSTRUMENT, price, quantity, side, tradeId }
}
/** Maps one CCXT unified public trade to the #16 Trades contract for the declared BTCUSDT perpetual, dropping malformed values. */
export function normaliseHyperliquidTrade(raw: unknown, instrument: string): Trade | null {
  if (instrument !== MARKET_INSTRUMENT || typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Record<string, unknown>, timestamp = candidate.timestamp, side = candidate.side, rawId = candidate.id, price = positiveNumber(candidate.price), quantity = positiveNumber(candidate.amount)
  const tradeId = typeof rawId === 'string' ? rawId : typeof rawId === 'number' && Number.isSafeInteger(rawId) && rawId >= 0 ? String(rawId) : ''
  if (candidate.symbol !== CCXT_SYMBOL || !isTimestamp(timestamp) || price === null || quantity === null || (side !== 'buy' && side !== 'sell') || tradeId === '') return null
  return { timestamp, venue: VENUE, symbol: instrument, price, quantity, side, tradeId }
}
/** Maps one CCXT unified OHLCV row to the #22 Candle contract; CCXT omits close time, derived as openTime + interval - 1 ms. */
export function normaliseHyperliquidCandle(raw: unknown, instrument: string, timeframe: Timeframe): Candle | null {
  if (instrument !== MARKET_INSTRUMENT || !isTimeframe(timeframe) || !Array.isArray(raw) || raw.length < 6) return null
  const openTime = raw[0], open = positiveNumber(raw[1]), high = positiveNumber(raw[2]), low = positiveNumber(raw[3]), close = positiveNumber(raw[4]), volume = nonNegativeNumber(raw[5])
  if (!isTimestamp(openTime) || open === null || high === null || low === null || close === null || volume === null || high < low || open < low || open > high || close < low || close > high) return null
  const closeTime = openTime + TIMEFRAME_MS[timeframe] - 1
  return Number.isSafeInteger(closeTime) ? { openTime, closeTime, venue: VENUE, symbol: instrument, timeframe, open, high, low, close, volume } : null
}
function orderBookLevels(raw: unknown): OrderBookLevel[] | null {
  if (!Array.isArray(raw)) return null
  const levels: OrderBookLevel[] = []
  for (const item of raw) {
    if (!Array.isArray(item) || item.length < 2) return null
    const price = positiveNumber(item[0]), quantity = positiveNumber(item[1])
    if (price === null || quantity === null) return null
    levels.push({ price, quantity })
  }
  return levels
}
/** Maps one CCXT unified full order book snapshot to the #33 OrderBook contract with bids descending and asks ascending; malformed books are dropped. */
export function normaliseHyperliquidOrderBook(raw: unknown, instrument: string): OrderBook | null {
  if (instrument !== MARKET_INSTRUMENT || typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Record<string, unknown>, timestamp = candidate.timestamp
  if (candidate.symbol !== CCXT_SYMBOL || !isTimestamp(timestamp)) return null
  const bids = orderBookLevels(candidate.bids), asks = orderBookLevels(candidate.asks)
  return bids === null || asks === null ? null : { timestamp, venue: VENUE, symbol: instrument, bids: bids.sort((a, b) => b.price - a.price), asks: asks.sort((a, b) => a.price - b.price) }
}
/** Lazy loader for the CCXT Pro Hyperliquid module; the dynamic import runs only at first market exchange creation (#66 shared loader). */
const marketLoader = createCcxtLazyLoader<HyperliquidMarketExchange>(() => import('ccxt/pro/hyperliquid.js'), { enableRateLimit: true })
async function defaultCreateMarketExchange(): Promise<HyperliquidMarketExchange> { return marketLoader.create() }
interface HyperliquidStreamSpec<T> {
  createExchange: () => Promise<HyperliquidMarketExchange>
  watch: (client: HyperliquidMarketExchange) => Promise<unknown>
  handle: (raw: unknown) => readonly T[]
  deliver: (payload: T) => void
  stop: (client: HyperliquidMarketExchange) => Promise<unknown> | unknown
  notifyError: (error: unknown) => void
  reconnectDelayMs: (attempt: number) => number
  unwatchTimeoutMs: number
}
/** One CCXT market stream: lazy exchange creation, bounded reconnect, isolated listener errors and unWatch-awaiting idempotent teardown. */
function startHyperliquidStream<T>(spec: HyperliquidStreamSpec<T>): { unsubscribe(): void } {
  let active = true, activeClient: HyperliquidMarketExchange | undefined, wakeRetry: (() => void) | undefined
  const closedClients = new WeakSet<HyperliquidMarketExchange>()
  const closeClient = async (client: HyperliquidMarketExchange, pendingUnwatch?: Promise<unknown>): Promise<void> => {
    if (closedClients.has(client)) return
    closedClients.add(client)
    if (pendingUnwatch) {
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([pendingUnwatch, new Promise<void>((resolve) => { timer = setTimeout(resolve, spec.unwatchTimeoutMs) })])
      if (timer) clearTimeout(timer)
    }
    try { await client.close?.() } catch { /* teardown is best effort */ }
  }
  const stopClient = (client: HyperliquidMarketExchange): void => {
    let pendingUnwatch: Promise<unknown> | undefined
    try { const result = spec.stop(client); if (result) pendingUnwatch = Promise.resolve(result).catch(() => {}) } catch { /* close() is the hard stop */ }
    void closeClient(client, pendingUnwatch)
  }
  const waitRetry = (ms: number): Promise<void> => new Promise((resolve) => {
    if (!active || ms <= 0) return resolve()
    const timer = setTimeout(() => { wakeRetry = undefined; resolve() }, ms); wakeRetry = () => { clearTimeout(timer); wakeRetry = undefined; resolve() }
  })
  const run = async (): Promise<void> => {
    let attempt = 0
    while (active) {
      let client: HyperliquidMarketExchange | undefined
      try {
        client = await spec.createExchange(); if (!active) break
        activeClient = client
        while (active) {
          const raw = await spec.watch(client); if (!active) break
          attempt = 0
          for (const payload of spec.handle(raw)) {
            if (!active) break
            try { spec.deliver(payload) } catch (error) { spec.notifyError(error) }
          }
        }
      } catch (error) { if (active) spec.notifyError(error) } finally { if (client) { if (activeClient === client) activeClient = undefined; await closeClient(client) } }
      if (!active) break
      await waitRetry(spec.reconnectDelayMs(attempt)); attempt += 1
    }
  }
  void run().catch((error) => { if (active) spec.notifyError(error) })
  return { unsubscribe(): void { if (!active) return; active = false; wakeRetry?.(); const client = activeClient; activeClient = undefined; if (client) stopClient(client) } }
}
/** Creates the Hyperliquid connector; CCXT Pro imports lazily on first exchange creation for all capabilities. */
export function createHyperliquidConnector(options: HyperliquidConnectorOptions = {}): HyperliquidConnector {
  const createExchange = options.createExchange ?? ((address: string) => createCcxtLazyLoader<HyperliquidAccountFillsExchange>(() => import('ccxt/pro/hyperliquid.js'), { walletAddress: address, enableRateLimit: true }).create()),
    createMarketExchange = options.createMarketExchange ?? defaultCreateMarketExchange,
    reconnectDelayMs = options.reconnectDelayMs ?? defaultReconnectDelayMs,
    unwatchTimeoutMs = options.unwatchTimeoutMs ?? UNWATCH_TIMEOUT_MS
  return {
    identity: HYPERLIQUID_IDENTITY, availableData: HYPERLIQUID_AVAILABLE_DATA, orderBookAvailableData: HYPERLIQUID_ORDER_BOOK_DATA, accountFillsAvailableData: HYPERLIQUID_ACCOUNT_FILLS_DATA,
    subscribeTrades(instrument: string, listener: TradesListener): TradesSubscription {
      if (instrument !== MARKET_INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${HYPERLIQUID_IDENTITY.id}.`)
      return startHyperliquidStream<Trade>({
        createExchange: createMarketExchange, reconnectDelayMs, unwatchTimeoutMs,
        watch: (client) => client.watchTrades(CCXT_SYMBOL),
        handle: (raw) => Array.isArray(raw) ? raw.map((item) => normaliseHyperliquidTrade(item, instrument)).filter((trade): trade is Trade => trade !== null) : [],
        deliver: (trade) => listener.onTrade(trade),
        stop: (client) => client.unWatchTrades?.(CCXT_SYMBOL),
        notifyError: (error) => notifyListenerError(listener, error),
      })
    },
    async fetchCandleHistory(instrument: string, timeframe: Timeframe, older?: { before: number; limit: number }): Promise<readonly Candle[]> {
      if (instrument !== MARKET_INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${HYPERLIQUID_IDENTITY.id}.`)
      if (!isTimeframe(timeframe)) throw new Error(`Unsupported timeframe "${timeframe}" for ${HYPERLIQUID_IDENTITY.id}.`)
      if (older !== undefined && (!Number.isSafeInteger(older.before) || older.before < 0 || !Number.isSafeInteger(older.limit) || older.limit <= 0)) {
        throw new Error(`Invalid older candle page for ${HYPERLIQUID_IDENTITY.id}.`)
      }
      const client = await createMarketExchange()
      try {
        // Older pages request CCXT's fetchOHLCV window [before - limit * interval, before) and filter
        // strictly older than the boundary; callers without a page request keep the latest window.
        const rows = older === undefined
          ? await client.fetchOHLCV(CCXT_SYMBOL, timeframe)
          : await client.fetchOHLCV(CCXT_SYMBOL, timeframe, Math.max(0, older.before - older.limit * TIMEFRAME_MS[timeframe]), older.limit)
        if (!Array.isArray(rows)) throw new Error('CCXT fetchOHLCV returned a non-array response.')
        const byOpenTime = new Map<number, Candle>()
        for (const raw of rows) { const candle = normaliseHyperliquidCandle(raw, instrument, timeframe); if (candle !== null && (older === undefined || candle.openTime < older.before)) byOpenTime.set(candle.openTime, candle) }
        return [...byOpenTime.values()].sort((a, b) => a.openTime - b.openTime)
      } finally { try { await client.close?.() } catch { /* teardown is best effort */ } }
    },
    subscribeCandles(instrument: string, timeframe: Timeframe, listener: CandlesListener): CandlesSubscription {
      if (instrument !== MARKET_INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${HYPERLIQUID_IDENTITY.id}.`)
      if (!isTimeframe(timeframe)) throw new Error(`Unsupported timeframe "${timeframe}" for ${HYPERLIQUID_IDENTITY.id}.`)
      return startHyperliquidStream<Candle>({
        createExchange: createMarketExchange, reconnectDelayMs, unwatchTimeoutMs,
        watch: (client) => client.watchOHLCV(CCXT_SYMBOL, timeframe),
        handle: (raw) => Array.isArray(raw) ? raw.map((row) => normaliseHyperliquidCandle(row, instrument, timeframe)).filter((candle): candle is Candle => candle !== null) : [],
        deliver: (candle) => listener.onCandle(candle),
        stop: (client) => client.unWatchOHLCV?.(CCXT_SYMBOL, timeframe),
        notifyError: (error) => notifyListenerError(listener, error),
      })
    },
    subscribeOrderBook(instrument: string, listener: OrderBookListener): OrderBookSubscription {
      if (instrument !== MARKET_INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${HYPERLIQUID_IDENTITY.id}.`)
      return startHyperliquidStream<OrderBook>({
        createExchange: createMarketExchange, reconnectDelayMs, unwatchTimeoutMs,
        watch: (client) => { const watch = client.watchOrderBook?.bind(client); if (!watch) throw new Error(`CCXT watchOrderBook is unavailable for ${HYPERLIQUID_IDENTITY.id}.`); return watch(CCXT_SYMBOL) },
        handle: (raw) => { const orderBook = normaliseHyperliquidOrderBook(raw, instrument); return orderBook === null ? [] : [orderBook] },
        deliver: (orderBook) => listener.onOrderBook(orderBook),
        stop: (client) => client.unWatchOrderBook?.(CCXT_SYMBOL),
        notifyError: (error) => notifyListenerError(listener, error),
      })
    },
    async fetchAccountFillsHistory(instrument: string, address: string, range: AccountFillsRange): Promise<readonly AccountFill[]> {
      if (instrument !== INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${HYPERLIQUID_IDENTITY.id}.`)
      const tracked = normalisePublicWalletAddress(address), window = normaliseAccountFillsRange(range)
      if (tracked === null) throw new Error(`Invalid public wallet address for ${HYPERLIQUID_IDENTITY.id}; read-only public addresses only.`)
      if (window === null) throw new Error(`Invalid Account Fills history range for ${HYPERLIQUID_IDENTITY.id}.`)
      const client = await createExchange(tracked), byTradeId = new Map<string, AccountFill>()
      try {
        // CCXT fetchMyTrades with since+until uses the public userFillsByTime window, which has no coin
        // filter: the server caps one page at 2000 fills across all coins and CCXT filters the requested
        // symbol client-side afterwards. The page is therefore requested without a symbol so page
        // fullness and cursor progress come from the unfiltered rows (a BTC-only page can legitimately
        // hold fewer than 2000 rows, and a full all-coin page can hold no BTC rows); each page advances
        // to the newest raw fill time (inclusive, identity dedupe removes repeats) within the bounded
        // page budget, while normaliseHyperliquidAccountFill keeps the BTC fills.
        let cursor = window.startTime
        for (let page = 0; page < MAX_FILL_HISTORY_PAGES; page += 1) {
          const fetchPage = client.fetchMyTrades?.bind(client)
          if (!fetchPage) throw new Error(`CCXT fetchMyTrades is unavailable for ${HYPERLIQUID_IDENTITY.id}.`)
          const rows = await fetchPage(undefined, cursor, FILL_HISTORY_PAGE_SIZE, { until: window.endTime })
          if (!Array.isArray(rows)) throw new Error('CCXT fetchMyTrades returned a non-array response.')
          let newest = cursor
          for (const raw of rows) {
            const rawTimestamp = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>).timestamp : undefined
            if (isTimestamp(rawTimestamp) && rawTimestamp > newest) newest = rawTimestamp
            const fill = normaliseHyperliquidAccountFill(raw, tracked)
            const owner = typeof raw === 'object' && raw !== null && typeof (raw as Record<string, unknown>).address === 'string' ? normalisePublicWalletAddress((raw as Record<string, unknown>).address) : null
            if (fill === null || (owner !== null && owner.toLowerCase() !== tracked.toLowerCase()) || fill.timestamp < window.startTime || fill.timestamp >= window.endTime) continue
            if (!byTradeId.has(fill.tradeId)) byTradeId.set(fill.tradeId, fill)
          }
          if (rows.length < FILL_HISTORY_PAGE_SIZE || newest <= cursor || newest >= window.endTime) break
          cursor = newest
        }
      } finally { try { await client.close?.() } catch { /* teardown is best effort */ } }
      return [...byTradeId.values()].sort((a, b) => a.timestamp - b.timestamp || a.tradeId.localeCompare(b.tradeId))
    },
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
