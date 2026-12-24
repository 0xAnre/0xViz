import { XIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { DataType, ModuleType } from '../../contracts/index.ts'
import { filterCatalog, formatCapability, MODULE_TYPE_LABELS, type CatalogEntry } from './catalog.ts'

const MODULE_TYPES: readonly ModuleType[] = ['tool', 'connector', 'indicator', 'drawing-tool']
const DATA_TYPE_LABELS: Record<DataType, string> = { trades: 'Trades', candles: 'Candles' }
const SELECT_CLASS = 'w-full rounded-md border border-input bg-secondary px-2 py-1 text-secondary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const CLOSE_CLASS = 'inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

export interface CapabilitiesCatalogProps {
  entries: readonly CatalogEntry[]
  onClose?: () => void
}

function CatalogCard({ entry }: { entry: CatalogEntry }) {
  const headingId = `catalog-entry-${entry.id}`
  const dataTypeLabel = entry.type === 'tool' ? 'Supported data types'
    : entry.type === 'connector' ? 'Available data types' : 'Data types'
  return (
    <li data-catalog-entry={entry.id} data-module-type={entry.type}>
      <article aria-labelledby={headingId} className="flex flex-col gap-1.5 rounded-lg bg-background p-2 ring-1 ring-foreground/10">
        <div className="flex items-baseline justify-between gap-2">
          <h3 id={headingId} className="min-w-0 truncate font-semibold">{entry.displayName}</h3>
          <span data-catalog-type="" className="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 text-[0.65rem] uppercase tracking-wide text-muted-foreground">{MODULE_TYPE_LABELS[entry.type]}</span>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
          <dt className="text-muted-foreground">ID</dt>
          <dd className="break-all font-mono text-[0.7rem]">{entry.id}</dd>
          <dt className="text-muted-foreground">Version</dt>
          <dd>{entry.version}</dd>
          <dt className="text-muted-foreground">Author</dt>
          <dd className="break-words">{entry.author}</dd>
          <dt className="text-muted-foreground">{dataTypeLabel}</dt>
          <dd data-catalog-data-types="">{entry.dataTypes.length > 0 ? entry.dataTypes.join(', ') : 'None declared'}</dd>
          <dt className="text-muted-foreground">Capabilities</dt>
          <dd data-catalog-capabilities="">
            {entry.capabilities.length > 0 ? (
              <ul className="flex flex-wrap gap-1">
                {entry.capabilities.map((capability, index) => (
                  <li key={`${formatCapability(capability)}-${index}`} data-catalog-capability="" className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.7rem] text-foreground">{formatCapability(capability)}</li>
                ))}
              </ul>
            ) : 'None declared'}
          </dd>
        </dl>
      </article>
    </li>
  )
}

/** Read-only catalog of installed modules rendered from static registry metadata. */
export function CapabilitiesCatalog({ entries, onClose }: CapabilitiesCatalogProps) {
  const [typeFilter, setTypeFilter] = useState<ModuleType | 'all'>('all')
  const [dataTypeFilter, setDataTypeFilter] = useState<DataType | 'all'>('all')
  const dataTypes = useMemo(() => {
    const present: DataType[] = []
    for (const entry of entries) {
      for (const dataType of entry.dataTypes) if (!present.includes(dataType)) present.push(dataType)
    }
    return present
  }, [entries])
  const visible = useMemo(
    () => filterCatalog(entries, {
      type: typeFilter === 'all' ? undefined : typeFilter,
      dataType: dataTypeFilter === 'all' ? undefined : dataTypeFilter,
    }),
    [entries, typeFilter, dataTypeFilter],
  )

  return (
    <section aria-label="Capabilities catalog" data-capabilities-catalog="" className="flex h-full min-h-0 flex-col gap-3 bg-card p-3 text-xs/relaxed text-card-foreground">
      <header className="flex items-start justify-between gap-2 border-b border-border pb-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Capabilities catalog</h2>
          <p className="text-muted-foreground">Installed modules from registry metadata. Read-only; no module code is loaded.</p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close capabilities catalog" className={CLOSE_CLASS}>
            <XIcon className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </header>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-muted-foreground">
          Module type
          <select data-catalog-filter="type" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as ModuleType | 'all')} className={SELECT_CLASS}>
            <option value="all">All types</option>
            {MODULE_TYPES.map((type) => <option key={type} value={type}>{MODULE_TYPE_LABELS[type]}</option>)}
          </select>
        </label>
        {dataTypes.length > 0 && (
          <label className="flex flex-col gap-1 text-muted-foreground">
            Data type
            <select data-catalog-filter="data-type" value={dataTypeFilter} onChange={(event) => setDataTypeFilter(event.target.value as DataType | 'all')} className={SELECT_CLASS}>
              <option value="all">All data types</option>
              {dataTypes.map((dataType) => <option key={dataType} value={dataType}>{DATA_TYPE_LABELS[dataType] ?? dataType}</option>)}
            </select>
          </label>
        )}
      </div>
      <p role="status" data-catalog-count="" className="text-muted-foreground">{`${visible.length} of ${entries.length} modules`}</p>
      {entries.length === 0 ? (
        <p data-catalog-empty="" className="rounded-md bg-muted p-2 text-muted-foreground">No modules are registered.</p>
      ) : visible.length === 0 ? (
        <p data-catalog-no-matches="" className="rounded-md bg-muted p-2 text-muted-foreground">No modules match these filters.</p>
      ) : (
        <ul data-catalog-list="" className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto [scrollbar-width:thin]">
          {visible.map((entry) => <CatalogCard key={entry.id} entry={entry} />)}
        </ul>
      )}
    </section>
  )
}
