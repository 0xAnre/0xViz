// Deterministic Liquidations contract checks: normalised shape, units and JSON serialization. No network or UI.
import type { Liquidation } from './index.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const same = (actual: unknown, expected: unknown, message: string): void => check(JSON.stringify(actual) === JSON.stringify(expected), `${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`)
const longLiquidation: Liquidation = {
  timestamp: 1_700_000_000_000, venue: 'binance-usdm', symbol: 'BTCUSDT', side: 'long',
  price: 42_000.5, quantity: 0.25, notional: 10_500.125,
}
same(Object.keys(longLiquidation), ['timestamp', 'venue', 'symbol', 'side', 'price', 'quantity', 'notional'], 'Liquidation fields cover time, identity, position side, price, base quantity and notional')
check(Number.isInteger(longLiquidation.timestamp) && longLiquidation.timestamp > 0, 'timestamp is UTC milliseconds')
check(longLiquidation.side === 'long' && longLiquidation.price > 0 && longLiquidation.quantity > 0 && longLiquidation.notional > 0, 'long liquidation carries positive price, base quantity and quote notional')
check(Math.abs(longLiquidation.notional - longLiquidation.price * longLiquidation.quantity) < 1e-9, 'notional is price times base quantity in quote currency')
same(JSON.parse(JSON.stringify(longLiquidation)), longLiquidation, 'Liquidation serializes as plain JSON without loss')
const shortLiquidation: Liquidation = { ...longLiquidation, side: 'short', price: 41_900, quantity: 1, notional: 41_900 }
check(shortLiquidation.side === 'short' && shortLiquidation.notional === 41_900, 'short liquidation events are valid contract values')
console.log(`PASS: liquidations contract checks (${checks} assertions)`)
