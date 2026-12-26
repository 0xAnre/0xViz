import { useId, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { LayoutStorageLike } from '../../workspace/layoutStorage.ts'
import type { TrackedWalletSelection } from '../../workspace/wallets/index.ts'
import { WALLET_VENUE_OPTIONS, createWalletPickerController, walletVenueLabel, type WalletPickerController } from './controller.ts'
const BUTTON = 'inline-flex h-6 shrink-0 items-center justify-center rounded-md bg-secondary px-2 text-xs font-medium text-secondary-foreground ring-1 ring-border hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40'
const INPUT = 'h-6 w-full rounded-md border border-input bg-secondary px-2 font-mono text-xs text-secondary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
export interface WalletPickerProps { readonly controller?: WalletPickerController; readonly storage?: LayoutStorageLike | null; readonly onChange?: (selection: TrackedWalletSelection | null) => void }
/** Read-only tracked public-wallet picker for Hyperliquid or Lighter; no signing, credentials, network or account. */
export function WalletPicker({ controller, storage, onChange }: WalletPickerProps) {
  const [fallback] = useState(() => controller ?? createWalletPickerController(storage === undefined ? { onChange } : { storage, onChange }))
  const active = controller ?? fallback
  const state = useSyncExternalStore(active.subscribe, active.getState, active.getState)
  const headingId = useId(), venueGroup = useId(), helpId = useId(), validationId = useId()
  const invalid = state.validation !== null && !state.validation.ok, saved = state.selection
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); active.save() }
  return (
    <section aria-labelledby={headingId} data-wallet-picker="" data-wallet-venue={state.venue} data-wallet-saved={String(saved !== null)} className="flex flex-col gap-1.5 rounded-lg bg-card p-2.5 text-xs/relaxed text-card-foreground ring-1 ring-foreground/10">
      <header className="border-b border-border pb-1.5"><h2 id={headingId} className="text-xs font-semibold">Tracked wallet</h2>
        <p className="text-muted-foreground">Track a read-only public wallet on Hyperliquid or Lighter. No signing, credentials, private keys or account.</p></header>
      <form data-wallet-form="" onSubmit={submit} className="flex flex-col gap-1.5">
        <fieldset className="flex flex-col gap-1 rounded-md border border-border bg-background p-1.5">
          <legend className="px-1 text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">Venue</legend>
          <div className="flex flex-wrap gap-2">
            {WALLET_VENUE_OPTIONS.map((option) => (
              <label key={option.id} className="inline-flex items-center gap-1 text-muted-foreground">
                <input type="radio" name={venueGroup} value={option.id} data-wallet-venue-option={option.id} checked={state.venue === option.id} onChange={() => active.setVenue(option.id)} className="accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" />{option.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex flex-col gap-1 text-muted-foreground">Public wallet address
          <input data-wallet-address="" type="text" inputMode="text" autoComplete="off" spellCheck={false} value={state.addressInput} aria-invalid={invalid} aria-describedby={`${helpId} ${validationId}`} placeholder="0x…" onChange={(event) => active.setAddress(event.target.value)} className={INPUT} />
        </label>
        <p id={helpId} data-wallet-help="" className="break-words text-muted-foreground">Public address only (0x + 40 hex). Private keys, seed phrases and API credentials are rejected and never stored.</p>
        <p id={validationId} role={invalid ? 'alert' : 'status'} data-wallet-validation={state.validation?.code ?? ''} className={invalid ? 'min-h-4 break-words text-destructive' : 'min-h-4 break-words text-muted-foreground'}>{state.validation?.message ?? ''}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" data-wallet-save="" className={BUTTON}>Save wallet</button>
          <button type="button" data-wallet-clear="" disabled={saved === null} className={BUTTON} onClick={() => active.clear()}>Clear wallet</button>
        </div>
      </form>
      <p role="status" aria-live="polite" data-wallet-status={state.status.kind} className="min-h-4 break-words text-muted-foreground">{state.status.message}</p>
      {saved && <p data-wallet-selection="" data-wallet-selection-venue={saved.venue} data-wallet-selection-address={saved.address} className="break-words font-mono text-xs text-muted-foreground">Tracking {walletVenueLabel(saved.venue)} · {saved.address}</p>}
    </section>
  )
}
