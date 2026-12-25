/** Deterministic shared tracked-wallet selection checks; run with `node workspace/wallets/wallets.test.ts`. */
import type { LayoutStorageLike } from '../layoutStorage.ts'
import { WORKSPACE_STORAGE_KEY } from '../core/model.ts'
import { TRACKED_WALLET_VENUES, WALLET_SELECTION_STORAGE_KEY, WALLET_SELECTION_VERSION, clearWalletSelection, loadWalletSelection, parseWalletSelection, saveWalletSelection, serializeWalletSelection } from './index.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
class MemoryStorage implements LayoutStorageLike { readonly values = new Map<string, string>(); getItem(key: string): string | null { return this.values.get(key) ?? null }; setItem(key: string, value: string): void { this.values.set(key, value) } }
const ADDRESS = '0x000000000000000000000000000000000000dEaD', selection = { venue: 'hyperliquid' as const, address: ADDRESS }
const raw = (over: Record<string, unknown> = {}): string => JSON.stringify({ version: WALLET_SELECTION_VERSION, venue: 'hyperliquid', address: ADDRESS, ...over })
const storage = new MemoryStorage(), blocked: LayoutStorageLike = { getItem() { throw new Error('read blocked') }, setItem() { throw new Error('write blocked') } }
equal(WALLET_SELECTION_STORAGE_KEY !== (WORKSPACE_STORAGE_KEY as string), true, 'shared wallet selection uses its own workspace storage key'); equal(loadWalletSelection(storage), null, 'absent wallet selection loads as no selection')
equal(saveWalletSelection(selection, storage), true, 'valid public address selection saves'); same(loadWalletSelection(storage), selection, 'selection round-trips from shared storage')
check(storage.values.size === 1 && storage.getItem(WORKSPACE_STORAGE_KEY) === null, 'selection persists once outside any single Workspace payload and is shared by every Workspace'); same(JSON.parse(storage.getItem(WALLET_SELECTION_STORAGE_KEY) as string), { version: WALLET_SELECTION_VERSION, venue: 'hyperliquid', address: ADDRESS }, 'stored envelope carries version, venue and public address only')
equal(saveWalletSelection({ venue: 'lighter', address: ADDRESS }, storage), true, 'switching venue persists the shared selection'); same(loadWalletSelection(storage), { venue: 'lighter', address: ADDRESS }, 'lighter selection round-trips')
equal(saveWalletSelection({ venue: 'hyperliquid', address: `0x${'1'.repeat(64)}` }, storage), false, 'private keys are rejected and never persisted'); same(loadWalletSelection(storage), { venue: 'lighter', address: ADDRESS }, 'invalid save leaves the previous selection intact')
equal(parseWalletSelection(raw({ apiKey: 'credential-fixture' })), null, 'credential or unknown fields are rejected on load'); equal(parseWalletSelection(raw({ version: 2 })), null, 'unknown versions are rejected'); equal(parseWalletSelection(raw({ venue: 'bybit' })), null, 'unsupported venues are rejected'); equal(parseWalletSelection(raw({ address: `0x${'1'.repeat(64)}` })), null, 'private keys are rejected on load'); equal(parseWalletSelection('not json'), null, 'malformed payloads return null')
equal(loadWalletSelection(blocked), null, 'blocked storage reads return null'); equal(saveWalletSelection(selection, blocked), false, 'blocked storage writes report false')
let rejected = ''; try { serializeWalletSelection({ venue: 'hyperliquid', address: 'bad' }) } catch (error) { rejected = error instanceof Error ? error.message : String(error) }; check(rejected.includes('read-only public wallet addresses'), 'invalid serialisation is rejected with the read-only public-address rule')
clearWalletSelection(storage); equal(loadWalletSelection(storage), null, 'clearing the selection removes it'); equal(TRACKED_WALLET_VENUES.join(','), 'hyperliquid,lighter', 'the supported tracked venues are Hyperliquid and Lighter')
console.log(`PASS: wallet selection checks (${checks} assertions)`)
