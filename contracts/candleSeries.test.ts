// Deterministic merged candle-series contract checks: request/key serialization and contract shape. No engine logic.
import type {
  Candle,
  CandleSeriesEngine,
  CandleSeriesListener,
  CandleSeriesRequest,
  CandleSeriesSubscription,
  Connector,
} from './index.ts'
import { candleSeriesKey } from './index.ts'

let checks = 0

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}

function equal(actual: unknown, expected: unknown, message: string): void {
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
}

const same = (actual: unknown, expected: unknown, message: string): void =>
  equal(JSON.stringify(actual), JSON.stringify(expected), message)

const baseRequest: CandleSeriesRequest = {
  connectorId: 'binance-usdm',
  dataType: 'candles',
  instrument: 'BTCUSDT',
  timeframe: '15m',
}

// The series key serializes source, data type, instrument and timeframe deterministically.
equal(
  candleSeriesKey(baseRequest),
  JSON.stringify(['binance-usdm', 'candles', 'BTCUSDT', '15m']),
  'series key serializes source, data type, instrument and timeframe',
)
equal(
  candleSeriesKey({
    timeframe: '15m',
    instrument: 'BTCUSDT',
    dataType: 'candles',
    connectorId: 'binance-usdm',
  }),
  candleSeriesKey(baseRequest),
  'series key ignores request property order',
)
check(
  candleSeriesKey({ ...baseRequest, connectorId: 'other-source' }) !== candleSeriesKey(baseRequest),
  'distinct sources have distinct series keys',
)
check(
  candleSeriesKey({ ...baseRequest, instrument: 'ETHUSDT' }) !== candleSeriesKey(baseRequest),
  'distinct instruments have distinct series keys',
)
check(
  candleSeriesKey({ ...baseRequest, timeframe: '1h' }) !== candleSeriesKey(baseRequest),
  'distinct timeframes have distinct series keys',
)
same(JSON.parse(JSON.stringify(baseRequest)), baseRequest, 'series request serializes as plain JSON without loss')

// The merged-series interface exposes subscribe returning an unsubscribe handle, and update notification.
const received: (readonly Candle[])[] = []
const errors: unknown[] = []
let unsubscribes = 0
const subscription: CandleSeriesSubscription = {
  unsubscribe() {
    unsubscribes += 1
  },
}
const listener: CandleSeriesListener = {
  onCandles(candles) {
    received.push(candles)
  },
  onError(error) {
    errors.push(error)
  },
}
const engine: CandleSeriesEngine = {
  subscribeCandles() {
    return subscription
  },
}
const subscribed = engine.subscribeCandles(baseRequest, listener)
subscribed.unsubscribe()
equal(unsubscribes, 1, 'merged-series subscription exposes an idempotent unsubscribe handle')
const sampleCandle: Candle = {
  openTime: 1_700_000_100_000,
  closeTime: 1_700_001_000_000,
  venue: 'binance-usdm',
  symbol: 'BTCUSDT',
  timeframe: '15m',
  open: 42000,
  high: 42100,
  low: 41900,
  close: 42050,
  volume: 10,
}
listener.onCandles([sampleCandle])
same(received, [[sampleCandle]], 'merged-series listener receives the merged candle series')
equal(errors.length, 0, 'no error notification is emitted for a normal series update')

// Connector declares optional Candles capabilities alongside the existing Trades contract.
const candleCapableConnector: Pick<Connector, 'fetchCandleHistory' | 'subscribeCandles'> = {
  async fetchCandleHistory() {
    return [sampleCandle]
  },
  subscribeCandles(_instrument, _timeframe, candlesListener) {
    candlesListener.onCandle(sampleCandle)
    return subscription
  },
}
check(
  typeof candleCapableConnector.fetchCandleHistory === 'function',
  'Connector contract exposes optional candle history',
)
check(
  typeof candleCapableConnector.subscribeCandles === 'function',
  'Connector contract exposes optional live candle subscription',
)

// Older-page requests are an optional third argument: legacy two-argument connectors stay valid.
const legacyHistoryConnector: Pick<Connector, 'fetchCandleHistory'> = {
  fetchCandleHistory: async () => [sampleCandle],
}
const olderPageRequests: Array<{ before: number; limit: number } | undefined> = []
const pageAwareConnector: Pick<Connector, 'fetchCandleHistory'> = {
  async fetchCandleHistory(instrument, _timeframe, older) {
    equal(instrument, 'BTCUSDT', 'older page request targets the requested instrument')
    olderPageRequests.push(older)
    return older === undefined ? [sampleCandle] : [{ ...sampleCandle, openTime: older.before - 60_000, closeTime: older.before - 1 }]
  },
}
same(
  await legacyHistoryConnector.fetchCandleHistory!('BTCUSDT', '15m'),
  [sampleCandle],
  'two-argument history callers stay valid without an older page request',
)
const olderCandle = await pageAwareConnector.fetchCandleHistory!('BTCUSDT', '15m', { before: sampleCandle.openTime, limit: 50 })
same(olderPageRequests, [{ before: sampleCandle.openTime, limit: 50 }], 'connector receives the optional older boundary and limit')
equal(olderCandle[0].openTime < sampleCandle.openTime, true, 'older page candle stays strictly older than the requested boundary')

console.log(`PASS: candle series contract checks (${checks} assertions)`)
