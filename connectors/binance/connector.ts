import type {
  Candle,
  CandlesListener,
  CandlesSubscription,
  Connector,
  DataCapability,
  DataType,
  FundingRate,
  Liquidation,
  LiquidationCapability,
  LiquidationsListener,
  LiquidationsSubscription,
  LiquidationSide,
  ModuleIdentity,
  OpenInterest,
  OrderBook,
  OrderBookCapability,
  OrderBookLevel,
  OrderBookListener,
  OrderBookSubscription,
  Timeframe,
  Trade,
  TradesListener,
  TradesSubscription,
} from '../../contracts/index.ts'
import { TIMEFRAMES } from '../../contracts/index.ts'
import { createCcxtLazyLoader } from '../shared/ccxtLoader.ts'
import type { BinanceUsdmDerivativeDataType } from './derivatives.ts'
import { createSharedDerivativeStream, startPollingUpstream } from './derivatives.ts'

/** Stable identity; mirrors the static registry metadata record for the connector. */
export const BINANCE_USDM_IDENTITY: ModuleIdentity = {
  id: 'binance-usdm', displayName: 'Binance USD-M', version: '0.1.0', author: '0xViz',
}

/** Declared capabilities: USD-M BTCUSDT perpetual public Trades and Candles. */
export const BINANCE_USDM_AVAILABLE_DATA: readonly DataCapability[] = [
  { dataType: 'trades', instruments: ['BTCUSDT'] },
  { dataType: 'candles', instruments: ['BTCUSDT'] },
]

/** Declared extended Order Book capability: USD-M BTCUSDT perpetual. */
export const BINANCE_USDM_ORDER_BOOK_DATA: readonly OrderBookCapability[] = [
  { dataType: 'orderBook', instruments: ['BTCUSDT'] },
]

/** Declared extended Liquidations capability: USD-M BTCUSDT perpetual. */
export const BINANCE_USDM_LIQUIDATIONS_DATA: readonly LiquidationCapability[] = [
  { dataType: 'liquidations', instruments: ['BTCUSDT'] },
]

/** Extended capabilities: base Connector data plus declared Order Book, Liquidations, Open Interest and Funding Rate for BTCUSDT. */
export type BinanceUsdmExtendedDataType = DataType | BinanceUsdmDerivativeDataType | 'orderBook' | 'liquidations'
export interface BinanceUsdmExtendedDataCapability {
  readonly dataType: BinanceUsdmExtendedDataType
  readonly instruments: readonly string[]
}
export const BINANCE_USDM_EXTENDED_AVAILABLE_DATA: readonly BinanceUsdmExtendedDataCapability[] = [
  ...BINANCE_USDM_AVAILABLE_DATA,
  ...BINANCE_USDM_ORDER_BOOK_DATA,
  { dataType: 'openInterest', instruments: ['BTCUSDT'] },
  { dataType: 'fundingRate', instruments: ['BTCUSDT'] },
  ...BINANCE_USDM_LIQUIDATIONS_DATA,
]

const INSTRUMENT = 'BTCUSDT'
const CCXT_SYMBOL = 'BTC/USDT:USDT'
const VENUE = 'binance-usdm'

/** Minimal CCXT Pro binanceusdm surface used by the connector. */
export interface BinanceUsdmExchange {
  watchTrades(symbol: string): Promise<readonly unknown[]>
  unWatchTrades?(symbol: string): Promise<unknown>
  fetchOHLCV(symbol: string, timeframe: string, since?: number, limit?: number): Promise<readonly unknown[]>
  watchOHLCV(symbol: string, timeframe: string): Promise<readonly unknown[]>
  unWatchOHLCV?(symbol: string, timeframe?: string): Promise<unknown>
  watchOrderBook?(symbol: string): Promise<unknown>
  unWatchOrderBook?(symbol: string): Promise<unknown>
  watchLiquidations?(symbol: string): Promise<readonly unknown[]>
  unWatchLiquidations?(symbol: string): Promise<unknown>
  // CCXT unified REST snapshots for the derivative capabilities.
  fetchOpenInterest?(symbol: string): Promise<unknown>
  fetchFundingRate?(symbol: string): Promise<unknown>
  close?(): Promise<unknown>
}

export interface BinanceUsdmConnectorOptions {
  /** Test seams: CCXT client factory and reconnect delay in milliseconds per zero-based attempt. */
  createExchange?: () => Promise<BinanceUsdmExchange>
  reconnectDelayMs?: (attempt: number) => number
  /** Test seam: poll interval in milliseconds for Open Interest and Funding Rate snapshots (default 30 s). */
  pollIntervalMs?: () => number
}

/** Open Interest and Funding Rate callbacks plus idempotent unsubscribe handles. */
export interface OpenInterestListener { onOpenInterest(openInterest: OpenInterest): void; onError?(error: unknown): void }
export interface OpenInterestSubscription { unsubscribe(): void }
export interface FundingRateListener { onFundingRate(fundingRate: FundingRate): void; onError?(error: unknown): void }
export interface FundingRateSubscription { unsubscribe(): void }

/** Extended Connector contract with declared Order Book, Liquidations, #65 Open Interest and Funding Rate capabilities. */
export interface BinanceUsdmConnector extends Connector {
  readonly extendedAvailableData: readonly BinanceUsdmExtendedDataCapability[]
  readonly orderBookAvailableData: readonly OrderBookCapability[]
  readonly liquidationAvailableData: readonly LiquidationCapability[]
  subscribeOpenInterest(instrument: string, listener: OpenInterestListener): OpenInterestSubscription
  subscribeFundingRate(instrument: string, listener: FundingRateListener): FundingRateSubscription
  subscribeLiquidations(instrument: string, listener: LiquidationsListener): LiquidationsSubscription
}

const defaultReconnectDelayMs = (attempt: number): number => Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5))
// CCXT binanceusdm supports fetchOpenInterest/fetchFundingRate snapshots but has no watchOpenInterest/watchFundingRate; bounded polling stays CCXT First.
const defaultPollIntervalMs = (): number => 30_000

/** Lazy loader for the CCXT Pro Binance USD-M module; the dynamic import runs only at first use (#66 shared loader). */
const binanceUsdmLoader = createCcxtLazyLoader<BinanceUsdmExchange>(() => import('ccxt/pro/binanceusdm.js'), { enableRateLimit: true })

/** Lazily creates a CCXT Pro Binance USD-M client at stream or fetch use time. */
async function defaultCreateExchange(): Promise<BinanceUsdmExchange> {
  const exchange = await binanceUsdmLoader.create()
  const unwatchOhlcv = exchange.unWatchOHLCV?.bind(exchange), unwatchOrderBook = exchange.unWatchOrderBook?.bind(exchange), unwatchTrades = exchange.unWatchTrades?.bind(exchange), closeExchange = exchange.close?.bind(exchange)
  let pendingUnwatch: Promise<unknown> | undefined
  // CCXT's async unWatch sends after close() otherwise; settle unsubscribe first (bounded fallback).
  if (unwatchTrades) exchange.unWatchTrades = (symbol) => (pendingUnwatch = Promise.resolve(unwatchTrades(symbol)).catch(() => {}))
  if (unwatchOhlcv) exchange.unWatchOHLCV = (symbol, timeframe) => (pendingUnwatch = Promise.resolve(unwatchOhlcv(symbol, timeframe)).catch(() => {}))
  if (unwatchOrderBook) exchange.unWatchOrderBook = (symbol) => (pendingUnwatch = Promise.resolve(unwatchOrderBook(symbol)).catch(() => {}))
  if (closeExchange) exchange.close = async () => {
    if (pendingUnwatch) await Promise.race([pendingUnwatch, new Promise((resolve) => setTimeout(resolve, 1000))])
    return closeExchange()
  }
  return exchange
}

function positiveNumber(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && value.trim() === '') return null
  const numberValue = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : null
}

function tradeId(value: unknown): string | null {
  if (typeof value === 'string') return value.length > 0 ? value : null
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value)
  return null
}

/** Maps one CCXT unified Trade to the Trades contract, dropping malformed values. */
export function normaliseCcxtTrade(raw: unknown, instrument: string): Trade | null {
  if (instrument !== INSTRUMENT || typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Record<string, unknown>
  if (candidate.symbol !== CCXT_SYMBOL) return null
  const timestamp = candidate.timestamp
  if (typeof timestamp !== 'number' || !Number.isSafeInteger(timestamp) || timestamp < 0) return null
  const price = positiveNumber(candidate.price)
  const quantity = positiveNumber(candidate.amount)
  const id = tradeId(candidate.id)
  const side = candidate.side
  if (price === null || quantity === null || id === null || (side !== 'buy' && side !== 'sell')) {
    return null
  }
  return { timestamp, venue: VENUE, symbol: instrument, price, quantity, side, tradeId: id }
}

const TIMEFRAME_MS: Readonly<Record<Timeframe, number>> = {
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
  '1w': 604_800_000,
}

function isTimeframe(value: string): value is Timeframe {
  return (TIMEFRAMES as readonly string[]).includes(value)
}

function nonNegativeNumber(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && value.trim() === '') return null
  const numberValue = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numberValue) && numberValue >= 0 ? numberValue : null
}

/**
 * Maps one CCXT unified OHLCV row [openTime, open, high, low, close, volume] to the Candles contract,
 * dropping malformed values. CCXT omits close time, so it is derived with Binance's kline convention:
 * openTime + interval - 1 ms.
 */
export function normaliseCcxtCandle(raw: unknown, instrument: string, timeframe: Timeframe): Candle | null {
  if (instrument !== INSTRUMENT || !isTimeframe(timeframe)) return null
  if (!Array.isArray(raw) || raw.length < 6) return null
  const openTime = raw[0]
  if (typeof openTime !== 'number' || !Number.isSafeInteger(openTime) || openTime < 0) return null
  const open = positiveNumber(raw[1])
  const high = positiveNumber(raw[2])
  const low = positiveNumber(raw[3])
  const close = positiveNumber(raw[4])
  const volume = nonNegativeNumber(raw[5])
  if (open === null || high === null || low === null || close === null || volume === null) return null
  if (high < low || open < low || open > high || close < low || close > high) return null
  const closeTime = openTime + TIMEFRAME_MS[timeframe] - 1
  if (!Number.isSafeInteger(closeTime)) return null
  return { openTime, closeTime, venue: VENUE, symbol: INSTRUMENT, timeframe, open, high, low, close, volume }
}

function finiteNumber(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && value.trim() === '') return null
  const numberValue = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numberValue) ? numberValue : null
}
function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

/** Maps one CCXT unified Open Interest snapshot to the #65 contract, dropping malformed values. */
export function normaliseCcxtOpenInterest(raw: unknown, instrument: string): OpenInterest | null {
  if (instrument !== INSTRUMENT || typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Record<string, unknown>, timestamp = candidate.timestamp
  const openInterestAmount = nonNegativeNumber(candidate.openInterestAmount)
  if (candidate.symbol !== CCXT_SYMBOL || !isTimestamp(timestamp) || openInterestAmount === null) return null
  const observation: OpenInterest = { timestamp, venue: VENUE, symbol: instrument, openInterestAmount }
  const value = candidate.openInterestValue
  if (value === undefined || value === null) return observation
  const openInterestValue = nonNegativeNumber(value)
  if (openInterestValue === null) return null
  observation.openInterestValue = openInterestValue
  return observation
}

/** Maps one CCXT unified Funding Rate snapshot to the #65 contract; CCXT exposes Binance nextFundingTime as fundingTimestamp. */
export function normaliseCcxtFundingRate(raw: unknown, instrument: string): FundingRate | null {
  if (instrument !== INSTRUMENT || typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Record<string, unknown>, timestamp = candidate.timestamp
  const fundingRate = finiteNumber(candidate.fundingRate)
  if (candidate.symbol !== CCXT_SYMBOL || !isTimestamp(timestamp) || fundingRate === null) return null
  const observation: FundingRate = { timestamp, venue: VENUE, symbol: instrument, fundingRate }
  const nextFundingTime = candidate.nextFundingTimestamp ?? candidate.fundingTimestamp
  if (nextFundingTime === undefined || nextFundingTime === null) return observation
  if (!isTimestamp(nextFundingTime)) return null
  observation.nextFundingTime = nextFundingTime
  return observation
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
/** Maps one CCXT unified full order book snapshot to the Order Book contract, dropping malformed books. */
export function normaliseCcxtOrderBook(raw: unknown, instrument: string): OrderBook | null {
  if (instrument !== INSTRUMENT || typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Record<string, unknown>, timestamp = candidate.timestamp
  if (candidate.symbol !== CCXT_SYMBOL || !isTimestamp(timestamp)) return null
  const bids = orderBookLevels(candidate.bids), asks = orderBookLevels(candidate.asks)
  return bids === null || asks === null ? null : { timestamp, venue: VENUE, symbol: instrument, bids, asks }
}
/**
 * Maps one CCXT unified Liquidation to the Liquidations contract, dropping malformed values.
 * CCXT `side` is the forced order side: SELL closes a long position, BUY closes a short.
 * CCXT `baseValue` is the liquidated base quantity; `quoteValue` is the quote notional.
 */
export function normaliseCcxtLiquidation(raw: unknown, instrument: string): Liquidation | null {
  if (instrument !== INSTRUMENT || typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Record<string, unknown>, timestamp = candidate.timestamp
  const price = positiveNumber(candidate.price), quantity = positiveNumber(candidate.baseValue)
  const rawSide = candidate.side
  const side: LiquidationSide | null = rawSide === 'sell' ? 'long' : rawSide === 'buy' ? 'short' : null
  if (candidate.symbol !== CCXT_SYMBOL || !isTimestamp(timestamp) || price === null || quantity === null || side === null) return null
  const quoteValue = candidate.quoteValue
  const notional = quoteValue === undefined || quoteValue === null ? price * quantity : positiveNumber(quoteValue)
  if (notional === null || !Number.isFinite(notional) || notional <= 0) return null
  return { timestamp, venue: VENUE, symbol: instrument, side, price, quantity, notional }
}

export function createBinanceUsdmConnector(options: BinanceUsdmConnectorOptions = {}): BinanceUsdmConnector {
  const createExchange = options.createExchange ?? defaultCreateExchange
  const reconnectDelayMs = options.reconnectDelayMs ?? defaultReconnectDelayMs
  const pollIntervalMs = options.pollIntervalMs ?? defaultPollIntervalMs
  const subscribeOpenInterestStreams = createSharedDerivativeStream<OpenInterestListener>(BINANCE_USDM_IDENTITY.id, 'openInterest')
  const subscribeFundingRateStreams = createSharedDerivativeStream<FundingRateListener>(BINANCE_USDM_IDENTITY.id, 'fundingRate')
  // CCXT First: binanceusdm declares fetchOpenInterest and fetchFundingRate support, so no native fallback is required.
  const fetchSnapshot = (client: BinanceUsdmExchange, method: 'fetchOpenInterest' | 'fetchFundingRate'): Promise<unknown> => {
    const fetcher = client[method]
    if (typeof fetcher !== 'function') throw new Error(`CCXT ${method} is unavailable for ${BINANCE_USDM_IDENTITY.id}.`)
    return fetcher.call(client, CCXT_SYMBOL)
  }

  return {
    identity: BINANCE_USDM_IDENTITY,
    availableData: BINANCE_USDM_AVAILABLE_DATA,
    orderBookAvailableData: BINANCE_USDM_ORDER_BOOK_DATA,
    liquidationAvailableData: BINANCE_USDM_LIQUIDATIONS_DATA,
    extendedAvailableData: BINANCE_USDM_EXTENDED_AVAILABLE_DATA,
    subscribeTrades(instrument: string, listener: TradesListener): TradesSubscription {
      if (instrument !== INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${BINANCE_USDM_IDENTITY.id}.`)
      let active = true
      let activeClient: BinanceUsdmExchange | undefined
      let wakeRetry: (() => void) | undefined
      const closedClients = new WeakSet<BinanceUsdmExchange>()

      const notifyError = (error: unknown): void => {
        try { listener.onError?.(error) } catch { /* listener exceptions must not break the loop */ }
      }

      const closeClient = async (client: BinanceUsdmExchange): Promise<void> => {
        if (closedClients.has(client)) return
        closedClients.add(client)
        try { await client.close?.() } catch { /* teardown is best effort and must not surface */ }
      }

      const stopClient = (client: BinanceUsdmExchange): void => {
        try {
          const unsubscribe = client.unWatchTrades?.(CCXT_SYMBOL)
          if (unsubscribe) void Promise.resolve(unsubscribe).catch(() => {})
        } catch { /* transport may already be closed; close() is the hard stop */ }
        void closeClient(client)
      }

      const waitRetry = (ms: number): Promise<void> =>
        new Promise((resolve) => {
          if (!active || ms <= 0) return resolve()
          const timer = setTimeout(() => { wakeRetry = undefined; resolve() }, ms)
          wakeRetry = () => { clearTimeout(timer); wakeRetry = undefined; resolve() }
        })

      const deliver = (raw: unknown): void => {
        const trade = normaliseCcxtTrade(raw, instrument)
        if (trade === null) return
        try { listener.onTrade(trade) } catch (error) { notifyError(error) }
      }

      const run = async (): Promise<void> => {
        let attempt = 0
        while (active) {
          let client: BinanceUsdmExchange | undefined
          try {
            client = await createExchange()
            if (!active) break
            activeClient = client
            while (active) {
              const batch = await client.watchTrades(CCXT_SYMBOL)
              if (!active) break
              attempt = 0
              if (!Array.isArray(batch)) continue
              for (const raw of batch) deliver(raw)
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
          await waitRetry(reconnectDelayMs(attempt))
          attempt += 1
        }
      }

      void run().catch((error) => { if (active) notifyError(error) })

      return {
        unsubscribe(): void {
          if (!active) return
          active = false
          wakeRetry?.()
          const client = activeClient
          activeClient = undefined
          if (client) stopClient(client)
        },
      }
    },
    async fetchCandleHistory(instrument: string, timeframe: Timeframe, older?: { before: number; limit: number }): Promise<readonly Candle[]> {
      if (instrument !== INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${BINANCE_USDM_IDENTITY.id}.`)
      if (!isTimeframe(timeframe)) throw new Error(`Unsupported timeframe "${timeframe}" for ${BINANCE_USDM_IDENTITY.id}.`)
      if (older !== undefined && (!Number.isSafeInteger(older.before) || older.before < 0 || !Number.isSafeInteger(older.limit) || older.limit <= 0)) {
        throw new Error(`Invalid older candle page for ${BINANCE_USDM_IDENTITY.id}.`)
      }
      const client = await createExchange()
      try {
        // Older pages request CCXT's fetchOHLCV window [before - limit * interval, before) and filter
        // strictly older than the boundary; callers without a page request keep the latest window.
        const rows = older === undefined
          ? await client.fetchOHLCV(CCXT_SYMBOL, timeframe)
          : await client.fetchOHLCV(CCXT_SYMBOL, timeframe, Math.max(0, older.before - older.limit * TIMEFRAME_MS[timeframe]), older.limit)
        if (!Array.isArray(rows)) throw new Error('CCXT fetchOHLCV returned a non-array response.')
        const byOpenTime = new Map<number, Candle>()
        for (const raw of rows) {
          const candle = normaliseCcxtCandle(raw, INSTRUMENT, timeframe)
          if (candle === null || (older !== undefined && candle.openTime >= older.before)) continue
          byOpenTime.set(candle.openTime, candle)
        }
        return [...byOpenTime.values()].sort((a, b) => a.openTime - b.openTime)
      } finally {
        try { await client.close?.() } catch { /* teardown is best effort and must not surface */ }
      }
    },
    subscribeCandles(instrument: string, timeframe: Timeframe, listener: CandlesListener): CandlesSubscription {
      if (instrument !== INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${BINANCE_USDM_IDENTITY.id}.`)
      if (!isTimeframe(timeframe)) throw new Error(`Unsupported timeframe "${timeframe}" for ${BINANCE_USDM_IDENTITY.id}.`)
      let active = true
      let activeClient: BinanceUsdmExchange | undefined
      let wakeRetry: (() => void) | undefined
      const closedClients = new WeakSet<BinanceUsdmExchange>()

      const notifyError = (error: unknown): void => {
        try { listener.onError?.(error) } catch { /* listener exceptions must not break the loop */ }
      }

      const closeClient = async (client: BinanceUsdmExchange): Promise<void> => {
        if (closedClients.has(client)) return
        closedClients.add(client)
        try { await client.close?.() } catch { /* teardown is best effort and must not surface */ }
      }

      const stopClient = (client: BinanceUsdmExchange): void => {
        try {
          const unsubscribe = client.unWatchOHLCV?.(CCXT_SYMBOL, timeframe)
          if (unsubscribe) void Promise.resolve(unsubscribe).catch(() => {})
        } catch { /* transport may already be closed; close() is the hard stop */ }
        void closeClient(client)
      }

      const waitRetry = (ms: number): Promise<void> =>
        new Promise((resolve) => {
          if (!active || ms <= 0) return resolve()
          const timer = setTimeout(() => { wakeRetry = undefined; resolve() }, ms)
          wakeRetry = () => { clearTimeout(timer); wakeRetry = undefined; resolve() }
        })

      const deliver = (raw: unknown): void => {
        const candle = normaliseCcxtCandle(raw, instrument, timeframe)
        if (candle === null) return
        try { listener.onCandle(candle) } catch (error) { notifyError(error) }
      }

      const run = async (): Promise<void> => {
        let attempt = 0
        while (active) {
          let client: BinanceUsdmExchange | undefined
          try {
            client = await createExchange()
            if (!active) break
            activeClient = client
            while (active) {
              const batch = await client.watchOHLCV(CCXT_SYMBOL, timeframe)
              if (!active) break
              attempt = 0
              if (!Array.isArray(batch)) continue
              for (const raw of batch) deliver(raw)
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
          await waitRetry(reconnectDelayMs(attempt))
          attempt += 1
        }
      }

      void run().catch((error) => { if (active) notifyError(error) })

      return {
        unsubscribe(): void {
          if (!active) return
          active = false
          wakeRetry?.()
          const client = activeClient
          activeClient = undefined
          if (client) stopClient(client)
        },
      }
    },
    subscribeOrderBook(instrument: string, listener: OrderBookListener): OrderBookSubscription {
      // CCXT First: binanceusdm declares watchOrderBook/unWatchOrderBook (REST snapshot + diff-depth
      // live book), so no native fallback is required.
      if (instrument !== INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${BINANCE_USDM_IDENTITY.id}.`)
      let active = true, activeClient: BinanceUsdmExchange | undefined, wakeRetry: (() => void) | undefined
      const closedClients = new WeakSet<BinanceUsdmExchange>()
      const notifyError = (error: unknown): void => { try { listener.onError?.(error) } catch { /* listener exceptions must not break the loop */ } }
      const closeClient = async (client: BinanceUsdmExchange): Promise<void> => { if (closedClients.has(client)) return; closedClients.add(client); try { await client.close?.() } catch { /* teardown is best effort */ } }
      const stopClient = (client: BinanceUsdmExchange): void => {
        try { const pending = client.unWatchOrderBook?.(CCXT_SYMBOL); if (pending) void Promise.resolve(pending).catch(() => {}) } catch { /* close() is the hard stop */ }
        void closeClient(client)
      }
      const waitRetry = (ms: number): Promise<void> => new Promise((resolve) => {
        if (!active || ms <= 0) return resolve()
        const timer = setTimeout(() => { wakeRetry = undefined; resolve() }, ms); wakeRetry = () => { clearTimeout(timer); wakeRetry = undefined; resolve() }
      })
      const run = async (): Promise<void> => {
        let attempt = 0
        while (active) {
          let client: BinanceUsdmExchange | undefined
          try {
            client = await createExchange()
            if (!active) break
            activeClient = client
            const watch = client.watchOrderBook?.bind(client)
            if (!watch) throw new Error(`CCXT watchOrderBook is unavailable for ${BINANCE_USDM_IDENTITY.id}.`)
            while (active) {
              const raw = await watch(CCXT_SYMBOL)
              if (!active) break
              attempt = 0
              const orderBook = normaliseCcxtOrderBook(raw, instrument)
              if (orderBook !== null) { try { listener.onOrderBook(orderBook) } catch (error) { notifyError(error) } }
            }
          } catch (error) { if (active) notifyError(error) } finally { if (client) { if (activeClient === client) activeClient = undefined; await closeClient(client) } }
          if (!active) break
          await waitRetry(reconnectDelayMs(attempt))
          attempt += 1
        }
      }
      void run().catch((error) => { if (active) notifyError(error) })
      return { unsubscribe: () => {
        if (!active) return
        active = false; wakeRetry?.(); const client = activeClient; activeClient = undefined; if (client) stopClient(client)
      } }
    },
    subscribeLiquidations(instrument: string, listener: LiquidationsListener): LiquidationsSubscription {
      // CCXT First: binanceusdm declares has.watchLiquidations/watchLiquidationsForSymbols for the USD-M
      // forceOrder stream, so the lazy CCXT Pro exchange below is used and no native fallback is required.
      // A runtime without watchLiquidations reports the documented native forceOrder fallback need.
      if (instrument !== INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${BINANCE_USDM_IDENTITY.id}.`)
      let active = true, activeClient: BinanceUsdmExchange | undefined, wakeRetry: (() => void) | undefined
      const closedClients = new WeakSet<BinanceUsdmExchange>()
      const notifyError = (error: unknown): void => { try { listener.onError?.(error) } catch { /* listener exceptions must not break the loop */ } }
      const closeClient = async (client: BinanceUsdmExchange): Promise<void> => { if (closedClients.has(client)) return; closedClients.add(client); try { await client.close?.() } catch { /* teardown is best effort */ } }
      const stopClient = (client: BinanceUsdmExchange): void => {
        try { const pending = client.unWatchLiquidations?.(CCXT_SYMBOL); if (pending) void Promise.resolve(pending).catch(() => {}) } catch { /* close() is the hard stop */ }
        void closeClient(client)
      }
      const waitRetry = (ms: number): Promise<void> => new Promise((resolve) => {
        if (!active || ms <= 0) return resolve()
        const timer = setTimeout(() => { wakeRetry = undefined; resolve() }, ms); wakeRetry = () => { clearTimeout(timer); wakeRetry = undefined; resolve() }
      })
      const run = async (): Promise<void> => {
        let attempt = 0
        while (active) {
          let client: BinanceUsdmExchange | undefined
          try {
            client = await createExchange()
            if (!active) break
            activeClient = client
            const watch = client.watchLiquidations?.bind(client)
            if (!watch) throw new Error(`CCXT watchLiquidations is unavailable for ${BINANCE_USDM_IDENTITY.id}; native forceOrder fallback required.`)
            while (active) {
              const batch = await watch(CCXT_SYMBOL)
              if (!active) break
              attempt = 0
              if (!Array.isArray(batch)) continue
              for (const raw of batch) {
                const liquidation = normaliseCcxtLiquidation(raw, instrument)
                if (liquidation === null) continue
                try { listener.onLiquidation(liquidation) } catch (error) { notifyError(error) }
              }
            }
          } catch (error) { if (active) notifyError(error) } finally { if (client) { if (activeClient === client) activeClient = undefined; await closeClient(client) } }
          if (!active) break
          await waitRetry(reconnectDelayMs(attempt))
          attempt += 1
        }
      }
      void run().catch((error) => { if (active) notifyError(error) })
      return { unsubscribe: () => {
        if (!active) return
        active = false; wakeRetry?.(); const client = activeClient; activeClient = undefined; if (client) stopClient(client)
      } }
    },
    subscribeOpenInterest(instrument: string, listener: OpenInterestListener): OpenInterestSubscription {
      if (instrument !== INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${BINANCE_USDM_IDENTITY.id}.`)
      return subscribeOpenInterestStreams<OpenInterest>(instrument, listener, (deliver, notifyError) => startPollingUpstream<BinanceUsdmExchange, OpenInterest>({
        createExchange, fetch: (client) => fetchSnapshot(client, 'fetchOpenInterest'), normalise: (raw) => normaliseCcxtOpenInterest(raw, instrument),
        deliver, notifyError, reconnectDelayMs, pollIntervalMs,
      }), (current, observation) => current.onOpenInterest(observation))
    },
    subscribeFundingRate(instrument: string, listener: FundingRateListener): FundingRateSubscription {
      if (instrument !== INSTRUMENT) throw new Error(`Unsupported instrument "${instrument}" for ${BINANCE_USDM_IDENTITY.id}.`)
      return subscribeFundingRateStreams<FundingRate>(instrument, listener, (deliver, notifyError) => startPollingUpstream<BinanceUsdmExchange, FundingRate>({
        createExchange, fetch: (client) => fetchSnapshot(client, 'fetchFundingRate'), normalise: (raw) => normaliseCcxtFundingRate(raw, instrument),
        deliver, notifyError, reconnectDelayMs, pollIntervalMs,
      }), (current, observation) => current.onFundingRate(observation))
    },
  }
}

/** Backwards-compatible alias from the Trades-only connector; now exposes the full extended connector. */
export const createBinanceUsdmTradesConnector = createBinanceUsdmConnector
