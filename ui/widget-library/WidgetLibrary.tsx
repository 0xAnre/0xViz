/** Widget Library UI for #78 integration: Predefined Widgets, Workspace presets and local My Widgets; non-executable
 * configurations validated through the canonical #76 validator, no app shell wiring or data access. */
import { useState, type FormEvent } from 'react'
import type { WidgetConfig } from '../../workspace/core/model.ts'
import type { StoredContainer } from '../../workspace/layoutStorage.ts'
import { COMPATIBILITY_STATUS_LABELS, summarizeCompatibilityReport } from '../../workspace/validation/report.ts'
import type { CompatibilityReport, MetadataLookup } from '../../workspace/validation/validator.ts'
import { createMyWidgetsStore, type MyWidgetInput, type MyWidgetRecord, type MyWidgetSaveResult, type MyWidgetsStore } from '../../workspace/presets/myWidgets.ts'
import { listPredefinedWidgets, listPredefinedWorkspaces, presetAddition, validatePreset, type PresetAddition, type PresetDefinition } from '../../workspace/presets/model.ts'
const CARD = 'flex flex-col gap-2 rounded-lg bg-background p-2 text-xs/relaxed text-foreground ring-1 ring-foreground/10'
const BUTTON = 'inline-flex shrink-0 items-center justify-center gap-1 rounded-md bg-secondary px-2 py-1 text-xs font-medium text-secondary-foreground ring-1 ring-border hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40'
const INPUT = 'h-7 min-w-0 rounded-md border border-input bg-secondary px-2 text-xs text-secondary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const Issues = ({ report }: { report: CompatibilityReport }) => report.compatible || report.issues.length === 0 ? null : <ul data-compatibility-warning="" data-compatibility-summary={summarizeCompatibilityReport(report)} className="min-w-0 space-y-1 rounded-md bg-muted p-1.5 text-xs ring-1 ring-destructive/40">{report.issues.map((issue, index) => <li key={`${issue.moduleId}-${issue.status}-${index}`} data-compatibility-status={issue.status} className="min-w-0"><span className="font-semibold text-destructive">{COMPATIBILITY_STATUS_LABELS[issue.status]}: {issue.moduleName}</span><span className="block break-words text-muted-foreground">{issue.reason}</span>{issue.acquisitionUrl && <a href={issue.acquisitionUrl} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2 hover:text-foreground">Acquisition link</a>}</li>)}</ul>
export interface WidgetLibrarySaveSource { readonly name: string; readonly description?: string; readonly container: StoredContainer; readonly widget: WidgetConfig }
export interface WidgetLibraryProps { readonly store?: MyWidgetsStore; readonly registry?: MetadataLookup; readonly saveSource?: WidgetLibrarySaveSource; readonly onAddPreset?: (addition: PresetAddition) => void }
export interface WidgetLibraryController { readonly store: MyWidgetsStore; readonly records: readonly MyWidgetRecord[]; save(input: MyWidgetInput): MyWidgetSaveResult; remove(id: string): boolean; rename(id: string, name: string): boolean; refresh(): void }
/** Controller API for #78: loads My Widgets once and refreshes after save/delete/rename. */
export function useWidgetLibrary(options: { readonly store?: MyWidgetsStore } = {}): WidgetLibraryController {
  const [store] = useState(() => options.store ?? createMyWidgetsStore()), [records, setRecords] = useState<readonly MyWidgetRecord[]>(() => store.list())
  const refresh = () => setRecords(store.list())
  return { store, records, refresh, save(input) { const result = store.save(input); setRecords(store.list()); return result }, remove(id) { const ok = store.remove(id); setRecords(store.list()); return ok }, rename(id, name) { const ok = store.rename(id, name); setRecords(store.list()); return ok } }
}
/** One preset card: name, description, ownership/credit, #76 compatibility status/reasons and an explicit Add action. */
export function PresetCard({ preset, registry, source, onAddPreset, onDelete }: { preset: PresetDefinition; registry?: MetadataLookup; source: 'predefined' | 'my-widgets'; onAddPreset?: (addition: PresetAddition) => void; onDelete?: () => void }) {
  const validation = validatePreset(preset, registry), compatible = validation.compatible, widgets = preset.kind === 'widget' ? [preset.widget] : preset.widgets
  const modules = [...new Set(widgets.flatMap((widget) => widget.requiredModules.map(({ id, version }) => `${id}@${version}`)))].join(','), reasonId = `library-add-reason-${preset.id}`, firstReport = validation.widgets[0]?.report
  const config = preset.kind === 'widget' ? `${preset.widget.toolId} × ${preset.widget.connectorId ?? '—'} × ${preset.widget.dataType ?? '—'}${preset.widget.instrument ? `:${preset.widget.instrument}` : ''}` : `${preset.containers.length} Containers · ${preset.widgets.length} Widgets`
  return (
    <article data-library-card={preset.id} data-library-source={source} data-library-kind={preset.kind} data-library-compatible={String(compatible)} data-library-modules={modules} data-library-widgets={String(widgets.length)} className={CARD}>
      <header className="flex flex-wrap items-baseline justify-between gap-2"><h4 className="min-w-0 truncate text-xs font-semibold">{preset.name}</h4><p data-library-credit="" data-library-ownership={preset.ownership.kind} data-library-maintainer={preset.ownership.maintainer} className="text-muted-foreground">{preset.ownership.kind === 'official' ? 'Official' : 'Personal'} · {preset.ownership.credit}</p></header>
      <p data-library-description="" className="text-muted-foreground">{preset.description}</p><p data-library-config="" className="break-words font-mono text-[0.68rem] text-muted-foreground">{config}</p>
      {preset.kind === 'widget' && firstReport && <><p role="status" data-library-compatibility="" data-library-compatible={String(compatible)} className={compatible ? 'text-muted-foreground' : 'text-destructive'}>{summarizeCompatibilityReport(firstReport)}</p><Issues report={firstReport} /></>}
      {preset.kind === 'workspace' && (validation.compatible ? <p role="status" data-library-compatibility="" data-library-compatible="true" className="text-muted-foreground">{`Compatible: ${validation.widgets.length} widgets satisfied.`}</p> : <div data-library-workspace-issues="" className="flex flex-col gap-1"><p role="status" data-library-compatibility="" data-library-compatible="false" className="text-destructive">{`${validation.dependentWidgets.length} of ${validation.widgets.length} widgets are incompatible.`}</p>{validation.dependentWidgets.map((entry, index) => <Issues key={`${preset.id}-${index}`} report={entry.report} />)}</div>)}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" data-library-add={preset.id} data-library-my-add={source === 'my-widgets' ? preset.id : undefined} className={BUTTON} disabled={!compatible} aria-describedby={compatible ? undefined : reasonId} title={compatible ? `Add ${preset.name} configuration` : 'Resolve compatibility issues before adding this preset.'} onClick={() => onAddPreset?.(presetAddition(preset))}>Add {preset.name}</button>
        {onDelete && <button type="button" data-library-my-delete={preset.id} className={`${BUTTON} text-destructive`} aria-label={`Delete ${preset.name}`} onClick={onDelete}>Delete</button>}
        {!compatible && <p id={reasonId} data-library-add-reason="" className="text-destructive">Add unavailable: resolve the compatibility issues above.</p>}
      </div>
    </article>
  )
}
/** Widget Library panel: Predefined Widgets, BTC VWAP Workspace preset and My Widgets empty/list/save/delete states. */
export function WidgetLibrary({ store, registry, saveSource, onAddPreset }: WidgetLibraryProps) {
  const library = useWidgetLibrary(store === undefined ? {} : { store }), [name, setName] = useState(saveSource?.name ?? ''), [status, setStatus] = useState('')
  const widgets = listPredefinedWidgets(), workspaces = listPredefinedWorkspaces(), saveReasonId = 'library-save-reason'
  const submitSave = (event: FormEvent) => { event.preventDefault(); if (!saveSource) return; const result = library.save({ name, description: saveSource.description ?? '', container: saveSource.container, widget: saveSource.widget }); setStatus(result.ok ? `Saved "${result.record.name}" to My Widgets.` : result.error) }
  const deleteWidget = (id: string, recordName: string) => { if (library.remove(id)) setStatus(`Deleted "${recordName}" from My Widgets.`) }
  return (
    <section aria-labelledby="widget-library-heading" data-widget-library="" className="flex h-full min-h-0 flex-col gap-3 overflow-auto bg-card p-3 text-xs/relaxed text-card-foreground">
      <header className="border-b border-border pb-2"><h2 id="widget-library-heading" className="text-sm font-semibold">Widget Library</h2><p className="text-muted-foreground">Predefined and personal widget presets. Presets are non-executable JSON/config; the Canvas stays blank until you add one.</p></header>
      <section aria-labelledby="predefined-widgets-heading" data-library-section="predefined-widgets" className="flex flex-col gap-2"><h3 id="predefined-widgets-heading" className="text-xs font-semibold">Predefined Widgets</h3>
        <ul data-library-predefined="" className="flex flex-col gap-2">{widgets.map((preset) => <li key={preset.id}><PresetCard preset={preset} registry={registry} source="predefined" onAddPreset={onAddPreset} /></li>)}</ul>
        <h3 id="predefined-workspaces-heading" className="text-xs font-semibold">Workspace presets</h3>
        <ul data-library-workspaces="" className="flex flex-col gap-2">{workspaces.map((preset) => <li key={preset.id}><PresetCard preset={preset} registry={registry} source="predefined" onAddPreset={onAddPreset} /></li>)}</ul>
      </section>
      <section aria-labelledby="my-widgets-heading" data-library-section="my-widgets" className="flex flex-col gap-2"><h3 id="my-widgets-heading" className="text-xs font-semibold">My Widgets</h3><p className="text-muted-foreground">Find and reuse widgets saved locally on this device.</p>
        <form data-library-save-form="" onSubmit={submitSave} className="flex flex-col gap-2 rounded-lg bg-background p-2 ring-1 ring-foreground/10">
          <label className="flex flex-col gap-1 text-muted-foreground">Widget name<input data-library-save-name="" className={INPUT} value={name} disabled={!saveSource} aria-describedby={!saveSource ? saveReasonId : undefined} onChange={(event) => setName(event.target.value)} /></label>
          <div className="flex flex-wrap items-center gap-2"><button type="submit" data-library-save="" className={BUTTON} disabled={!saveSource || name.trim() === ''} aria-describedby={!saveSource ? saveReasonId : undefined}>Save to My Widgets</button>
            {!saveSource && <p id={saveReasonId} data-library-save-reason="" className="text-muted-foreground">Open a widget in the Canvas to save it here.</p>}<p role="status" data-library-my-status="" className="text-muted-foreground">{status}</p></div>
        </form>
        {library.records.length === 0 ? <p data-library-my-empty="" className="rounded-md bg-muted p-2 text-muted-foreground">No saved widgets yet. Save a widget to reuse it here.</p> : <ul data-library-my-list="" className="flex flex-col gap-2">{library.records.map((record) => <li key={record.id}><PresetCard preset={record} registry={registry} source="my-widgets" onAddPreset={onAddPreset} onDelete={() => deleteWidget(record.id, record.name)} /></li>)}</ul>}
      </section>
    </section>
  )
}
