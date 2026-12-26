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
export interface LayerSourceOption { readonly value: string; readonly label: string; readonly disabled?: boolean }
export interface LayerSourceSelect { readonly label?: string; readonly value: string; readonly options: readonly LayerSourceOption[]; readonly onChange: (value: string) => void; readonly disabled?: boolean }
export interface LayerSurfaceItem { readonly id: string; readonly label: string; readonly placement: 'overlay' | 'pane'; readonly visible: boolean; readonly paneOrder?: number; readonly seriesCount: number; readonly status?: string; readonly statusLabel?: string; readonly statusMessage?: string; readonly statusDetail?: string; readonly source?: string; readonly sourceSelect?: LayerSourceSelect; readonly parameters?: readonly IndicatorParameterDefinition[]; readonly settings?: AnalysisSettings }
export interface LayerSurfaceProps { readonly items: readonly LayerSurfaceItem[]; readonly onToggle: (id: string, visible: boolean) => void; readonly onMove: (id: string, direction: 'up' | 'down') => void; readonly onRemove: (id: string) => void; readonly onSetting?: (id: string, key: string, value: string | number | boolean) => void }
const ICON_BUTTON = 'inline-flex size-3 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const FIELD_CLASS = 'h-4 min-w-0 rounded-sm border border-border bg-background px-1 text-[0.6rem] text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const STATUS_DOT: Readonly<Record<string, string>> = { live: 'bg-up', loading: 'bg-chart-2', error: 'bg-down', malformed: 'bg-down', unavailable: 'bg-chart-2', idle: 'bg-muted-foreground' }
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
export interface DrawingSettingControlView {
  readonly key: string; readonly label: string; readonly kind: 'color' | 'select' | 'number' | 'boolean'
  readonly value: string | number | boolean; readonly options?: readonly { readonly label: string; readonly value: string | number | boolean }[]
  readonly min?: number; readonly max?: number; readonly step?: number
}
export interface DrawingSurfaceItem {
  readonly id: string; readonly label: string; readonly visible: boolean; readonly locked: boolean; readonly selected: boolean
  readonly controls: readonly DrawingSettingControlView[]
}
export interface DrawingSurfaceProps {
  readonly items: readonly DrawingSurfaceItem[]; readonly activeToolId: string; readonly activeToolLabel?: string; readonly pendingAnchors?: number
  readonly status?: 'idle' | 'drawing' | 'ready' | 'error'; readonly statusLabel?: string; readonly statusMessage?: string; readonly persistedCount?: number
  readonly onSelect: (id: string) => void; readonly onToggle: (id: string, visible: boolean) => void; readonly onLock: (id: string, locked: boolean) => void
  readonly onSetting: (id: string, key: string, value: string | number | boolean) => void; readonly onDelete: (id: string) => void
  readonly onCancelTool: () => void; readonly onReset: () => void
}
const DRAWING_STATUS_DOT: Readonly<Record<string, string>> = { drawing: 'bg-chart-2', ready: 'bg-up', error: 'bg-down' }
function DrawingSettingField({ item, control, onSetting }: { item: DrawingSurfaceItem; control: DrawingSettingControlView; onSetting: (id: string, key: string, value: string | number | boolean) => void }) {
  const label = control.label
  if (control.kind === 'boolean') return (
    <label className="inline-flex items-center gap-0.5" title={`${item.label} ${label}`}>
      <input type="checkbox" data-drawing-setting={control.key} aria-label={`${item.label} ${label}`} checked={Boolean(control.value)} className="size-2.5 accent-primary" onChange={(event) => onSetting(item.id, control.key, event.target.checked)} />
      <span>{label}</span>
    </label>
  )
  if (control.kind === 'number') return (
    <label className="inline-flex items-center gap-0.5" title={`${item.label} ${label}`}>
      <span className="sr-only">{label}</span>
      <input type="number" data-drawing-setting={control.key} aria-label={`${item.label} ${label}`} value={typeof control.value === 'number' ? control.value : ''} min={control.min} max={control.max} step={control.step !== undefined ? String(control.step) : 'any'} className={`${FIELD_CLASS} w-14`} onChange={(event) => { const parsed = Number(event.target.value); if (event.target.value !== '' && Number.isFinite(parsed)) onSetting(item.id, control.key, parsed) }} />
    </label>
  )
  return (
    <label className="inline-flex items-center gap-0.5" title={`${item.label} ${label}`}>
      <span className="sr-only">{label}</span>
      <select data-drawing-setting={control.key} aria-label={`${item.label} ${label}`} value={String(control.value)} className={FIELD_CLASS} onChange={(event) => { const option = control.options?.find((candidate) => String(candidate.value) === event.target.value); if (option) onSetting(item.id, control.key, option.value) }}>
        {(control.options ?? []).map((option) => <option key={String(option.value)} value={String(option.value)}>{option.label}</option>)}
      </select>
    </label>
  )
}
/** Generic per-chart drawing surface: active tool, created drawings, selection, visibility, lock, settings, delete and reset. */
export function DrawingSurface({ items, activeToolId, activeToolLabel, pendingAnchors = 0, status = 'idle', statusLabel, statusMessage, persistedCount, onSelect, onToggle, onLock, onSetting, onDelete, onCancelTool, onReset }: DrawingSurfaceProps) {
  return (
    <aside aria-label="Chart drawings" data-chart-drawings="" data-drawing-active-tool={activeToolId} data-drawing-status={status} className="absolute bottom-1 left-1 z-10 flex max-h-[45%] max-w-[70%] flex-col gap-0.5 overflow-auto rounded-sm border border-border bg-popover/90 p-1 text-[0.6rem] leading-tight text-popover-foreground shadow-sm backdrop-blur">
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <span className="shrink-0 font-medium">Drawings</span>
        {activeToolId !== '' && (
          <span data-drawing-tool-active="" className="inline-flex items-center gap-1 rounded-sm bg-muted px-1 text-muted-foreground">
            {`Active: ${activeToolLabel ?? activeToolId}${pendingAnchors > 0 ? ` · ${pendingAnchors}` : ''}`}
            <button type="button" data-drawing-cancel-tool="" aria-label="Cancel active drawing tool" className={ICON_BUTTON} onClick={onCancelTool}>×</button>
          </span>
        )}
        <button type="button" data-drawing-reset="" aria-label="Clear drawings" className={ICON_BUTTON} onClick={onReset}>Reset</button>
        {statusLabel && (
          <span data-drawing-status-label={status} title={statusMessage} className="inline-flex shrink-0 items-center gap-0.5 text-muted-foreground">
            <span aria-hidden="true" className={`inline-block size-1.5 rounded-full ${DRAWING_STATUS_DOT[status] ?? 'bg-muted-foreground'}`} />{statusLabel}
          </span>
        )}
        {persistedCount !== undefined && <span data-drawing-persisted="" className="shrink-0 text-muted-foreground">{`Saved ${persistedCount}`}</span>}
        {statusMessage && <span data-drawing-message="" className="min-w-0 truncate text-muted-foreground" title={statusMessage}>{statusMessage}</span>}
      </div>
      {items.length === 0
        ? <span data-drawing-empty="" className="text-muted-foreground">{activeToolId !== '' ? 'Click the chart to place anchors.' : 'No drawings yet.'}</span>
        : items.map((item) => (
          <div key={item.id} data-chart-drawing={item.id} data-drawing-selected={item.selected ? 'true' : 'false'} className="flex min-w-0 flex-col gap-0.5">
            <div className="flex min-w-0 items-center gap-1">
              <button type="button" data-drawing-select={item.id} aria-label={`Select ${item.label}`} aria-pressed={item.selected} title={item.label} className={`min-w-0 truncate rounded-sm px-1 text-left ${item.selected ? 'bg-muted text-foreground' : 'text-popover-foreground hover:bg-muted'}`} onClick={() => onSelect(item.id)}>{item.label}</button>
              <label className="flex shrink-0 items-center gap-0.5"><input type="checkbox" data-drawing-visible="" aria-label={`Show ${item.label}`} checked={item.visible} onChange={(event) => onToggle(item.id, event.target.checked)} className="size-2.5 accent-primary" /><span className="sr-only">Visible</span></label>
              <label className="flex shrink-0 items-center gap-0.5"><input type="checkbox" data-drawing-locked="" aria-label={`Lock ${item.label}`} checked={item.locked} onChange={(event) => onLock(item.id, event.target.checked)} className="size-2.5 accent-primary" /><span className="sr-only">Locked</span></label>
              <button type="button" data-drawing-delete="" aria-label={`Delete ${item.label}`} className={ICON_BUTTON} onClick={() => onDelete(item.id)}>×</button>
            </div>
            {item.controls.length > 0 && (
              <div data-drawing-settings={item.id} className="flex flex-wrap items-center gap-1 pl-3">
                {item.controls.map((control) => <DrawingSettingField key={control.key} item={item} control={control} onSetting={onSetting} />)}
              </div>
            )}
          </div>
        ))}
    </aside>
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
            {item.source && <span data-layer-source="" title={item.source} className="min-w-0 max-w-[16rem] truncate text-muted-foreground">{item.source}</span>}
            {item.sourceSelect && (
              <label className="inline-flex shrink-0 items-center gap-0.5" title={item.sourceSelect.label ?? 'Layer source'}>
                <span className="sr-only">{item.sourceSelect.label ?? 'Layer source'}</span>
                <select data-layer-source-select="" aria-label={`${item.label} source`} value={item.sourceSelect.value} disabled={item.sourceSelect.disabled} className={FIELD_CLASS} onChange={(event) => item.sourceSelect?.onChange(event.target.value)}>
                  {item.sourceSelect.options.map((option) => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
                </select>
              </label>
            )}
            {item.statusLabel && (
              <span data-layer-status={item.status ?? 'empty'} title={item.statusMessage} className="inline-flex shrink-0 items-center gap-0.5 text-muted-foreground">
                <span aria-hidden="true" className={`inline-block size-1.5 rounded-full ${STATUS_DOT[item.status ?? ''] ?? 'bg-muted-foreground'}`} />{item.statusLabel}
              </span>
            )}
            {item.statusMessage && <span data-layer-message="" title={item.statusMessage} className="min-w-0 max-w-[18rem] truncate text-muted-foreground">{item.statusMessage}</span>}
            {item.statusDetail && <span data-layer-detail="" title={item.statusDetail} className="min-w-0 max-w-[18rem] truncate text-muted-foreground">{item.statusDetail}</span>}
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
