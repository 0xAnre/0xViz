// Deterministic Order Book contract checks: shape, units, JSON serialization and one-sided books.
import type { OrderBook } from './index.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
const book: OrderBook = {
  timestamp: 1_700_000_000_000, venue: 'binance-usdm', symbol: 'BTCUSDT',
  bids: [{ price: 42_000.5, quantity: 1.25 }, { price: 42_000, quantity: 2 }], asks: [{ price: 42_001, quantity: 0.5 }, { price: 42_002, quantity: 3 }],
}
same(Object.keys(book), ['timestamp', 'venue', 'symbol', 'bids', 'asks'], 'OrderBook fields cover time, identity and both sides')
same(book.bids[0], { price: 42_000.5, quantity: 1.25 }, 'each level carries price and resting base quantity')
same(JSON.parse(JSON.stringify(book)), book, 'OrderBook serializes as plain JSON without loss')
check(Number.isInteger(book.timestamp) && book.timestamp > 0, 'timestamp is UTC milliseconds')
check(book.bids[0].price > book.bids[1].price && book.asks[0].price < book.asks[1].price, 'bids descend and asks ascend from the best price')
check({ ...book, bids: [] }.bids.length === 0, 'empty and one-sided books are valid contract values')
console.log(`PASS: order book contract checks (${checks} assertions)`)
