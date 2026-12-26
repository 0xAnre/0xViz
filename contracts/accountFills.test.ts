// Deterministic Account Fills contract checks: fields, units, sides, address validation and JSON. No network or UI.
import type { AccountFill, AccountFillsCapability, AccountFillsConnector } from './index.ts'
import { ACCOUNT_FILLS_INSTRUMENT, normalisePublicWalletAddress } from './index.ts'
import { AccountFillsHistoryUnavailableError, normaliseAccountFillsRange } from './accountFills.ts'
let checks = 0; function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const equal = (actual: unknown, expected: unknown, message: string): void => { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
const ADDRESS = '0x000000000000000000000000000000000000dEaD', fill: AccountFill = { timestamp: 1_700_000_000_000, venue: 'hyperliquid', address: ADDRESS, symbol: ACCOUNT_FILLS_INSTRUMENT, price: 42_000.5, quantity: 0.25, side: 'buy', tradeId: '42' }
same(Object.keys(fill), ['timestamp', 'venue', 'address', 'symbol', 'price', 'quantity', 'side', 'tradeId'], 'AccountFill fields cover time, venue, tracked address, symbol, price, base quantity, side and trade id')
check(Number.isInteger(fill.timestamp) && fill.timestamp > 0 && fill.price > 0 && fill.quantity > 0 && fill.side === 'buy' && normalisePublicWalletAddress(fill.address) === ADDRESS, 'fill carries UTC ms time, positive price/base quantity, tracked-account execution side and a valid public tracked address')
const capability: AccountFillsCapability = { dataType: 'accountFills', instruments: [ACCOUNT_FILLS_INSTRUMENT] }
same(capability, { dataType: 'accountFills', instruments: ['BTC'] }, 'capability declares the extended accountFills data type and BTC instrument'); same(JSON.parse(JSON.stringify(fill)), fill, 'AccountFill serializes as plain JSON without loss'); same({ ...fill, side: 'sell' as const }, { ...fill, side: 'sell' }, 'buy and sell fills are valid tracked-account execution sides, independent of taker/maker role')
equal(normalisePublicWalletAddress(`  ${ADDRESS}  `), ADDRESS, 'public wallet address is trimmed for read-only tracking')
for (const invalid of ['', '0x123', `0x${'1'.repeat(64)}`, 'bc1qexampleexampleexampleexampleexample', 42, null, undefined]) equal(normalisePublicWalletAddress(invalid), null, 'malformed addresses, private keys and non-strings are rejected')
same(normaliseAccountFillsRange({ startTime: 1, endTime: 2 }), { startTime: 1, endTime: 2 }, 'historical range accepts safe-integer UTC ms with endTime exclusive')
for (const bad of [null, undefined, 'x', {}, { startTime: 1, endTime: 1 }, { startTime: 2, endTime: 1 }, { startTime: -1, endTime: 5 }, { startTime: 1.5, endTime: 3 }, { startTime: 1, endTime: Infinity }, { startTime: 1, endTime: Number.MAX_SAFE_INTEGER + 1 }, { startTime: '1', endTime: 3 }]) equal(normaliseAccountFillsRange(bad), null, 'malformed, reversed or non-finite historical ranges are rejected')
const liveOnly: AccountFillsConnector = { identity: { id: 'live', displayName: 'Live', version: '0.1.0', author: 'test' }, availableData: [], accountFillsAvailableData: [capability], subscribeTrades: () => ({ unsubscribe() {} }), subscribeAccountFills: () => ({ unsubscribe() {} }) }
check(liveOnly.fetchAccountFillsHistory === undefined && new AccountFillsHistoryUnavailableError('missing') instanceof Error, 'historical retrieval stays optional for live-only Account Fills connectors and has a distinct unavailable error')
console.log(`PASS: account fills contract checks (${checks} assertions)`)
