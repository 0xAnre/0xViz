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
export interface LayerSurfaceItem { readonly id: string; readonly label: string; readonly placement: 'overlay' | 'pane'; readonly visible: boolean; readonly paneOrder?: number; readonly seriesCount: number }
export interface LayerSurfaceProps { readonly items: readonly LayerSurfaceItem[]; readonly onToggle: (id: string, visible: boolean) => void; readonly onMove: (id: string, direction: 'up' | 'down') => void; readonly onRemove: (id: string) => void }
const ICON_BUTTON = 'inline-flex size-3 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
/** Generic attachment surface listing chart layers with visibility, pane order and removal controls. */
export function LayerSurface({ items, onToggle, onMove, onRemove }: LayerSurfaceProps) {
  if (items.length === 0) return null
  return (
    <aside aria-label="Chart layers" data-chart-layers="" className="absolute left-1 top-1 z-10 flex max-w-[75%] flex-col gap-0.5 rounded-sm border border-border bg-popover/90 p-1 text-[0.6rem] leading-tight text-popover-foreground shadow-sm backdrop-blur">
      {items.map((item) => (
        <div key={item.id} data-chart-layer={item.id} data-layer-placement={item.placement} data-layer-series={item.seriesCount} className="flex min-w-0 items-center gap-1">
          <label className="flex min-w-0 items-center gap-1">
            <input type="checkbox" data-layer-visible="" aria-label={`Show ${item.label}`} checked={item.visible} onChange={(event) => onToggle(item.id, event.target.checked)} className="size-2.5 accent-primary" />
            <span className="truncate" title={item.label}>{item.label}</span>
          </label>
          <span className="shrink-0 rounded-sm bg-muted px-1 text-muted-foreground">{item.placement === 'overlay' ? 'Overlay' : item.paneOrder === undefined ? 'Pane' : `Pane ${item.paneOrder}`}</span>
          {item.placement === 'pane' && (<>
            <button type="button" data-layer-move="up" aria-label={`Move ${item.label} up`} className={ICON_BUTTON} onClick={() => onMove(item.id, 'up')}>↑</button>
            <button type="button" data-layer-move="down" aria-label={`Move ${item.label} down`} className={ICON_BUTTON} onClick={() => onMove(item.id, 'down')}>↓</button>
          </>)}
          <button type="button" data-layer-remove="" aria-label={`Remove ${item.label}`} className={ICON_BUTTON} onClick={() => onRemove(item.id)}>×</button>
        </div>
      ))}
    </aside>
  )
}
