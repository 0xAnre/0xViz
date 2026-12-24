import type { Connector, DataCapability, ModuleIdentity, Trade, TradesListener, TradesSubscription } from '../../contracts/index.ts'

/** Stable identity; mirrors the static registry metadata record for the connector. */
export const BINANCE_USDM_IDENTITY: ModuleIdentity = {
  id: 'binance-usdm', displayName: 'Binance USD-M', version: '0.1.0', author: '0xViz',
}

/** Declared capability: USD-M BTCUSDT perpetual public Trades only. */
export const BINANCE_USDM_AVAILABLE_DATA: readonly DataCapability[] = [
  { dataType: 'trades', instruments: ['BTCUSDT'] },
]

const INSTRUMENT = 'BTCUSDT'
const CCXT_SYMBOL = 'BTC/USDT:USDT'
const VENUE = 'binance-usdm'

/** Minimal CCXT Pro binanceusdm surface used by the connector. */
export interface BinanceUsdmExchange {
  watchTrades(symbol: string): Promise<readonly unknown[]>
  unWatchTrades?(symbol: string): Promise<unknown>
  close?(): Promise<unknown>
}

export interface BinanceUsdmConnectorOptions {
  /** Test seams: CCXT client factory and reconnect delay in milliseconds per zero-based attempt. */
  createExchange?: () => Promise<BinanceUsdmExchange>
  reconnectDelayMs?: (attempt: number) => number
}

const defaultReconnectDelayMs = (attempt: number): number => Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5))

/** Lazily loads only the CCXT Pro Binance USD-M module at subscribe time. */
async function defaultCreateExchange(): Promise<BinanceUsdmExchange> {
  const module = await import('ccxt/pro/binanceusdm.js')
  const BinanceUsdm = module.default as unknown as new (config?: Record<string, unknown>) => BinanceUsdmExchange
  return new BinanceUsdm({ enableRateLimit: true })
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

export function createBinanceUsdmTradesConnector(options: BinanceUsdmConnectorOptions = {}): Connector {
  const createExchange = options.createExchange ?? defaultCreateExchange
  const reconnectDelayMs = options.reconnectDelayMs ?? defaultReconnectDelayMs

  return {
    identity: BINANCE_USDM_IDENTITY,
    availableData: BINANCE_USDM_AVAILABLE_DATA,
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
  }
}
