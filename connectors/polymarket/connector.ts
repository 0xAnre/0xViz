import type {
  Connector,
  DataCapability,
  DataType,
  ModuleIdentity,
  OrderBook,
  OrderBookCapability,
  OrderBookLevel,
  OrderBookListener,
  OrderBookSubscription,
  PolymarketInstrument,
  PolymarketMarket,
  TradesListener,
  TradesSubscription,
} from '../../contracts/index.ts'
import { createCcxtLazyLoader } from '../shared/ccxtLoader.ts'

/** Stable identity; mirrors the static registry metadata record for the connector. */
export const POLYMARKET_IDENTITY: ModuleIdentity = { id: 'polymarket', displayName: 'Polymarket', version: '0.1.0', author: '0xViz' }
export const POLYMARKET_VENUE = 'polymarket'
/** Base DataType capabilities: Trades and Candles are out of scope for the confirmed first-release matrix. */
export const POLYMARKET_AVAILABLE_DATA: readonly DataCapability[] = []
/**
 * CCXT First decision (ccxt@4.5.99): the prediction-market CLOB lives in `ccxt/prediction/polymarket.js`
 * (`has.prediction`, `fetchMarkets`, `fetchOrderBook`, `watchOrderBook` are true). `ccxt/pro/polymarket.js`
 * and `ccxt/polymarket.js` are the separate Polymarket perpetual-futures venue, not the prediction CLOB.
 * Both confirmed capabilities are CCXT-supported, so no native Polymarket CLOB/Gamma fallback is implemented.
 */
export const POLYMARKET_CCXT_MODULE = 'ccxt/prediction/polymarket.js'
export const POLYMARKET_CAPABILITY_DECISIONS: Readonly<Record<'markets' | 'orderBook', { mode: 'ccxt'; module: string; reason: string }>> = {
  markets: { mode: 'ccxt', module: POLYMARKET_CCXT_MODULE, reason: 'CCXT prediction/polymarket declares fetchMarkets (Gamma events -> outcome tokens) and loadMarkets populates the outcome cache.' },
  orderBook: { mode: 'ccxt', module: POLYMARKET_CCXT_MODULE, reason: 'CCXT prediction/polymarket declares watchOrderBook (CLOB book snapshot + price_change deltas); it has no unWatchOrderBook, so unsubscribe closes the client.' },
}
/** Lazy loader for the CCXT prediction-market Polymarket module; the dynamic import runs only at first use (#66 shared loader). */
const polymarketLoader = createCcxtLazyLoader<PolymarketExchange>(() => import('ccxt/prediction/polymarket.js'), { enableRateLimit: true })
async function defaultCreateExchange(): Promise<PolymarketExchange> { return polymarketLoader.create() }

/** Minimal CCXT prediction/polymarket surface used by the connector. */
export interface PolymarketExchange {
  loadMarkets?(reload?: boolean, params?: Record<string, unknown>): Promise<unknown>
  watchOrderBook?(outcome: string, limit?: number, params?: Record<string, unknown>): Promise<unknown>
  close?(): Promise<unknown>
}
export interface PolymarketConnectorOptions { createExchange?: () => Promise<PolymarketExchange>; reconnectDelayMs?: (attempt: number) => number }
export interface PolymarketFetchMarketsOptions { status?: 'active' | 'closed' | 'all'; limit?: number; reload?: boolean }
export type PolymarketExtendedDataType = DataType | 'markets' | 'orderBook'
export interface PolymarketExtendedDataCapability { readonly dataType: PolymarketExtendedDataType; readonly instruments: readonly string[] }
/** Extended Connector contract: #65 markets/instruments metadata plus the #33 Order Book capability, with instruments derived from loaded metadata. */
export interface PolymarketConnector extends Connector {
  readonly markets: readonly PolymarketMarket[]
  readonly orderBookAvailableData: readonly OrderBookCapability[]
  readonly extendedAvailableData: readonly PolymarketExtendedDataCapability[]
  fetchMarkets(options?: PolymarketFetchMarketsOptions): Promise<readonly PolymarketMarket[]>
  subscribeOrderBook(instrument: string, listener: OrderBookListener): OrderBookSubscription
}
const defaultReconnectDelayMs = (attempt: number): number => Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5))

function stringValue(value: unknown): string | null { return typeof value === 'string' && value.trim() !== '' ? value : null }
function finiteNumber(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && value.trim() === '') return null
  const numberValue = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numberValue) ? numberValue : null
}
function positiveNumber(value: unknown): number | null { const numberValue = finiteNumber(value); return numberValue !== null && numberValue > 0 ? numberValue : null }
function isTimestamp(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 }
const CONDITION_ID = /^0x[0-9a-fA-F]{64}$/

function normaliseOutcome(raw: unknown): PolymarketInstrument | null {
  if (typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Record<string, unknown>
  const symbol = stringValue(candidate.outcome), tokenId = stringValue(candidate.outcomeId), label = stringValue(candidate.label)
  return symbol === null || tokenId === null || label === null ? null : { symbol, tokenId, label }
}

/** Maps one CCXT prediction market to the #65 PolymarketMarket contract, dropping malformed values. */
export function normaliseCcxtPolymarketMarket(raw: unknown): PolymarketMarket | null {
  if (typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Record<string, unknown>
  const info = typeof candidate.info === 'object' && candidate.info !== null ? candidate.info as Record<string, unknown> : {}
  const conditionId = typeof candidate.id === 'string' && CONDITION_ID.test(candidate.id) ? candidate.id
    : typeof info.conditionId === 'string' && CONDITION_ID.test(info.conditionId) ? info.conditionId : null
  const slug = stringValue(info.slug) ?? stringValue(candidate.slug)
  const question = stringValue(info.question) ?? stringValue(candidate.question)
  const active = candidate.active, resolved = candidate.resolved, expiry = candidate.expiry
  if (conditionId === null || slug === null || question === null || typeof active !== 'boolean' || typeof resolved !== 'boolean') return null
  if (expiry !== undefined && expiry !== null && !isTimestamp(expiry)) return null
  if (!Array.isArray(candidate.outcomes) || candidate.outcomes.length === 0) return null
  const outcomes: PolymarketInstrument[] = []
  for (const item of candidate.outcomes) { const outcome = normaliseOutcome(item); if (outcome === null) return null; outcomes.push(outcome) }
  const market: PolymarketMarket = { conditionId, slug, question, outcomes, active, resolved }
  return isTimestamp(expiry) ? { ...market, endTime: expiry } : market
}

/** Maps a CCXT loadMarkets dictionary (or list) to the #65 market metadata list, dropping malformed rows. */
export function normaliseCcxtPolymarketMarkets(raw: unknown): readonly PolymarketMarket[] {
  const rows = Array.isArray(raw) ? raw : typeof raw === 'object' && raw !== null ? Object.values(raw as Record<string, unknown>) : []
  const markets: PolymarketMarket[] = []
  for (const row of rows) { const market = normaliseCcxtPolymarketMarket(row); if (market !== null) markets.push(market) }
  return markets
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

/** Maps one CCXT prediction order book snapshot to the #33 OrderBook contract, dropping malformed books and sorting bids/asks. */
export function normaliseCcxtOrderBook(raw: unknown, instrument: string): OrderBook | null {
  if (typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Record<string, unknown>, timestamp = candidate.timestamp
  if (candidate.outcome !== instrument || !isTimestamp(timestamp)) return null
  const bids = orderBookLevels(candidate.bids), asks = orderBookLevels(candidate.asks)
  if (bids === null || asks === null) return null
  return { timestamp, venue: POLYMARKET_VENUE, symbol: instrument, bids: bids.sort((a, b) => b.price - a.price), asks: asks.sort((a, b) => a.price - b.price) }
}

function fetchParams(options: PolymarketFetchMarketsOptions): Record<string, unknown> {
  const params: Record<string, unknown> = { status: options.status ?? 'all' }
  if (options.limit !== undefined) params.limit = options.limit
  return params
}

export function createPolymarketConnector(options: PolymarketConnectorOptions = {}): PolymarketConnector {
  const createExchange = options.createExchange ?? defaultCreateExchange, reconnectDelayMs = options.reconnectDelayMs ?? defaultReconnectDelayMs
  let markets: readonly PolymarketMarket[] = Object.freeze([]), instruments: readonly string[] = Object.freeze([]), loaded = false
  let pendingLoad: Promise<readonly PolymarketMarket[]> | undefined, requestToken = 0
  const orderBookData = (): readonly OrderBookCapability[] => Object.freeze([Object.freeze({ dataType: 'orderBook', instruments: Object.freeze([...instruments]) })])
  const extendedData = (): readonly PolymarketExtendedDataCapability[] => Object.freeze([
    Object.freeze({ dataType: 'markets', instruments: Object.freeze([...instruments]) }),
    Object.freeze({ dataType: 'orderBook', instruments: Object.freeze([...instruments]) }),
  ])
  const applyMarkets = (loadedMarkets: readonly PolymarketMarket[]): readonly PolymarketMarket[] => {
    markets = Object.freeze([...loadedMarkets])
    const symbols: string[] = []
    for (const market of markets) for (const outcome of market.outcomes) if (!symbols.includes(outcome.symbol)) symbols.push(outcome.symbol)
    instruments = Object.freeze(symbols); loaded = true
    return markets
  }
  const loadMarketsFromExchange = async (loadOptions: PolymarketFetchMarketsOptions): Promise<readonly PolymarketMarket[]> => {
    const client = await createExchange()
    try {
      const load = client.loadMarkets?.bind(client)
      if (!load) throw new Error(`CCXT loadMarkets is unavailable for ${POLYMARKET_IDENTITY.id}; native Polymarket Gamma REST fallback required.`)
      return normaliseCcxtPolymarketMarkets(await load(loadOptions.reload === true, fetchParams(loadOptions)))
    } finally { try { await client.close?.() } catch { /* teardown is best effort */ } }
  }
  async function fetchMarkets(loadOptions: PolymarketFetchMarketsOptions = {}): Promise<readonly PolymarketMarket[]> {
    if (loaded && !loadOptions.reload) return markets
    if (!loadOptions.reload && pendingLoad) return pendingLoad
    const token = ++requestToken
    let pending: Promise<readonly PolymarketMarket[]>
    pending = (async () => {
      try {
        const loadedMarkets = await loadMarketsFromExchange(loadOptions)
        if (requestToken !== token) return loadedMarkets
        pendingLoad = undefined
        return applyMarkets(loadedMarkets)
      } catch (error) { if (requestToken === token) pendingLoad = undefined; throw error }
    })()
    pendingLoad = pending
    return pending
  }
  return {
    identity: POLYMARKET_IDENTITY,
    availableData: POLYMARKET_AVAILABLE_DATA,
    get markets() { return markets },
    get orderBookAvailableData() { return orderBookData() },
    get extendedAvailableData() { return extendedData() },
    fetchMarkets,
    subscribeTrades(instrument: string, _listener: TradesListener): TradesSubscription {
      throw new Error(`Unsupported instrument "${instrument}" for ${POLYMARKET_IDENTITY.id}: trades are not supplied.`)
    },
    subscribeOrderBook(instrument: string, listener: OrderBookListener): OrderBookSubscription {
      // Instruments are dynamic outcome-token handles, so declarations follow the loaded #65 market metadata.
      if (!instruments.includes(instrument)) throw new Error(`Unsupported instrument "${instrument}" for ${POLYMARKET_IDENTITY.id}; load markets metadata before subscribing.`)
      let active = true, activeClient: PolymarketExchange | undefined, wakeRetry: (() => void) | undefined
      const closedClients = new WeakSet<PolymarketExchange>()
      const notifyError = (error: unknown): void => { try { listener.onError?.(error) } catch { /* listener exceptions must not break the loop */ } }
      const closeClient = async (client: PolymarketExchange): Promise<void> => { if (closedClients.has(client)) return; closedClients.add(client); try { await client.close?.() } catch { /* teardown is best effort */ } }
      const waitRetry = (ms: number): Promise<void> => new Promise((resolve) => {
        if (!active || ms <= 0) return resolve()
        const timer = setTimeout(() => { wakeRetry = undefined; resolve() }, ms); wakeRetry = () => { clearTimeout(timer); wakeRetry = undefined; resolve() }
      })
      const run = async (): Promise<void> => {
        let attempt = 0
        while (active) {
          let client: PolymarketExchange | undefined
          try {
            client = await createExchange()
            if (!active) break
            activeClient = client
            const load = client.loadMarkets?.bind(client), watch = client.watchOrderBook?.bind(client)
            if (!load) throw new Error(`CCXT loadMarkets is unavailable for ${POLYMARKET_IDENTITY.id}; native Polymarket Gamma REST fallback required.`)
            if (!watch) throw new Error(`CCXT watchOrderBook is unavailable for ${POLYMARKET_IDENTITY.id}; native Polymarket CLOB WebSocket fallback required.`)
            await load(false, { status: 'all' }) // warm CCXT's outcome cache for all declared handles without an extra lookup
            while (active) {
              const raw = await watch(instrument)
              if (!active) break
              attempt = 0
              const orderBook = normaliseCcxtOrderBook(raw, instrument)
              if (orderBook !== null) { try { listener.onOrderBook(orderBook) } catch (error) { notifyError(error) } }
            }
          } catch (error) { if (active) notifyError(error) } finally { if (client) { if (activeClient === client) activeClient = undefined; await closeClient(client) } }
          if (!active) break
          await waitRetry(reconnectDelayMs(attempt)); attempt += 1
        }
      }
      void run().catch((error) => { if (active) notifyError(error) })
      return { unsubscribe: () => {
        if (!active) return
        active = false; wakeRetry?.(); const client = activeClient; activeClient = undefined; if (client) void closeClient(client)
      } }
    },
  }
}
