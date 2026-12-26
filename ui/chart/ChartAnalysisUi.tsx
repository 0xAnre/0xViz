import type { AnalysisSettings, IndicatorParameterDefinition } from '../../contracts/index.ts'
export interface ChartMenuOption { readonly id: string; readonly label: string; readonly disabled?: boolean; readonly reason?: string }
export interface ChartMenuProps { readonly name: string; readonly label: string; readonly value: string; readonly options: readonly ChartMenuOption[]; readonly disabled?: boolean; readonly disabledReason?: string; readonly onChange: (id: string) => void }
const MENU_CLASS = 'h-5 max-w-[7.5rem] min-w-0 rounded-sm border border-border bg-popover px-1 text-[0.65rem] text-popover-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40'
/** Generic compact chart Header menu: visible from blank charts, disabled until data/features exist. */
export function ChartMenu({ name, label, value, options, disabled, disabledReason, onChange }: ChartMenuProps) {
  return (
    <select aria-label={label} data-chart-menu={name} title={disabled ? (disabledReason ?? `${label} is unavailable.`) : label} className={MENU_CLASS} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
      <option value="">{label}</option>
      {options.length === 0
        ? <option value={`no-${name}`} disabled>{`No ${label.toLowerCase()} available yet`}</option>
        : options.map((option) => <option key={option.id} value={option.id} disabled={option.disabled} title={option.reason}>{option.label}</option>)}
    </select>
  )
}
export interface LayerSurfaceItem { readonly id: string; readonly label: string; readonly placement: 'overlay' | 'pane'; readonly visible: boolean; readonly paneOrder?: number; readonly seriesCount: number; readonly status?: string; readonly statusLabel?: string; readonly statusMessage?: string; readonly parameters?: readonly IndicatorParameterDefinition[]; readonly settings?: AnalysisSettings }
export interface LayerSurfaceProps { readonly items: readonly LayerSurfaceItem[]; readonly onToggle: (id: string, visible: boolean) => void; readonly onMove: (id: string, direction: 'up' | 'down') => void; readonly onRemove: (id: string) => void; readonly onSetting?: (id: string, key: string, value: string | number | boolean) => void }
const ICON_BUTTON = 'inline-flex size-3 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const FIELD_CLASS = 'h-4 min-w-0 rounded-sm border border-border bg-background px-1 text-[0.6rem] text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const STATUS_DOT: Readonly<Record<string, string>> = { live: 'bg-up', loading: 'bg-chart-2', error: 'bg-down', malformed: 'bg-down' }
function LayerParameterControl({ layer, parameter, value, onSetting }: { layer: LayerSurfaceItem; parameter: IndicatorParameterDefinition; value: string | number | boolean | undefined; onSetting: (id: string, key: string, value: string | number | boolean) => void }) {
  const current = value ?? parameter.defaultValue, update = (next: string | number | boolean) => onSetting(layer.id, parameter.key, next)
  if (parameter.type === 'number') return (
    <label className="inline-flex items-center gap-0.5" title={`${layer.label} ${parameter.label}`}>
      <span className="sr-only">{parameter.label}</span>
      <input type="number" data-layer-setting={parameter.key} aria-label={`${layer.label} ${parameter.label}`} value={typeof current === 'number' ? current : ''} min={parameter.min} max={parameter.max} step="any" className={`${FIELD_CLASS} w-14`} onChange={(event) => { const parsed = Number(event.target.value); if (event.target.value !== '' && Number.isFinite(parsed)) update(parsed) }} />
    </label>
  )
  if (parameter.type === 'boolean') return (
    <label className="inline-flex items-center gap-0.5" title={`${layer.label} ${parameter.label}`}>
      <input type="checkbox" data-layer-setting={parameter.key} aria-label={`${layer.label} ${parameter.label}`} checked={Boolean(current)} className="size-2.5 accent-primary" onChange={(event) => update(event.target.checked)} />
      <span>{parameter.label}</span>
    </label>
  )
  return (
    <label className="inline-flex items-center gap-0.5" title={`${layer.label} ${parameter.label}`}>
      <span className="sr-only">{parameter.label}</span>
      <select data-layer-setting={parameter.key} aria-label={`${layer.label} ${parameter.label}`} value={String(current)} className={FIELD_CLASS} onChange={(event) => update(event.target.value)}>
        {parameter.options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  )
}
/** Generic attachment surface listing chart layers with status, settings, visibility, pane order and removal controls. */
export function LayerSurface({ items, onToggle, onMove, onRemove, onSetting }: LayerSurfaceProps) {
  if (items.length === 0) return null
  return (
    <aside aria-label="Chart layers" data-chart-layers="" className="absolute left-1 top-1 z-10 flex max-w-[75%] flex-col gap-0.5 rounded-sm border border-border bg-popover/90 p-1 text-[0.6rem] leading-tight text-popover-foreground shadow-sm backdrop-blur">
      {items.map((item) => (
        <div key={item.id} data-chart-layer={item.id} data-layer-placement={item.placement} data-layer-series={item.seriesCount} className="flex min-w-0 flex-col gap-0.5">
          <div className="flex min-w-0 items-center gap-1">
            <label className="flex min-w-0 items-center gap-1">
              <input type="checkbox" data-layer-visible="" aria-label={`Show ${item.label}`} checked={item.visible} onChange={(event) => onToggle(item.id, event.target.checked)} className="size-2.5 accent-primary" />
              <span className="truncate" title={item.label}>{item.label}</span>
            </label>
            <span className="shrink-0 rounded-sm bg-muted px-1 text-muted-foreground">{item.placement === 'overlay' ? 'Overlay' : item.paneOrder === undefined ? 'Pane' : `Pane ${item.paneOrder}`}</span>
            {item.statusLabel && (
              <span data-layer-status={item.status ?? 'empty'} title={item.statusMessage} className="inline-flex shrink-0 items-center gap-0.5 text-muted-foreground">
                <span aria-hidden="true" className={`inline-block size-1.5 rounded-full ${STATUS_DOT[item.status ?? ''] ?? 'bg-muted-foreground'}`} />{item.statusLabel}
              </span>
            )}
            {item.placement === 'pane' && (<>
              <button type="button" data-layer-move="up" aria-label={`Move ${item.label} up`} className={ICON_BUTTON} onClick={() => onMove(item.id, 'up')}>↑</button>
              <button type="button" data-layer-move="down" aria-label={`Move ${item.label} down`} className={ICON_BUTTON} onClick={() => onMove(item.id, 'down')}>↓</button>
            </>)}
            <button type="button" data-layer-remove="" aria-label={`Remove ${item.label}`} className={ICON_BUTTON} onClick={() => onRemove(item.id)}>×</button>
          </div>
          {item.parameters && item.parameters.length > 0 && item.settings && onSetting && (
            <div data-layer-settings={item.id} className="flex flex-wrap items-center gap-1 pl-3">
              {item.parameters.map((parameter) => <LayerParameterControl key={parameter.key} layer={item} parameter={parameter} value={item.settings?.[parameter.key]} onSetting={onSetting} />)}
            </div>
          )}
        </div>
      ))}
    </aside>
  )
}
