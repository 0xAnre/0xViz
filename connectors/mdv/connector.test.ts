// Deterministic MDV connector checks with a mocked HTTP transport and the shared Order Book engine; no network or CCXT.
import type { OrderBook, OrderBookListener } from '../../contracts/index.ts'
import { createOrderBookEngine } from '../../engine/index.ts'
import {
  MDV_AVAILABLE_DATA, MDV_EXTENDED_AVAILABLE_DATA, MDV_IDENTITY, MDV_ORDER_BOOK_DATA, createMdvConnector,
  type MdvHttpResponse, type MdvTransport,
} from './connector.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
const jsonResponse = (payload: unknown, status = 200): MdvHttpResponse => ({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(payload) })
const page = (rows: readonly unknown[], hasMore = false): MdvHttpResponse => jsonResponse({ rows, has_more: hasMore })
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
class FakeTransport implements MdvTransport {
  readonly urls: string[] = []
  readonly handler: (url: string, call: number) => MdvHttpResponse | Promise<MdvHttpResponse>
  constructor(handler: (url: string, call: number) => MdvHttpResponse | Promise<MdvHttpResponse>) { this.handler = handler }
  get(url: string): Promise<MdvHttpResponse> { const call = this.urls.length; this.urls.push(url); return Promise.resolve(this.handler(url, call)) }
}
const T0 = 1_700_000_000_000
const baseRow = (over: Record<string, unknown> = {}): Record<string, unknown> => (
  { timestamp: T0, last_update_id: 100, symbol: 'BTCUSDT', side: 'bid', level_index: 0, price: 100, quantity: 1, exchange: 'binance_futures', ...over }
)
type Level = readonly [price: number, quantity: number]
const snapshotRows = (timestamp: number, lastUpdateId: number, bids: readonly Level[], asks: readonly Level[]): Record<string, unknown>[] => [
  ...bids.map(([price, quantity], levelIndex) => baseRow({ timestamp, last_update_id: lastUpdateId, side: 'bid', level_index: levelIndex, price, quantity })),
  ...asks.map(([price, quantity], levelIndex) => baseRow({ timestamp, last_update_id: lastUpdateId, side: 'ask', level_index: levelIndex, price, quantity })),
]
function capture() {
  const books: OrderBook[] = [], errors: unknown[] = []
  const listener: OrderBookListener = { onOrderBook(book) { books.push(book) }, onError(error) { errors.push(error) } }
  return { books, errors, listener }
}

{
  let fetched = 0
  const transport: MdvTransport = { get() { fetched += 1; return Promise.reject(new Error('unexpected fetch')) } }
  const connector = createMdvConnector({ transport })
  equal(`${connector.identity.id}/${connector.identity.displayName}/${connector.identity.version}/${connector.identity.author}`, 'mdv/Market Data Vault/0.1.0/0xViz', 'identity matches the MDV connector')
  check(connector.identity === MDV_IDENTITY && connector.availableData === MDV_AVAILABLE_DATA && connector.availableData.length === 0 && connector.orderBookAvailableData === MDV_ORDER_BOOK_DATA && connector.extendedAvailableData === MDV_EXTENDED_AVAILABLE_DATA, 'stable identity and declared capabilities')
  same(connector.orderBookAvailableData, [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }], 'capability declares archived BTCUSDT order-book snapshots')
  let rejected = 0
  try { connector.subscribeTrades('BTCUSDT', { onTrade() {} }) } catch (error) { rejected += messageOf(error).includes('trades are not supplied') ? 1 : 0 }
  try { connector.subscribeOrderBook('ETHUSDT', capture().listener) } catch (error) { rejected += messageOf(error).includes('Unsupported instrument') ? 1 : 0 }
  try { createMdvConnector({ pageSize: 0 }) } catch (error) { rejected += messageOf(error).includes('pageSize') ? 1 : 0 }
  try { createMdvConnector({ pageSize: 10_001 }) } catch (error) { rejected += messageOf(error).includes('pageSize') ? 1 : 0 }
  try { createMdvConnector({ baseUrl: '' }) } catch (error) { rejected += messageOf(error).includes('baseUrl') ? 1 : 0 }
  equal(rejected, 5, 'unsupported requests and invalid options are rejected')
  equal(fetched, 0, 'construction and rejection do not fetch')
}

{
  const T1 = T0 + 900_000
  const rows = [...snapshotRows(T0, 100, [[99, 2], [100, 1]], [[103, 3], [101, 4]]), ...snapshotRows(T1, 200, [[98, 5], [97, 6]], [[102, 7], [104, 8]])]
  let cursor = 0
  const transport = new FakeTransport(() => { const slice = rows.slice(cursor, cursor + 3); cursor += slice.length; return page(slice, cursor < rows.length) })
  const seen = capture()
  const connector = createMdvConnector({ transport, pageSize: 3, baseUrl: 'http://mdv.test/', start: '2026-12-25T07:00:00', end: '2026-12-25T07:30:00' })
  const subscription = connector.subscribeOrderBook('BTCUSDT', seen.listener)
  await tick()
  equal(`${transport.urls.length}/${seen.books.length}/${seen.errors.length}`, '3/2/0', 'rows page across snapshot boundaries and normalise into two snapshots')
  equal(transport.urls.map((url) => `${new URL(url).searchParams.get('limit')}:${new URL(url).searchParams.get('offset')}`).join(','), '3:0,3:3,3:6', 'pages advance offset by received rows')
  const firstUrl = new URL(transport.urls[0])
  equal(`${firstUrl.origin}${firstUrl.pathname}?${['exchange', 'symbol', 'category', 'start', 'end'].map((key) => firstUrl.searchParams.get(key)).join('|')}`, 'http://mdv.test/data?binance_futures|BTCUSDT|orderbook_snapshots|2026-12-25T07:00:00|2026-12-25T07:30:00', 'url requests the approved dataset and UTC window')
  same(seen.books[0], { timestamp: T0, venue: 'binance_futures', symbol: 'BTCUSDT', bids: [{ price: 100, quantity: 1 }, { price: 99, quantity: 2 }], asks: [{ price: 101, quantity: 4 }, { price: 103, quantity: 3 }] }, 'first snapshot groups shared key and sorts bids descending, asks ascending')
  same(seen.books[1], { timestamp: T1, venue: 'binance_futures', symbol: 'BTCUSDT', bids: [{ price: 98, quantity: 5 }, { price: 97, quantity: 6 }], asks: [{ price: 102, quantity: 7 }, { price: 104, quantity: 8 }] }, 'second snapshot preserves sequential timestamp order')
  subscription.unsubscribe(); subscription.unsubscribe()
}

{
  const T1 = T0 + 900_000, T2 = T0 + 1_800_000, T3 = T0 + 2_700_000, T4 = T0 + 3_600_000, T5 = T0 + 4_500_000
  const duplicate = [...snapshotRows(T1, 200, [[99, 1]], [[101, 1]]), baseRow({ timestamp: T1, last_update_id: 200, side: 'bid', level_index: 0, price: 98, quantity: 2 })]
  const malformed = [
    ...snapshotRows(T2, 300, [[99, 1]], [[101, 1]]),
    baseRow({ timestamp: T2, last_update_id: 300, side: 'bid', level_index: 1, price: '99', quantity: 1 }),
    baseRow({ timestamp: T2, last_update_id: 300, side: 'ask', level_index: 1, symbol: 'ETHUSDT', price: 102, quantity: 1 }),
    baseRow({ timestamp: T2, last_update_id: 300, side: 'buy', level_index: 2, exchange: 'other', price: 98, quantity: 1 }),
  ]
  const oneSided = snapshotRows(T3, 400, [[99, 1]], [])
  const levelGap = [...snapshotRows(T4, 500, [[99, 1]], [[101, 1]]), baseRow({ timestamp: T4, last_update_id: 500, side: 'bid', level_index: 2, price: 98, quantity: 1 })]
  const rows = [
    baseRow({ timestamp: 'bad' }), ...snapshotRows(T0, 100, [[99, 1]], [[101, 1]]), ...duplicate, ...malformed, ...oneSided, ...levelGap, ...snapshotRows(T5, 600, [[98, 3]], [[102, 4]]),
  ]
  let cursor = 0
  const transport = new FakeTransport(() => { const slice = rows.slice(cursor, cursor + 2); cursor += slice.length; return page(slice, cursor < rows.length) })
  const seen = capture()
  createMdvConnector({ transport, pageSize: 2 }).subscribeOrderBook('BTCUSDT', seen.listener)
  await tick()
  equal(`${seen.books.length}/${seen.errors.length}`, '2/0', 'malformed and incomplete snapshots are skipped without poisoning valid ones')
  same(seen.books.map((book) => [book.timestamp, book.bids.length, book.asks.length, book.bids[0].price, book.asks[0].price]), [[T0, 1, 1, 99, 101], [T5, 1, 1, 98, 102]], 'only complete valid snapshots are delivered in order')
}

{
  const errorsFor = async (response: MdvHttpResponse | Error): Promise<string[]> => {
    const seen = capture()
    const transport: MdvTransport = { get: () => response instanceof Error ? Promise.reject(response) : Promise.resolve(response) }
    const subscription = createMdvConnector({ transport }).subscribeOrderBook('BTCUSDT', seen.listener)
    await tick()
    subscription.unsubscribe(); subscription.unsubscribe()
    equal(seen.books.length, 0, 'failed request emits no snapshot')
    return seen.errors.map(messageOf)
  }
  same(await errorsFor(jsonResponse({ detail: 'x' }, 500)), ['MDV /data request failed with HTTP 500.'], 'HTTP failure reports the status')
  same(await errorsFor(new Error('transport down')), ['transport down'], 'transport rejection is reported')
  same(await errorsFor({ ok: true, status: 200, json: () => Promise.reject(new Error('bad json')) }), ['MDV /data response was not valid JSON.'], 'invalid JSON is reported')
  same(await errorsFor(jsonResponse({ rows: 'bad', has_more: false })), ['MDV /data response must contain a rows array.'], 'malformed page without rows is reported')
  same(await errorsFor(jsonResponse({ rows: [] })), ['MDV /data response must contain a has_more boolean.'], 'page without has_more is reported')
  same(await errorsFor(jsonResponse({ rows: [], has_more: true })), ['MDV /data returned an empty page with has_more true.'], 'empty page with more rows is reported instead of looping')
}

{
  const books: OrderBook[] = [], errors: unknown[] = [], listenerError = new Error('listener failed')
  const listener: OrderBookListener = {
    onOrderBook(book) { books.push(book); if (books.length === 1) throw listenerError },
    onError(error) { errors.push(error); throw new Error('error handler failed') },
  }
  const rows = [...snapshotRows(T0, 100, [[99, 1]], [[101, 1]]), ...snapshotRows(T0 + 900_000, 200, [[98, 1]], [[102, 1]])]
  createMdvConnector({ transport: new FakeTransport(() => page(rows)) }).subscribeOrderBook('BTCUSDT', listener)
  await tick()
  equal(`${books.length}/${errors.length}/${errors[0] === listenerError}`, '2/1/true', 'throwing listener is isolated and reported while later snapshots continue')
}

{
  const pending = deferred<MdvHttpResponse>()
  const transport = new FakeTransport(() => pending.promise)
  const seen = capture()
  const subscription = createMdvConnector({ transport, pageSize: 2 }).subscribeOrderBook('BTCUSDT', seen.listener)
  equal(transport.urls.length, 1, 'subscription starts the first page request')
  subscription.unsubscribe(); subscription.unsubscribe()
  pending.resolve(page([...snapshotRows(T0, 100, [[99, 1]], [[101, 1]]), ...snapshotRows(T0 + 900_000, 200, [[98, 1]], [[102, 1]])], true))
  await tick()
  equal(`${transport.urls.length}/${seen.books.length}/${seen.errors.length}`, '1/0/0', 'late page after unsubscribe is suppressed and no further page is fetched')
}
{
  const pending = deferred<MdvHttpResponse>()
  const transport = new FakeTransport(() => pending.promise)
  const seen = capture()
  const subscription = createMdvConnector({ transport }).subscribeOrderBook('BTCUSDT', seen.listener)
  subscription.unsubscribe()
  pending.reject(new Error('late failure'))
  await tick()
  equal(`${seen.books.length}/${seen.errors.length}`, '0/0', 'late transport failure after unsubscribe is ignored')
}
{
  const rows = [...snapshotRows(T0, 100, [[99, 1]], [[101, 1]]), ...snapshotRows(T0 + 900_000, 200, [[98, 1]], [[102, 1]])]
  const transport = new FakeTransport(() => page(rows, true))
  const seen = capture()
  let subscription: { unsubscribe(): void } | undefined
  const listener: OrderBookListener = { onOrderBook(book) { seen.books.push(book); subscription?.unsubscribe() }, onError(error) { seen.errors.push(error) } }
  subscription = createMdvConnector({ transport, pageSize: 4 }).subscribeOrderBook('BTCUSDT', listener)
  await tick()
  equal(`${transport.urls.length}/${seen.books.length}/${seen.errors.length}`, '1/1/0', 'unsubscribing during delivery stops further snapshots and pages')
}

const REQUEST = { connectorId: 'mdv', dataType: 'orderBook' as const, instrument: 'BTCUSDT' }
{
  interface PendingRequest { url: string; response: ReturnType<typeof deferred<MdvHttpResponse>> }
  const requests: PendingRequest[] = []
  const transport: MdvTransport = { get(url) { const response = deferred<MdvHttpResponse>(); requests.push({ url, response }); return response.promise } }
  const engine = createOrderBookEngine([createMdvConnector({ transport, pageSize: 4 })])
  const first = capture(), second = capture(), late = capture()
  const firstSub = engine.subscribeOrderBook(REQUEST, first.listener)
  const secondSub = engine.subscribeOrderBook(REQUEST, second.listener)
  equal(`${requests.length}/${new URL(requests[0].url).searchParams.get('offset')}`, '1/0', 'engine shares one MDV upstream for matching requests')
  requests[0].response.resolve(page([...snapshotRows(T0, 100, [[99, 1]], [[101, 1]]), ...snapshotRows(T0 + 900_000, 200, [[98, 1]], [[102, 1]])], true))
  await tick()
  equal(`${first.books.length}/${second.books.length}/${first.books[0] === second.books[0]}`, '1/1/true', 'both shared consumers receive the first snapshot')
  const lateSub = engine.subscribeOrderBook(REQUEST, late.listener)
  equal(`${requests.length}/${late.books.length}/${late.books[0] === first.books[0]}`, '2/1/true', 'late consumer reuses the shared stream and receives the latest snapshot')
  firstSub.unsubscribe()
  requests[1].response.resolve(page([...snapshotRows(T0 + 1_800_000, 300, [[97, 1]], [[103, 1]]), ...snapshotRows(T0 + 2_700_000, 400, [[96, 1]], [[104, 1]])], true))
  await tick()
  equal(`${first.books.length}/${second.books.length}/${late.books.length}`, '1/3/3', 'releasing one consumer keeps delivery to the remaining consumers')
  secondSub.unsubscribe(); lateSub.unsubscribe()
  requests[2].response.resolve(page(snapshotRows(T0 + 3_600_000, 500, [[95, 1]], [[105, 1]]), false))
  await tick()
  equal(`${first.books.length}/${second.books.length}/${late.books.length}/${requests.length}`, '1/3/3/3', 'releasing the last consumer stops upstream and suppresses stale pages')
  const fresh = capture()
  const freshSub = engine.subscribeOrderBook(REQUEST, fresh.listener)
  equal(`${requests.length}/${new URL(requests[3].url).searchParams.get('offset')}`, '4/0', 'a new request after release starts a fresh MDV upstream from offset zero')
  requests[3].response.resolve(page(snapshotRows(T0 + 4_500_000, 600, [[94, 1]], [[106, 1]]), false))
  await tick()
  equal(`${fresh.books.length}/${fresh.books[0].timestamp === T0 + 4_500_000}`, '1/true', 'fresh upstream delivers its snapshot')
  freshSub.unsubscribe()
}
{
  const failure = new Error('mdv unavailable')
  const engine = createOrderBookEngine([createMdvConnector({ transport: { get() { throw failure } } })])
  const a = capture(), b = capture()
  const aSub = engine.subscribeOrderBook(REQUEST, a.listener), bSub = engine.subscribeOrderBook(REQUEST, b.listener)
  await tick()
  equal(`${a.errors[0] === failure}/${b.errors[0] === failure}/${a.books.length + b.books.length}`, 'true/true/0', 'MDV failure reaches every shared consumer without emitting a book')
  aSub.unsubscribe(); bSub.unsubscribe()
}
console.log(`PASS: MDV connector checks (${checks} assertions)`)
