import { useState } from 'react'
import { LINE_WIDTHS, THEMES, type AppearanceOverrides, type LineWidth, type ThemeId } from '../../workspace/appearance/index.ts'
import { appearanceController, useAppearanceState, type AppearanceController } from './appearanceController.ts'

/** Option for a Tool or Widget target of a scoped appearance override. */
export interface AppearanceChoice { readonly id: string; readonly label: string }
export interface AppearanceControlsProps { readonly tools?: readonly AppearanceChoice[]; readonly widgets?: readonly AppearanceChoice[]; readonly controller?: AppearanceController }

const COLOR_FIELDS = [['candleUpColor', 'Candle up'], ['candleDownColor', 'Candle down'], ['indicatorColor', 'Indicator']] as const
const INPUT_CLASS = 'h-5 w-7 shrink-0 rounded-sm border border-input bg-secondary p-0'
const SELECT_CLASS = 'h-6 max-w-full min-w-0 rounded-sm border border-input bg-secondary px-1 text-[0.65rem] text-secondary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40'
const CLEAR_CLASS = 'inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const FIELD_SET_CLASS = 'flex flex-col gap-1.5 rounded-md border border-border bg-card p-2 text-card-foreground'
type Scope = 'global' | 'tool' | 'widget'

function updateOverride(current: AppearanceOverrides, key: keyof AppearanceOverrides, value: string | number | undefined): AppearanceOverrides {
  const next: Record<string, unknown> = { ...current }
  if (value === undefined) delete next[key]; else next[key] = value
  return next as AppearanceOverrides
}
const activeChoice = (choices: readonly AppearanceChoice[], selected: string): string => choices.some((choice) => choice.id === selected) ? selected : choices[0]?.id ?? ''

function OverrideEditor({ scope, value, onChange, disabled }: { scope: Scope; value: AppearanceOverrides; onChange: (next: AppearanceOverrides) => void; disabled?: boolean }) {
  return (
    <div data-appearance-editor={scope} className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      {COLOR_FIELDS.map(([key, label]) => {
        const color = value[key]
        return (
          <span key={key} className="inline-flex items-center gap-1 text-muted-foreground">
            <label className="inline-flex items-center gap-1"><input type="color" aria-label={`${scope} ${label} color`} data-appearance-field={key} data-appearance-active={color ? 'true' : 'false'} disabled={disabled} value={color ?? '#808080'} onChange={(event) => onChange(updateOverride(value, key, event.target.value))} className={INPUT_CLASS} />{label}</label>
            {color && <button type="button" aria-label={`Clear ${scope} ${label} override`} data-appearance-clear={key} disabled={disabled} onClick={() => onChange(updateOverride(value, key, undefined))} className={CLEAR_CLASS}>×</button>}
          </span>
        )
      })}
      <span className="inline-flex items-center gap-1 text-muted-foreground">
        <label className="inline-flex items-center gap-1">Line width<select aria-label={`${scope} indicator line width`} data-appearance-field="indicatorLineWidth" data-appearance-active={value.indicatorLineWidth === undefined ? 'false' : 'true'} disabled={disabled} value={value.indicatorLineWidth ?? ''} onChange={(event) => onChange(updateOverride(value, 'indicatorLineWidth', event.target.value === '' ? undefined : Number(event.target.value) as LineWidth))} className={SELECT_CLASS}><option value="">Inherit</option>{LINE_WIDTHS.map((width) => <option key={width} value={width}>{`${width}px`}</option>)}</select></label>
        {value.indicatorLineWidth !== undefined && <button type="button" aria-label={`Clear ${scope} line width override`} data-appearance-clear="indicatorLineWidth" disabled={disabled} onClick={() => onChange(updateOverride(value, 'indicatorLineWidth', undefined))} className={CLEAR_CLASS}>×</button>}
      </span>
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
    <section aria-label="Appearance" data-appearance-controls="" className="flex flex-col gap-2 rounded-lg bg-card p-2 text-xs/relaxed text-card-foreground ring-1 ring-foreground/10">
      <fieldset data-appearance-scope="global" className={FIELD_SET_CLASS}>
        <legend className="px-1 text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">Global</legend>
        <label className="flex items-center gap-2 text-muted-foreground">Theme<select aria-label="Theme" data-appearance-theme="" value={state.theme} onChange={(event) => controller.setTheme(event.target.value as ThemeId)} className={SELECT_CLASS}>{THEMES.map((theme) => <option key={theme.id} value={theme.id}>{theme.label}</option>)}</select></label>
        <OverrideEditor scope="global" value={state.global} onChange={(next) => controller.setGlobal(next)} />
      </fieldset>
      <fieldset data-appearance-scope="tool" className={FIELD_SET_CLASS}>
        <legend className="px-1 text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">Tool override</legend>
        <select aria-label="Tool for appearance override" data-appearance-target="tool" value={toolId} disabled={tools.length === 0} onChange={(event) => setToolSelected(event.target.value)} className={SELECT_CLASS}>
          {tools.length === 0 ? <option value="">No tools available</option> : tools.map((tool) => <option key={tool.id} value={tool.id}>{tool.label}</option>)}
        </select>
        <OverrideEditor scope="tool" value={state.tools[toolId] ?? {}} disabled={!toolId} onChange={(next) => { if (toolId) controller.setTool(toolId, next) }} />
      </fieldset>
      <fieldset data-appearance-scope="widget" className={FIELD_SET_CLASS}>
        <legend className="px-1 text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">Widget override</legend>
        <select aria-label="Widget for appearance override" data-appearance-target="widget" value={widgetId} disabled={widgets.length === 0} onChange={(event) => setWidgetSelected(event.target.value)} className={SELECT_CLASS}>
          {widgets.length === 0 ? <option value="">No widgets available</option> : widgets.map((widget) => <option key={widget.id} value={widget.id}>{widget.label}</option>)}
        </select>
        <OverrideEditor scope="widget" value={state.widgets[widgetId] ?? {}} disabled={!widgetId} onChange={(next) => { if (widgetId) controller.setWidget(widgetId, next) }} />
      </fieldset>
    </section>
  )
}
