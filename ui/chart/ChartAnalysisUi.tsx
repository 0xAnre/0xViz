import { ChevronDownIcon, WalletMinimalIcon } from 'lucide-react'
import { Fragment, type ReactNode } from 'react'
import type { AnalysisSettings, IndicatorParameterDefinition } from '../../contracts/index.ts'
import { cn } from '../utils'
import { Button } from '../primitives/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '../primitives/dropdown-menu'
import { HEADER_CONTROL_TRIGGER_CLASS } from '../primitives/header-select'
import { Popover, PopoverContent, PopoverTrigger } from '../primitives/popover'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../primitives/tooltip'
/** F0 tooltip provider for the chart header controls so they also render outside the app-level provider (for example SSR). */
export function ChartControlProvider({ children }: { readonly children: ReactNode }) {
  return <TooltipProvider delayDuration={0}>{children}</TooltipProvider>
}
export interface ChartMenuOption { readonly id: string; readonly label: string; readonly disabled?: boolean; readonly reason?: string; readonly group?: string }
export interface ChartMenuProps { readonly name: string; readonly label: string; readonly value: string; readonly placeholder?: string; readonly options: readonly ChartMenuOption[]; readonly disabled?: boolean; readonly disabledReason?: string; readonly className?: string; readonly compactLabel?: string; readonly icon?: ReactNode; readonly onChange: (id: string) => void }
const MENU_TRIGGER_CLASS = `${HEADER_CONTROL_TRIGGER_CLASS} flex cursor-pointer items-center justify-between gap-1 whitespace-nowrap px-1.5 font-normal outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50`
/** Icon menus collapse to 24px triggers inside narrow chart cards and widen to the 0xDeck label row when the card is expanded. */
const ICON_TRIGGER_CLASS = 'w-6 justify-center px-0 @min-[31.5rem]:justify-between @min-[31.5rem]:px-1.5'
/** Generic compact 24px chart Header menu built on the F0 dropdown/tooltip primitives: visible from blank charts, disabled until data/features exist. */
export function ChartMenu({ name, label, value, placeholder, options, disabled, disabledReason, className, compactLabel, icon, onChange }: ChartMenuProps) {
  const selected = options.find((option) => option.id === value)
  const fullText = selected?.label ?? placeholder ?? label
  const text = compactLabel ?? fullText
  const hint = disabled ? (disabledReason ?? `${label} is unavailable.`) : fullText
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <button type="button" data-chart-menu={name} aria-label={label} title={hint} disabled={disabled} className={cn(MENU_TRIGGER_CLASS, icon && ICON_TRIGGER_CLASS, className)} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
              {icon && <span aria-hidden="true" className="flex shrink-0 items-center @min-[31.5rem]:hidden">{icon}</span>}
              <span className={cn('min-w-0 truncate', icon && 'hidden @min-[31.5rem]:inline')}>{text}</span>
              <ChevronDownIcon aria-hidden="true" className={cn('size-3.5 shrink-0 text-muted-foreground', icon && 'hidden @min-[31.5rem]:block')} />
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{hint}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" side="bottom" sideOffset={4} className="z-[200] max-h-64 min-w-44 overflow-y-auto">
        <DropdownMenuItem disabled={value === ''} title={placeholder ?? label} onSelect={() => onChange('')}>
          <span className="truncate text-muted-foreground">{placeholder ?? label}</span>
        </DropdownMenuItem>
        {options.length === 0
          ? <DropdownMenuItem disabled>{`No ${label.toLowerCase()} available yet`}</DropdownMenuItem>
          : options.map((option, index) => (
            <Fragment key={option.id}>
              {option.group && option.group !== options[index - 1]?.group && <DropdownMenuLabel className="px-2 py-1 text-[0.625rem] uppercase tracking-wide">{option.group}</DropdownMenuLabel>}
              <DropdownMenuItem disabled={option.disabled} title={option.reason ?? option.label} data-chart-menu-option={option.id} data-chart-menu-selected={option.id === value ? 'true' : 'false'} onSelect={() => onChange(option.id)}>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{option.label}</span>
                  {option.disabled && option.reason && <span className="max-w-56 truncate text-muted-foreground">{option.reason}</span>}
                </span>
              </DropdownMenuItem>
            </Fragment>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
export interface ChartWalletControlProps { readonly label: string; readonly children: ReactNode }
/** Compact 24px chart-local wallet trigger (0xDeck PositionWalletControl): the picker form stays out of the plot until opened. */
export function ChartWalletControl({ label, children }: ChartWalletControlProps) {
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" size="icon-sm" aria-label={label} title={label} data-chart-wallet-trigger="" className="cursor-pointer" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
              <WalletMinimalIcon aria-hidden="true" />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" side="bottom" sideOffset={4} className="w-72 gap-0 p-0 ring-0" data-chart-wallet-popover="">{children}</PopoverContent>
    </Popover>
  )
}
export interface LayerSourceOption { readonly value: string; readonly label: string; readonly disabled?: boolean }
export interface LayerSourceSelect { readonly label?: string; readonly value: string; readonly options: readonly LayerSourceOption[]; readonly onChange: (value: string) => void; readonly disabled?: boolean }
export interface LayerSurfaceItem { readonly id: string; readonly label: string; readonly placement: 'overlay' | 'pane'; readonly visible: boolean; readonly paneOrder?: number; readonly seriesCount: number; readonly status?: string; readonly statusLabel?: string; readonly statusMessage?: string; readonly statusDetail?: string; readonly source?: string; readonly sourceSelect?: LayerSourceSelect; readonly parameters?: readonly IndicatorParameterDefinition[]; readonly settings?: AnalysisSettings }
export interface LayerSurfaceProps { readonly items: readonly LayerSurfaceItem[]; readonly onToggle: (id: string, visible: boolean) => void; readonly onMove: (id: string, direction: 'up' | 'down') => void; readonly onRemove: (id: string) => void; readonly onSetting?: (id: string, key: string, value: string | number | boolean) => void }
const HUD_CLASS = 'flex flex-col gap-1 overflow-auto rounded-lg bg-popover p-1.5 text-xs/relaxed text-popover-foreground shadow-md ring-1 ring-foreground/10'
const ICON_BUTTON = 'inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const FIELD_CLASS = 'h-6 min-w-0 rounded-md border border-input bg-input/20 px-1.5 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30'
const STATUS_DOT: Readonly<Record<string, string>> = { live: 'bg-up', loading: 'bg-chart-2', error: 'bg-down', malformed: 'bg-down', unavailable: 'bg-chart-2', idle: 'bg-muted-foreground' }
function LayerParameterControl({ layer, parameter, value, onSetting }: { layer: LayerSurfaceItem; parameter: IndicatorParameterDefinition; value: string | number | boolean | undefined; onSetting: (id: string, key: string, value: string | number | boolean) => void }) {
  const current = value ?? parameter.defaultValue, update = (next: string | number | boolean) => onSetting(layer.id, parameter.key, next)
  if (parameter.type === 'number') return (
    <label className="inline-flex items-center gap-1" title={`${layer.label} ${parameter.label}`}>
      <span className="sr-only">{parameter.label}</span>
      <input type="number" data-layer-setting={parameter.key} aria-label={`${layer.label} ${parameter.label}`} value={typeof current === 'number' ? current : ''} min={parameter.min} max={parameter.max} step="any" className={`${FIELD_CLASS} w-16`} onChange={(event) => { const parsed = Number(event.target.value); if (event.target.value !== '' && Number.isFinite(parsed)) update(parsed) }} />
    </label>
  )
  if (parameter.type === 'boolean') return (
    <label className="inline-flex items-center gap-1" title={`${layer.label} ${parameter.label}`}>
      <input type="checkbox" data-layer-setting={parameter.key} aria-label={`${layer.label} ${parameter.label}`} checked={Boolean(current)} className="size-3 accent-primary" onChange={(event) => update(event.target.checked)} />
      <span>{parameter.label}</span>
    </label>
  )
  return (
    <label className="inline-flex items-center gap-1" title={`${layer.label} ${parameter.label}`}>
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
    <label className="inline-flex items-center gap-1" title={`${item.label} ${label}`}>
      <input type="checkbox" data-drawing-setting={control.key} aria-label={`${item.label} ${label}`} checked={Boolean(control.value)} className="size-3 accent-primary" onChange={(event) => onSetting(item.id, control.key, event.target.checked)} />
      <span>{label}</span>
    </label>
  )
  if (control.kind === 'number') return (
    <label className="inline-flex items-center gap-1" title={`${item.label} ${label}`}>
      <span className="sr-only">{label}</span>
      <input type="number" data-drawing-setting={control.key} aria-label={`${item.label} ${label}`} value={typeof control.value === 'number' ? control.value : ''} min={control.min} max={control.max} step={control.step !== undefined ? String(control.step) : 'any'} className={`${FIELD_CLASS} w-16`} onChange={(event) => { const parsed = Number(event.target.value); if (event.target.value !== '' && Number.isFinite(parsed)) onSetting(item.id, control.key, parsed) }} />
    </label>
  )
  return (
    <label className="inline-flex items-center gap-1" title={`${item.label} ${label}`}>
      <span className="sr-only">{label}</span>
      <select data-drawing-setting={control.key} aria-label={`${item.label} ${label}`} value={String(control.value)} className={FIELD_CLASS} onChange={(event) => { const option = control.options?.find((candidate) => String(candidate.value) === event.target.value); if (option) onSetting(item.id, control.key, option.value) }}>
        {(control.options ?? []).map((option) => <option key={String(option.value)} value={String(option.value)}>{option.label}</option>)}
      </select>
    </label>
  )
}
/** Generic per-chart drawing surface: active tool, created drawings, selection, visibility, lock, settings, delete and reset. Hidden whenever there are no drawings, no active tool/pending anchors and no error, even if a reset left a status message, so it never covers the plot. */
export function DrawingSurface({ items, activeToolId, activeToolLabel, pendingAnchors = 0, status = 'idle', statusLabel, statusMessage, persistedCount, onSelect, onToggle, onLock, onSetting, onDelete, onCancelTool, onReset }: DrawingSurfaceProps) {
  if (items.length === 0 && activeToolId === '' && pendingAnchors === 0 && status !== 'error') return null
  return (
    <aside aria-label="Chart drawings" data-chart-drawings="" data-drawing-active-tool={activeToolId} data-drawing-status={status} className={`absolute bottom-1 left-1 z-10 max-h-[40%] max-w-[min(26rem,70%)] ${HUD_CLASS}`}>
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <span className="shrink-0 font-medium">Drawings</span>
        {activeToolId !== '' && (
          <span data-drawing-tool-active="" className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 text-muted-foreground">
            {`Active: ${activeToolLabel ?? activeToolId}${pendingAnchors > 0 ? ` · ${pendingAnchors}` : ''}`}
            <button type="button" data-drawing-cancel-tool="" aria-label="Cancel active drawing tool" className={ICON_BUTTON} onClick={onCancelTool}>×</button>
          </span>
        )}
        <button type="button" data-drawing-reset="" aria-label="Clear drawings" className={ICON_BUTTON} onClick={onReset}>Reset</button>
        {statusLabel && (
          <span data-drawing-status-label={status} title={statusMessage} className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
            <span aria-hidden="true" className={`inline-block size-1.5 rounded-full ${DRAWING_STATUS_DOT[status] ?? 'bg-muted-foreground'}`} />{statusLabel}
          </span>
        )}
        {persistedCount !== undefined && <span data-drawing-persisted="" className="shrink-0 text-muted-foreground">{`Saved ${persistedCount}`}</span>}
        {statusMessage && <span data-drawing-message="" className="min-w-0 truncate text-muted-foreground" title={statusMessage}>{statusMessage}</span>}
      </div>
      {items.length === 0
        ? <span data-drawing-empty="" className="text-muted-foreground">{activeToolId !== '' ? 'Click the chart to place anchors.' : 'No drawings yet.'}</span>
        : items.map((item) => (
          <div key={item.id} data-chart-drawing={item.id} data-drawing-selected={item.selected ? 'true' : 'false'} className="flex min-w-0 flex-col gap-1">
            <div className="flex min-w-0 items-center gap-1">
              <button type="button" data-drawing-select={item.id} aria-label={`Select ${item.label}`} aria-pressed={item.selected} title={item.label} className={`min-w-0 cursor-pointer truncate rounded-md px-1.5 text-left ${item.selected ? 'bg-muted text-foreground' : 'text-popover-foreground hover:bg-muted'}`} onClick={() => onSelect(item.id)}>{item.label}</button>
              <label className="flex shrink-0 items-center gap-1"><input type="checkbox" data-drawing-visible="" aria-label={`Show ${item.label}`} checked={item.visible} onChange={(event) => onToggle(item.id, event.target.checked)} className="size-3 accent-primary" /><span className="sr-only">Visible</span></label>
              <label className="flex shrink-0 items-center gap-1"><input type="checkbox" data-drawing-locked="" aria-label={`Lock ${item.label}`} checked={item.locked} onChange={(event) => onLock(item.id, event.target.checked)} className="size-3 accent-primary" /><span className="sr-only">Locked</span></label>
              <button type="button" data-drawing-delete="" aria-label={`Delete ${item.label}`} className={ICON_BUTTON} onClick={() => onDelete(item.id)}>×</button>
            </div>
            {item.controls.length > 0 && (
              <div data-drawing-settings={item.id} className="flex flex-wrap items-center gap-1.5 pl-3">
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
    <aside aria-label="Chart layers" data-chart-layers="" className={`absolute left-1 top-1 z-10 max-h-[45%] max-w-[min(34rem,75%)] ${HUD_CLASS}`}>
      {items.map((item) => (
        <div key={item.id} data-chart-layer={item.id} data-layer-placement={item.placement} data-layer-series={item.seriesCount} className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-1">
            <label className="flex min-w-0 items-center gap-1">
              <input type="checkbox" data-layer-visible="" aria-label={`Show ${item.label}`} checked={item.visible} onChange={(event) => onToggle(item.id, event.target.checked)} className="size-3 accent-primary" />
              <span className="truncate" title={item.label}>{item.label}</span>
            </label>
            <span className="shrink-0 rounded-md bg-muted px-1.5 text-muted-foreground">{item.placement === 'overlay' ? 'Overlay' : item.paneOrder === undefined ? 'Pane' : `Pane ${item.paneOrder}`}</span>
            {item.source && <span data-layer-source="" title={item.source} className="min-w-0 max-w-[16rem] truncate text-muted-foreground">{item.source}</span>}
            {item.sourceSelect && (
              <label className="inline-flex shrink-0 items-center gap-1" title={item.sourceSelect.label ?? 'Layer source'}>
                <span className="sr-only">{item.sourceSelect.label ?? 'Layer source'}</span>
                <select data-layer-source-select="" aria-label={`${item.label} source`} value={item.sourceSelect.value} disabled={item.sourceSelect.disabled} className={FIELD_CLASS} onChange={(event) => item.sourceSelect?.onChange(event.target.value)}>
                  {item.sourceSelect.options.map((option) => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
                </select>
              </label>
            )}
            {item.statusLabel && (
              <span data-layer-status={item.status ?? 'empty'} title={item.statusMessage} className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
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
            <div data-layer-settings={item.id} className="flex flex-wrap items-center gap-1.5 pl-3">
              {item.parameters.map((parameter) => <LayerParameterControl key={parameter.key} layer={item} parameter={parameter} value={item.settings?.[parameter.key]} onSetting={onSetting} />)}
            </div>
          )}
        </div>
      ))}
    </aside>
  )
}
