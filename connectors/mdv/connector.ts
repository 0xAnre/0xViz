import type {
  Connector, DataCapability, ModuleIdentity, OrderBook, OrderBookCapability,
  OrderBookLevel, OrderBookListener, OrderBookSubscription, TradesListener, TradesSubscription,
} from '../../contracts/index.ts'

/** Independent native Market Data Vault connector for archived 15-minute Binance USD-M BTCUSDT order-book snapshots; read-only, keyless, CCXT-free. */
export const MDV_IDENTITY: ModuleIdentity = { id: 'mdv', displayName: 'Market Data Vault', version: '0.1.0', author: '0xViz' }
export const MDV_EXCHANGE = 'binance_futures', MDV_SYMBOL = 'BTCUSDT', MDV_CATEGORY = 'orderbook_snapshots'
export const MDV_VENUE = MDV_EXCHANGE
export const MDV_DEFAULT_BASE_URL = 'http://127.0.0.1:8000'
export const MDV_MAX_PAGE_SIZE = 10_000
export const MDV_AVAILABLE_DATA: readonly DataCapability[] = []
export const MDV_ORDER_BOOK_DATA: readonly OrderBookCapability[] = [{ dataType: 'orderBook', instruments: [MDV_SYMBOL] }]
export interface MdvExtendedDataCapability { readonly dataType: 'orderBook'; readonly instruments: readonly string[] }
export const MDV_EXTENDED_AVAILABLE_DATA: readonly MdvExtendedDataCapability[] = MDV_ORDER_BOOK_DATA

/** Injectable native HTTP transport; the default resolves browser/global fetch lazily at request time. */
export interface MdvHttpResponse { readonly ok: boolean; readonly status: number; json(): Promise<unknown> }
export interface MdvTransport { get(url: string): Promise<MdvHttpResponse> }
export interface MdvConnectorOptions {
  /** MDV API origin; defaults to the documented local FastAPI server. */
  baseUrl?: string
  /** Inclusive UTC `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SS` archive window start; selected at construction because #33 subscribeOrderBook passes only the instrument. */
  start?: string
  /** Exclusive UTC archive window end, same formats as start. */
  end?: string
  /** Rows requested per /data page, 1..10000 (default 10000). */
  pageSize?: number
  /** Test seam: native HTTP transport; never called at construction. */
  transport?: MdvTransport
}
export interface MdvConnector extends Connector {
  readonly extendedAvailableData: readonly MdvExtendedDataCapability[]
  readonly orderBookAvailableData: readonly OrderBookCapability[]
  subscribeOrderBook(instrument: string, listener: OrderBookListener): OrderBookSubscription
}
const defaultTransport: MdvTransport = { get(url) {
  const fetchFn = globalThis.fetch
  if (typeof fetchFn !== 'function') return Promise.reject(new Error(`Native fetch is unavailable for ${MDV_IDENTITY.id}.`))
  return fetchFn.call(globalThis, url)
} }
function notifyError(listener: OrderBookListener, error: unknown): void { try { listener.onError?.(error) } catch { /* error reporting stays isolated */ } }

function pageUrl(baseUrl: string, offset: number, pageSize: number, options: MdvConnectorOptions): string {
  const query = new URLSearchParams({ exchange: MDV_EXCHANGE, symbol: MDV_SYMBOL, category: MDV_CATEGORY, limit: String(pageSize), offset: String(offset) })
  if (options.start !== undefined) query.set('start', options.start)
  if (options.end !== undefined) query.set('end', options.end)
  return `${baseUrl}/data?${query.toString()}`
}
interface MdvPage { readonly rows: readonly unknown[]; readonly hasMore: boolean }
function parsePage(payload: unknown): MdvPage {
  if (typeof payload !== 'object' || payload === null) throw new Error('MDV /data response must be a JSON object.')
  const body = payload as Record<string, unknown>
  if (!Array.isArray(body.rows)) throw new Error('MDV /data response must contain a rows array.')
  if (typeof body.has_more !== 'boolean') throw new Error('MDV /data response must contain a has_more boolean.')
  return { rows: body.rows, hasMore: body.has_more }
}
async function fetchPage(transport: MdvTransport, url: string): Promise<MdvPage> {
  const response = await transport.get(url)
  if (!response.ok) throw new Error(`MDV /data request failed with HTTP ${response.status}.`)
  let payload: unknown
  try { payload = await response.json() } catch { throw new Error('MDV /data response was not valid JSON.') }
  return parsePage(payload)
}

function integer(value: unknown): number | null { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null }
function positive(value: unknown): number | null { return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null }
interface MdvRow { readonly timestamp: number; readonly lastUpdateId: number; readonly side: 'bid' | 'ask'; readonly levelIndex: number; readonly price: number; readonly quantity: number }
type ParsedRow = { readonly timestamp: number; readonly lastUpdateId: number; readonly row: MdvRow | null }
function parseRow(raw: unknown): ParsedRow | null {
  if (typeof raw !== 'object' || raw === null) return null
  const row = raw as Record<string, unknown>
  const timestamp = integer(row.timestamp), lastUpdateId = integer(row.last_update_id)
  if (timestamp === null || lastUpdateId === null) return null
  const levelIndex = integer(row.level_index), price = positive(row.price), quantity = positive(row.quantity)
  const side = row.side === 'bid' || row.side === 'ask' ? row.side : null
  if (row.symbol !== MDV_SYMBOL || row.exchange !== MDV_EXCHANGE || levelIndex === null || price === null || quantity === null || side === null) {
    return { timestamp, lastUpdateId, row: null }
  }
  return { timestamp, lastUpdateId, row: { timestamp, lastUpdateId, side, levelIndex, price, quantity } }
}
interface SnapshotGroup { readonly timestamp: number; readonly lastUpdateId: number; readonly bids: Map<number, OrderBookLevel>; readonly asks: Map<number, OrderBookLevel>; malformed: boolean }
/** A snapshot emits only when every row is valid and both sides cover level_index 0..n-1; partial books are skipped. */
function orderedLevels(levels: Map<number, OrderBookLevel>, side: 'bid' | 'ask'): OrderBookLevel[] | null {
  if (levels.size === 0) return null
  for (let index = 0; index < levels.size; index += 1) if (!levels.has(index)) return null
  return [...levels.values()].sort((a, b) => side === 'bid' ? b.price - a.price : a.price - b.price)
}
function normaliseSnapshot(group: SnapshotGroup): OrderBook | null {
  if (group.malformed) return null
  const bids = orderedLevels(group.bids, 'bid'), asks = orderedLevels(group.asks, 'ask')
  return bids === null || asks === null ? null : { timestamp: group.timestamp, venue: MDV_VENUE, symbol: MDV_SYMBOL, bids, asks }
}

export function createMdvConnector(options: MdvConnectorOptions = {}): MdvConnector {
  const baseUrl = (options.baseUrl ?? MDV_DEFAULT_BASE_URL).replace(/\/+$/, '')
  if (baseUrl.length === 0) throw new Error('MDV baseUrl must not be empty.')
  const pageSize = options.pageSize ?? MDV_MAX_PAGE_SIZE
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MDV_MAX_PAGE_SIZE) throw new Error(`MDV pageSize must be an integer from 1 to ${MDV_MAX_PAGE_SIZE}.`)
  const transport = options.transport ?? defaultTransport
  return {
    identity: MDV_IDENTITY, availableData: MDV_AVAILABLE_DATA, orderBookAvailableData: MDV_ORDER_BOOK_DATA, extendedAvailableData: MDV_EXTENDED_AVAILABLE_DATA,
    subscribeTrades(instrument: string, _listener: TradesListener): TradesSubscription {
      throw new Error(`Unsupported instrument "${instrument}" for ${MDV_IDENTITY.id}: trades are not supplied.`)
    },
    subscribeOrderBook(instrument: string, listener: OrderBookListener): OrderBookSubscription {
      if (instrument !== MDV_SYMBOL) throw new Error(`Unsupported instrument "${instrument}" for ${MDV_IDENTITY.id}.`)
      let active = true, current: SnapshotGroup | undefined
      const flush = (): void => {
        const group = current; current = undefined
        if (group === undefined || !active) return
        const orderBook = normaliseSnapshot(group)
        if (orderBook !== null) { try { listener.onOrderBook(orderBook) } catch (error) { notifyError(listener, error) } }
      }
      const append = (raw: unknown): void => {
        if (!active) return
        const parsed = parseRow(raw)
        if (parsed === null) return
        if (current === undefined || current.timestamp !== parsed.timestamp || current.lastUpdateId !== parsed.lastUpdateId) {
          flush()
          if (!active) return
          current = { timestamp: parsed.timestamp, lastUpdateId: parsed.lastUpdateId, bids: new Map(), asks: new Map(), malformed: false }
        }
        const row = parsed.row
        if (row === null) { current.malformed = true; return }
        const levels = row.side === 'bid' ? current.bids : current.asks
        if (levels.has(row.levelIndex)) { current.malformed = true; return }
        levels.set(row.levelIndex, { price: row.price, quantity: row.quantity })
      }
      // One archive pass: rows ordered by MDV ORDER BY ALL keep snapshot groups contiguous across pages; completion or the first error deactivates the run.
      const run = async (): Promise<void> => {
        let offset = 0
        try {
          while (active) {
            const page = await fetchPage(transport, pageUrl(baseUrl, offset, pageSize, options))
            if (!active) return
            if (page.rows.length === 0 && page.hasMore) throw new Error('MDV /data returned an empty page with has_more true.')
            for (const raw of page.rows) append(raw)
            offset += page.rows.length
            if (!page.hasMore) break
          }
          if (active) flush()
        } catch (error) {
          if (active) notifyError(listener, error)
        } finally {
          active = false
        }
      }
      void run()
      return { unsubscribe(): void { active = false } }
    },
  }
}
