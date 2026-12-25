/**
 * Shared tracked-wallet selection persisted across Workspaces: read-only public wallet
 * addresses only, validated per venue, with no credentials or trading actions.
 */
import { normalisePublicWalletAddress } from '../../contracts/index.ts'
import { browserStorage, type LayoutStorageLike } from '../layoutStorage.ts'
export const WALLET_SELECTION_STORAGE_KEY = '0xviz-wallet-selection', WALLET_SELECTION_VERSION = 1
export const TRACKED_WALLET_VENUES = ['hyperliquid', 'lighter'] as const
export type TrackedWalletVenue = (typeof TRACKED_WALLET_VENUES)[number]
/** One shared tracked-wallet selection; persisted outside Workspace settings so every Workspace shares it. */
export interface TrackedWalletSelection { readonly venue: TrackedWalletVenue; readonly address: string }
const SELECTION_KEYS = new Set(['version', 'venue', 'address'])
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isVenue = (value: unknown): value is TrackedWalletVenue => typeof value === 'string' && (TRACKED_WALLET_VENUES as readonly string[]).includes(value)
/** Strictly parses the shared envelope; malformed, unknown-version/venue or credential-carrying payloads return null. */
export function parseWalletSelection(raw: string | null): TrackedWalletSelection | null {
  if (raw === null || raw === '') return null
  let data: unknown
  try { data = JSON.parse(raw) } catch { return null }
  if (!isRecord(data) || !Object.keys(data).every((key) => SELECTION_KEYS.has(key)) || data.version !== WALLET_SELECTION_VERSION) return null
  const venue = data.venue, address = normalisePublicWalletAddress(data.address)
  return isVenue(venue) && address !== null ? { venue, address } : null
}
/** Serializes a validated selection as a versioned plain JSON envelope; invalid selections throw. */
export function serializeWalletSelection(selection: TrackedWalletSelection): string {
  const address = normalisePublicWalletAddress(selection.address)
  if (address === null || !isVenue(selection.venue)) throw new Error('Invalid tracked wallet selection: only read-only public wallet addresses for a supported venue are allowed.')
  return JSON.stringify({ version: WALLET_SELECTION_VERSION, venue: selection.venue, address })
}
/** Loads the shared selection; absent, corrupt or invalid payloads return null without throwing. */
export function loadWalletSelection(storage: LayoutStorageLike | null = browserStorage()): TrackedWalletSelection | null { if (!storage) return null; try { return parseWalletSelection(storage.getItem(WALLET_SELECTION_STORAGE_KEY)) } catch { return null } }
/** Persists the shared selection for every Workspace; invalid selections or failed writes leave storage unchanged. */
export function saveWalletSelection(selection: TrackedWalletSelection, storage: LayoutStorageLike | null = browserStorage()): boolean {
  if (!storage) return false
  let serialized: string
  try { serialized = serializeWalletSelection(selection) } catch { return false }
  try { storage.setItem(WALLET_SELECTION_STORAGE_KEY, serialized); return true } catch { return false }
}
/** Clears the shared selection; an empty stored value parses as no selection. */
export function clearWalletSelection(storage: LayoutStorageLike | null = browserStorage()): void { if (!storage) return; try { storage.setItem(WALLET_SELECTION_STORAGE_KEY, '') } catch { /* clearing failures are ignored */ } }
