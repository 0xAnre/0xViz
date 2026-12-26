/**
 * Account Fills Data contract for executed trades on a tracked account.
 * Read-only public wallet address only; no credentials or trading actions.
 * Units: timestamps UTC ms; price quote currency per base unit; quantity base units.
 */
import type { Connector } from './connector.ts'
/** Side of an executed fill from the tracked account's perspective: the tracked account's execution/order side (maker fills keep the account's resting side). */
export type AccountFillSide = 'buy' | 'sell'
/** One normalised executed trade for a tracked public wallet address. */ export interface AccountFill {
  /** Execution time, ms since Unix epoch (UTC). */ timestamp: number
  /** Source venue identifier, e.g. 'hyperliquid'. */ venue: string
  /** Tracked public wallet address (0x + 40 hex), read-only; never credentials. */ address: string
  /** Instrument symbol, e.g. 'BTC'. */ symbol: string
  /** Execution price in quote currency per base unit. */ price: number
  /** Executed base quantity. */ quantity: number
  /** Tracked account's execution/order side (buy/sell of the tracked account), independent of taker/maker role. */ side: AccountFillSide
  /** Venue trade identifier; kept as a string to avoid integer precision loss. */ tradeId: string
}
/** Declared Account Fills instrument for both supported venues. */ export const ACCOUNT_FILLS_INSTRUMENT = 'BTC'
/** Extended capability declaration for a tracked-account Account Fills source (outside the base DataType union). */ export interface AccountFillsCapability { readonly dataType: 'accountFills'; readonly instruments: readonly string[] }
/** Normalised Account Fills delivery callbacks for one active subscription. */ export interface AccountFillsListener { onAccountFill(fill: AccountFill): void; onError?(error: unknown): void }
/** Handle for one active Account Fills subscription; unsubscribe is idempotent. */ export interface AccountFillsSubscription { unsubscribe(): void }
/** Half-open UTC millisecond window [startTime, endTime) requested for public read-only historical Account Fills. */
export interface AccountFillsRange { readonly startTime: number; readonly endTime: number }
/** Validates a finite, positive-length historical Account Fills window (safe-integer UTC ms, endTime exclusive). */ export function normaliseAccountFillsRange(value: unknown): AccountFillsRange | null { if (typeof value !== 'object' || value === null) return null; const { startTime, endTime } = value as Record<string, unknown>; return Number.isSafeInteger(startTime) && (startTime as number) >= 0 && Number.isSafeInteger(endTime) && (endTime as number) > (startTime as number) ? { startTime: startTime as number, endTime: endTime as number } : null }
/** Error for connectors that do not expose public read-only historical Account Fills for an instrument. */ export class AccountFillsHistoryUnavailableError extends Error {}
/** Extended Connector contract for Account Fills sources (outside the base DataType union); historical retrieval is optional for existing live-only callers. */ export interface AccountFillsConnector extends Connector { readonly accountFillsAvailableData: readonly AccountFillsCapability[]; subscribeAccountFills(instrument: string, address: string, listener: AccountFillsListener): AccountFillsSubscription; fetchAccountFillsHistory?(instrument: string, address: string, range: AccountFillsRange): Promise<readonly AccountFill[]> }
/** Trims and validates an EVM-style public wallet address (0x + 40 hex); rejects credentials, private keys and malformed input. */ export function normalisePublicWalletAddress(value: unknown): string | null { if (typeof value !== 'string') return null; const address = value.trim(); return /^0x[0-9a-fA-F]{40}$/.test(address) ? address : null }
