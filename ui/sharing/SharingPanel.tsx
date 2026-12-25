import { useMemo, useState } from 'react'
import { CompatibilityWarning } from '@/ui/compatibility'
import type { MetadataLookup } from '@/workspace/validation/validator'
import { WORKSPACE_PRESETS, decodeShare, encodeShare, type DecodedShare, type ShareDecodeResult, type ShareSource } from '@/workspace/sharing'

const BUTTON = 'rounded-md bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground ring-1 ring-border hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50'
const INPUT = 'w-full rounded-md border border-input bg-secondary px-2 py-1 font-mono text-[0.7rem] text-secondary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

export interface ShareExportControlsProps { readonly source: ShareSource; readonly includeWalletAddresses?: boolean }
/** Export controls: JSON file download and Copy Code for a Widget or Workspace. */
export function ShareExportControls({ source, includeWalletAddresses = false }: ShareExportControlsProps) {
  const [status, setStatus] = useState('')
  const encoded = useMemo(() => { try { return encodeShare(source, { includeWalletAddresses }) } catch { return null } }, [source, includeWalletAddresses])
  const code = encoded?.code ?? '', filename = `0xviz-${source.kind}.json`
  const download = () => {
    if (!code) return
    const url = URL.createObjectURL(new Blob([code], { type: 'application/json' })), anchor = document.createElement('a')
    anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url); setStatus(`Downloaded ${filename}`)
  }
  const copy = async () => { if (!code) return; try { await navigator.clipboard.writeText(code); setStatus(`Copied share code (${code.length} characters)`) } catch { setStatus('Copy failed: clipboard unavailable') } }
  return (
    <section data-share-export={source.kind} className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold">Export {source.kind}</h3>
      <p data-share-sanitized={encoded?.removed.length ?? 0} className="break-words text-muted-foreground">{encoded ? encoded.removed.length > 0 ? `Removed ${encoded.removed.length} private or unsupported field(s): ${encoded.removed.join(', ')}.` : 'No private or unsupported fields were found in this export.' : 'This configuration cannot be exported.'}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BUTTON} data-share-download="" disabled={!encoded} onClick={download}>Download JSON</button>
        <button type="button" className={BUTTON} data-share-copy="" disabled={!encoded} onClick={copy}>Copy Code</button>
      </div>
      <p role="status" data-share-export-status="" className="min-h-4 break-words text-muted-foreground">{status}</p>
    </section>
  )
}

export interface ShareImportControlsProps { readonly onOpen?: (share: DecodedShare) => void; readonly registry?: MetadataLookup; readonly includeWalletAddresses?: boolean }
/** Import controls: JSON file upload, Paste Code / Import code and #76 validation before Open. */
export function ShareImportControls({ onOpen, registry, includeWalletAddresses = false }: ShareImportControlsProps) {
  const [code, setCode] = useState(''), [result, setResult] = useState<ShareDecodeResult | null>(null), [status, setStatus] = useState(''), [presetId, setPresetId] = useState(WORKSPACE_PRESETS[0]?.id ?? '')
  const decode = (text: string) => {
    setCode(text); const decoded = decodeShare(text, { registry, includeWalletAddresses }); setResult(decoded)
    setStatus(decoded.ok ? decoded.share.canOpen ? 'Compatibility check passed; share is ready to open.' : 'Compatibility check failed; opening is blocked.' : `Invalid share: ${decoded.error}`)
  }
  const paste = async () => { try { decode(await navigator.clipboard.readText()) } catch { setStatus('Paste failed: clipboard unavailable') } }
  const upload = async (file: File | undefined) => { if (!file) return; try { decode(await file.text()) } catch { setStatus('Import failed: could not read file') } }
  const loadPreset = () => { const preset = WORKSPACE_PRESETS.find((entry) => entry.id === presetId); if (preset) decode(preset.shareCode) }
  const open = () => { if (!result?.ok || !result.share.canOpen) return; onOpen?.(result.share); setStatus(`Opened imported ${result.share.kind}.`) }
  return (
    <section data-share-import="" className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold">Import workspace or widget</h3>
      <label className="flex flex-col gap-1 text-muted-foreground">Paste Code
        <textarea data-share-code="" className={`${INPUT} min-h-16 resize-y`} value={code} placeholder="Paste a 0xViz share code (JSON)" onChange={(event) => setCode(event.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={BUTTON} data-share-import-code="" onClick={() => decode(code)}>Import code</button>
        <button type="button" className={BUTTON} data-share-paste="" onClick={paste}>Paste Code</button>
        <label className={`${BUTTON} inline-flex cursor-pointer items-center`}>Upload JSON
          <input type="file" accept="application/json,.json" data-share-file="" className="sr-only" onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = '' }} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-muted-foreground">Workspace preset
          <select data-share-preset="" className={INPUT} value={presetId} onChange={(event) => setPresetId(event.target.value)}>
            {WORKSPACE_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
          </select>
        </label>
        <button type="button" className={BUTTON} data-share-load-preset="" onClick={loadPreset}>Use preset code</button>
      </div>
      <p role="status" data-share-import-status="" className="min-h-4 break-words text-muted-foreground">{status}</p>
      {result && (result.ok ? (
        <div data-share-result={result.share.kind} data-share-compatible={String(result.share.canOpen)} className="flex flex-col gap-1.5 rounded-md bg-muted p-2">
          <p className="font-semibold">{result.share.kind === 'workspace' ? 'Workspace share' : 'Widget share'}{result.share.migratedFrom !== undefined ? ` (migrated from format v${result.share.migratedFrom})` : ''}</p>
          <CompatibilityWarning report={result.share.compatibility} />
          <p data-share-validation="" className="break-words text-muted-foreground">{result.share.compatibility.compatible ? `Compatibility validator passed (${result.share.compatibility.results.length} requirement(s)).` : `Compatibility validator found ${result.share.compatibility.issues.length} issue(s); opening is blocked.`}</p>
          {result.share.removed.length > 0 && <p data-share-import-removed="" className="break-words text-muted-foreground">{`Removed private or unsupported fields: ${result.share.removed.join(', ')}`}</p>}
          <button type="button" className={BUTTON} data-share-open="" disabled={!result.share.canOpen} onClick={open}>Open imported {result.share.kind}</button>
        </div>
      ) : <p role="alert" data-share-error="" className="break-words text-destructive">{result.error}</p>)}
    </section>
  )
}

export interface SharingPanelProps { readonly source: ShareSource; readonly includeWalletAddresses?: boolean; readonly onOpen?: (share: DecodedShare) => void; readonly registry?: MetadataLookup }
/** Share panel combining export and import controls for Workspace or single Widget integration (#78). */
export function SharingPanel({ source, includeWalletAddresses, onOpen, registry }: SharingPanelProps) {
  return (
    <div data-sharing-panel="" className="flex flex-col gap-3 rounded-lg bg-card p-3 text-xs/relaxed text-card-foreground ring-1 ring-foreground/10">
      <header className="border-b border-border pb-2"><h2 className="text-sm font-semibold">Share</h2>
        <p className="text-muted-foreground">Local JSON export, import and Copy Code / Paste Code. No account, server or network request.</p></header>
      <ShareExportControls source={source} includeWalletAddresses={includeWalletAddresses} />
      <ShareImportControls onOpen={onOpen} registry={registry} includeWalletAddresses={includeWalletAddresses} />
    </div>
  )
}
