import { normalisePublicWalletAddress } from '../../contracts/index.ts'
import { browserStorage, type LayoutStorageLike } from '../../workspace/layoutStorage.ts'
import {
  TRACKED_WALLET_VENUES, WALLET_SELECTION_STORAGE_KEY, clearWalletSelection, loadWalletSelection, saveWalletSelection,
  type TrackedWalletSelection, type TrackedWalletVenue,
} from '../../workspace/wallets/index.ts'
export interface WalletVenueOption { readonly id: TrackedWalletVenue; readonly label: string }
export const WALLET_VENUE_OPTIONS: readonly WalletVenueOption[] = [{ id: 'hyperliquid', label: 'Hyperliquid' }, { id: 'lighter', label: 'Lighter' }]
export const DEFAULT_WALLET_VENUE: TrackedWalletVenue = 'hyperliquid'
export const isTrackedWalletVenue = (value: unknown): value is TrackedWalletVenue => typeof value === 'string' && (TRACKED_WALLET_VENUES as readonly string[]).includes(value)
export const walletVenueLabel = (venue: TrackedWalletVenue): string => WALLET_VENUE_OPTIONS.find((option) => option.id === venue)?.label ?? venue
export type WalletValidationCode = 'valid' | 'empty' | 'invalid' | 'private-key' | 'credential'
export interface WalletAddressValidation { readonly ok: boolean; readonly code: WalletValidationCode; readonly address?: string; readonly message: string }
const PRIVATE_KEY_PATTERN = /^(0x|0X)?[0-9a-fA-F]{64}$/
const CREDENTIAL_PATTERN = /(private[\s_-]?key|seed|mnemonic|secret|password|passphrase|api[\s_-]?key|apikey|bearer|token|:(?!\/\/)|=)/i
const WORD_TOKEN_PATTERN = /^[\p{L}\p{M}]+$/u, isRecoveryPhrase = (value: string): boolean => { const tokens = value.trim().split(/\p{White_Space}+/u); return tokens.length >= 12 && tokens.length <= 24 && tokens.every((token) => WORD_TOKEN_PATTERN.test(token)) }
/** Trims and validates a public wallet address through the shared contracts/accountFills rule; messages never echo raw input. */
export function validateWalletAddress(value: unknown): WalletAddressValidation {
  if (typeof value !== 'string' || value.trim() === '') return { ok: false, code: 'empty', message: 'Enter a read-only public wallet address.' }
  const trimmed = value.trim(), address = normalisePublicWalletAddress(trimmed)
  if (address !== null) return { ok: true, code: 'valid', address, message: 'Valid public wallet address.' }
  if (PRIVATE_KEY_PATTERN.test(trimmed)) return { ok: false, code: 'private-key', message: 'Private keys are rejected, along with other 64-hex secrets. Enter only a read-only public wallet address (0x + 40 hex).' }
  if (isRecoveryPhrase(trimmed) || CREDENTIAL_PATTERN.test(trimmed)) return { ok: false, code: 'credential', message: 'Credentials are rejected. Enter only a read-only public wallet address; never paste a key, seed phrase or API secret.' }
  return { ok: false, code: 'invalid', message: 'Enter a valid public wallet address: 0x followed by 40 hexadecimal characters.' }
}
export type WalletPickerStatusKind = 'idle' | 'saved' | 'cleared' | 'error'
export interface WalletPickerStatus { readonly kind: WalletPickerStatusKind; readonly message: string }
export interface WalletPickerState {
  readonly venue: TrackedWalletVenue; readonly addressInput: string; readonly selection: TrackedWalletSelection | null
  readonly validation: WalletAddressValidation | null; readonly status: WalletPickerStatus
}
export interface WalletPickerOptions { readonly storage?: LayoutStorageLike | null; readonly onChange?: (selection: TrackedWalletSelection | null) => void }
export interface WalletPickerActionResult { readonly ok: boolean; readonly selection: TrackedWalletSelection | null; readonly message: string }
export interface WalletPickerController {
  getState(): WalletPickerState; subscribe(listener: () => void): () => void
  setVenue(venue: TrackedWalletVenue): void; setAddress(value: string): void
  save(): WalletPickerActionResult; clear(): WalletPickerActionResult; reload(): TrackedWalletSelection | null
}
const EMPTY_STATUS: WalletPickerStatus = { kind: 'idle', message: '' }
const loadedStatus = (selection: TrackedWalletSelection): WalletPickerStatus => ({ kind: 'saved', message: `Tracking ${walletVenueLabel(selection.venue)} public wallet ${selection.address}.` })
const savedStatus = (selection: TrackedWalletSelection): WalletPickerStatus => ({ kind: 'saved', message: `Saved ${walletVenueLabel(selection.venue)} public wallet ${selection.address}.` })
/** Subscribable Wallet Picker store over workspace/wallets with injectable storage and an optional selection change callback. */
export function createWalletPickerController(options: WalletPickerOptions = {}): WalletPickerController {
  const storage = options.storage === undefined ? browserStorage() : options.storage
  const listeners = new Set<() => void>()
  const initial = loadWalletSelection(storage)
  let state: WalletPickerState = initial === null
    ? { venue: DEFAULT_WALLET_VENUE, addressInput: '', selection: null, validation: null, status: EMPTY_STATUS }
    : { venue: initial.venue, addressInput: initial.address, selection: initial, validation: null, status: loadedStatus(initial) }
  const publish = (patch: Partial<WalletPickerState>): void => { state = { ...state, ...patch }; for (const listener of [...listeners]) listener() }
  return {
    getState: () => state,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    setVenue(venue) { if (!isTrackedWalletVenue(venue) || venue === state.venue) return; publish({ venue }) },
    setAddress(value) { const addressInput = typeof value === 'string' ? value : ''; if (addressInput === state.addressInput) return; publish({ addressInput, validation: null }) },
    save() {
      const validation = validateWalletAddress(state.addressInput)
      if (!validation.ok) {
        const status: WalletPickerStatus = { kind: 'error', message: validation.message }
        if (validation.code === 'private-key' || validation.code === 'credential') publish({ addressInput: '', validation, status })
        else publish({ validation, status })
        return { ok: false, selection: state.selection, message: validation.message }
      }
      const selection: TrackedWalletSelection = { venue: state.venue, address: validation.address as string }
      if (!saveWalletSelection(selection, storage)) {
        const message = 'Wallet could not be saved: local storage is unavailable. The current tracked wallet is unchanged.'
        publish({ validation, status: { kind: 'error', message } })
        return { ok: false, selection: state.selection, message }
      }
      publish({ venue: selection.venue, addressInput: selection.address, selection, validation, status: savedStatus(selection) })
      options.onChange?.(selection)
      return { ok: true, selection, message: savedStatus(selection).message }
    },
    clear() {
      const hadSelection = state.selection !== null
      let cleared = storage === null
      if (storage !== null) try { clearWalletSelection(storage); const raw = storage.getItem(WALLET_SELECTION_STORAGE_KEY); cleared = raw === '' || raw === null } catch { cleared = false }
      if (!cleared) { const message = 'Wallet could not be cleared: local storage is unavailable. The current tracked wallet is unchanged.'; publish({ status: { kind: 'error', message } }); return { ok: false, selection: state.selection, message } }
      const message = 'Cleared tracked wallet selection.'
      publish({ addressInput: '', selection: null, validation: null, status: { kind: 'cleared', message } })
      if (hadSelection) options.onChange?.(null)
      return { ok: true, selection: null, message }
    },
    reload() {
      const loaded = loadWalletSelection(storage)
      if (loaded === null) { publish({ selection: null, validation: null, status: { kind: 'idle', message: 'No saved wallet selection.' } }); return null }
      publish({ venue: loaded.venue, addressInput: loaded.address, selection: loaded, validation: null, status: loadedStatus(loaded) })
      return loaded
    },
  }
}
