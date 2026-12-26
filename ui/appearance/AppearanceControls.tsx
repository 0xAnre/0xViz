import { XIcon } from 'lucide-react'
import { useState } from 'react'
import { LINE_WIDTHS, THEMES, type AppearanceOverrides, type LineWidth, type ThemeId } from '../../workspace/appearance/index.ts'
import { Button } from '@/ui/primitives/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/primitives/dialog'
import { FieldLegend, FieldSet } from '@/ui/primitives/field'
import { HeaderSelect } from '@/ui/primitives/header-select'
import { Input } from '@/ui/primitives/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/primitives/popover'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/ui/primitives/tooltip'
import { appearanceController, useAppearanceState, type AppearanceController } from './appearanceController.ts'

/** Option for a Tool or Widget target of a scoped appearance override. */
export interface AppearanceChoice { readonly id: string; readonly label: string }
export interface AppearanceControlsProps { readonly tools?: readonly AppearanceChoice[]; readonly widgets?: readonly AppearanceChoice[]; readonly controller?: AppearanceController }
export interface AppearanceDialogProps extends AppearanceControlsProps { readonly open: boolean; readonly onOpenChange: (open: boolean) => void; readonly returnFocusId?: string }

const COLOR_FIELDS = [['candleUpColor', 'Candle up'], ['candleDownColor', 'Candle down'], ['indicatorColor', 'Indicator']] as const
const PALETTE = ['#ffffff', '#d4d4d4', '#808080', '#000000', '#f7525f', '#ff8a3d', '#ffc53d', '#4cd07d', '#2bb6a3', '#29b5e8', '#3b82f6', '#8b5cf6', '#a855f7', '#ec4899'] as const
const FIELD_SET_CLASS = 'gap-2 rounded-md border border-border p-2'
const LEGEND_CLASS = 'mb-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground'
type Scope = 'global' | 'tool' | 'widget'

function updateOverride(current: AppearanceOverrides, key: keyof AppearanceOverrides, value: string | number | undefined): AppearanceOverrides {
  const next: Record<string, unknown> = { ...current }
  if (value === undefined) delete next[key]; else next[key] = value
  return next as AppearanceOverrides
}
const activeChoice = (choices: readonly AppearanceChoice[], selected: string): string => choices.some((choice) => choice.id === selected) ? selected : choices[0]?.id ?? ''
const parseHex = (raw: string): string | undefined => { const value = raw.trim().replace(/^#/, ''); return /^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? `#${value.toLowerCase()}` : undefined }

function ClearButton({ scope, label, fieldKey, disabled, onClick }: { scope: Scope; label: string; fieldKey: string; disabled?: boolean; onClick: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Clear ${scope} ${label} override`} data-appearance-clear={fieldKey} disabled={disabled} onClick={onClick}><XIcon aria-hidden="true" /></Button>
      </TooltipTrigger>
      <TooltipContent>Clear {scope} {label} override</TooltipContent>
    </Tooltip>
  )
}

function ColorField({ scope, fieldKey, label, color, disabled, onChange }: { scope: Scope; fieldKey: string; label: string; color: string | undefined; disabled?: boolean; onChange: (value: string | undefined) => void }) {
  const [custom, setCustom] = useState('')
  const commit = (raw: string) => { const next = parseHex(raw); if (next) onChange(next); setCustom('') }
  return (
    <div data-appearance-field={fieldKey} data-appearance-active={color ? 'true' : 'false'} className="inline-flex items-center gap-1 text-muted-foreground">
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="icon-sm" aria-label={`${scope} ${label} color`} disabled={disabled} className="p-0">
            <span aria-hidden="true" className={`block size-4 rounded-[2px] border border-border${color ? '' : ' bg-muted'}`} style={color ? { backgroundColor: color } : undefined} />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-56 gap-2 p-2">
          <div role="group" aria-label={`${label} color palette`} className="grid grid-cols-7 gap-1">
            {PALETTE.map((hex) => <Button key={hex} type="button" variant="outline" size="icon-sm" aria-label={`${label} ${hex}`} aria-pressed={color === hex} className={`p-0${color === hex ? ' ring-2 ring-ring ring-offset-1 ring-offset-popover' : ''}`} style={{ backgroundColor: hex }} onClick={() => onChange(hex)} />)}
          </div>
          <Input aria-label={`${scope} ${label} custom hex`} className="h-6 font-mono text-xs" placeholder="#RRGGBB" value={custom} disabled={disabled} onChange={(event) => setCustom(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); commit(custom) } }} onBlur={() => { if (custom) commit(custom) }} />
        </PopoverContent>
      </Popover>
      <span>{label}</span>
      {color && <ClearButton scope={scope} label={label} fieldKey={fieldKey} disabled={disabled} onClick={() => onChange(undefined)} />}
    </div>
  )
}

function OverrideEditor({ scope, value, onChange, disabled }: { scope: Scope; value: AppearanceOverrides; onChange: (next: AppearanceOverrides) => void; disabled?: boolean }) {
  return (
    <div data-appearance-editor={scope} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      {COLOR_FIELDS.map(([key, label]) => <ColorField key={key} scope={scope} fieldKey={key} label={label} color={value[key]} disabled={disabled} onChange={(next) => onChange(updateOverride(value, key, next))} />)}
      <div data-appearance-field="indicatorLineWidth" data-appearance-active={value.indicatorLineWidth === undefined ? 'false' : 'true'} className="inline-flex items-center gap-1 text-muted-foreground">
        <span>Line width</span>
        <HeaderSelect id={`${scope}-indicator-line-width`} aria-label={`${scope} indicator line width`} value={value.indicatorLineWidth === undefined ? 'inherit' : String(value.indicatorLineWidth)} placeholder="Line width" disabled={disabled} options={[{ value: 'inherit', label: 'Inherit' }, ...LINE_WIDTHS.map((width) => ({ value: String(width), label: `${width}px` }))]} onValueChange={(next) => onChange(updateOverride(value, 'indicatorLineWidth', next === 'inherit' ? undefined : Number(next) as LineWidth))} className="w-[6.25rem]" />
        {value.indicatorLineWidth !== undefined && <ClearButton scope={scope} label="line width" fieldKey="indicatorLineWidth" disabled={disabled} onClick={() => onChange(updateOverride(value, 'indicatorLineWidth', undefined))} />}
      </div>
    </div>
  )
}

/** Global → Tool → Widget appearance controls; explicit overrides survive theme switches. */
export function AppearanceControls({ tools = [], widgets = [], controller = appearanceController }: AppearanceControlsProps) {
  const state = useAppearanceState(controller)
  const [toolSelected, setToolSelected] = useState('')
  const [widgetSelected, setWidgetSelected] = useState('')
  const toolId = activeChoice(tools, toolSelected), widgetId = activeChoice(widgets, widgetSelected)
  return (
    <TooltipProvider delayDuration={0}>
      <section aria-label="Appearance" data-appearance-controls="" className="flex flex-col gap-2 text-xs/relaxed text-card-foreground">
        <FieldSet data-appearance-scope="global" className={FIELD_SET_CLASS}>
          <FieldLegend variant="label" className={LEGEND_CLASS}>Global</FieldLegend>
          <div data-appearance-theme="" className="flex items-center justify-between gap-2 text-muted-foreground"><span>Theme</span><HeaderSelect id="appearance-theme" aria-label="Theme" value={state.theme} placeholder="Theme" options={THEMES.map((theme) => ({ value: theme.id, label: theme.label }))} onValueChange={(next) => controller.setTheme(next as ThemeId)} className="w-[9rem]" /></div>
          <OverrideEditor scope="global" value={state.global} onChange={(next) => controller.setGlobal(next)} />
        </FieldSet>
        <FieldSet data-appearance-scope="tool" className={FIELD_SET_CLASS}>
          <FieldLegend variant="label" className={LEGEND_CLASS}>Tool override</FieldLegend>
          <div data-appearance-target="tool" className="flex items-center gap-2 text-muted-foreground"><HeaderSelect id="appearance-target-tool" aria-label="Tool for appearance override" value={toolId} placeholder={tools.length === 0 ? 'No tools available' : 'Select tool'} disabled={tools.length === 0} options={tools.map((tool) => ({ value: tool.id, label: tool.label }))} onValueChange={setToolSelected} className="w-full" /></div>
          <OverrideEditor scope="tool" value={state.tools[toolId] ?? {}} disabled={!toolId} onChange={(next) => { if (toolId) controller.setTool(toolId, next) }} />
        </FieldSet>
        <FieldSet data-appearance-scope="widget" className={FIELD_SET_CLASS}>
          <FieldLegend variant="label" className={LEGEND_CLASS}>Widget override</FieldLegend>
          <div data-appearance-target="widget" className="flex items-center gap-2 text-muted-foreground"><HeaderSelect id="appearance-target-widget" aria-label="Widget for appearance override" value={widgetId} placeholder={widgets.length === 0 ? 'No widgets available' : 'Select widget'} disabled={widgets.length === 0} options={widgets.map((widget) => ({ value: widget.id, label: widget.label }))} onValueChange={setWidgetSelected} className="w-full" /></div>
          <OverrideEditor scope="widget" value={state.widgets[widgetId] ?? {}} disabled={!widgetId} onChange={(next) => { if (widgetId) controller.setWidget(widgetId, next) }} />
        </FieldSet>
      </section>
    </TooltipProvider>
  )
}

/** 0xDeck-style centered appearance dialog: viewport-bounded panel with a scrolling body. */
export function AppearanceDialog({ open, onOpenChange, tools, widgets, controller, returnFocusId }: AppearanceDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-appearance-dialog=""
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-3 overflow-hidden sm:max-w-lg"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (returnFocusId) document.getElementById(returnFocusId)?.focus()
        }}
      >
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle>Appearance</DialogTitle>
          <DialogDescription>Theme and Global, Tool and Widget overrides for the active workspace.</DialogDescription>
        </DialogHeader>
        <div data-appearance-dialog-body="" className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain pr-1">
          {open ? <AppearanceControls tools={tools} widgets={widgets} controller={controller} /> : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
