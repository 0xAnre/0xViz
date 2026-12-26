import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { Tool, ToolMetadata, ToolViewProps } from '../../contracts/index.ts'
import type { ModuleRegistry } from '../../app/registry.ts'
import { moduleRegistry } from '../../app/modules.ts'
import { createBinanceUsdmConnector } from '../../connectors/binance/connector.ts'
import { useWidgetRuntime, type WidgetRuntimePatch } from '../../container/widgetRuntime.ts'
import { createLiquidationsEngine, type LiquidationsEngine } from '../../engine/index.ts'
import { LiquidationsTable } from '../../ui/liquidations-table/LiquidationsTable.tsx'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/primitives/select.tsx'
import type { WidgetConfig } from '../../workspace/core/model.ts'
import {
  EMPTY_LIQUIDATIONS_TABLE_SELECTION, EMPTY_LIQUIDATIONS_TABLE_STATE, LIQUIDATIONS_TABLE_AUTHOR, LIQUIDATIONS_TABLE_ID, LIQUIDATIONS_TABLE_MENU_REASONS,
  LIQUIDATIONS_TABLE_METADATA, LIQUIDATIONS_TABLE_NAME, LIQUIDATIONS_TABLE_STATUS_LABELS, LIQUIDATIONS_TABLE_STATUS_MESSAGES, LIQUIDATIONS_TABLE_SUPPORTED_DATA,
  LIQUIDATIONS_TABLE_VALUE_LABEL, LIQUIDATIONS_TABLE_VERSION, LOADING_LIQUIDATIONS_TABLE_STATE, applyLiquidationsTableSelection, createLiquidationsTableDelivery,
  liquidationsTableConnectorOptions, liquidationsTableDataTypeOptions, liquidationsTableInstrumentOptions, liquidationsTableMenuAvailability,
  liquidationsTableRequestKey, liquidationsTableSelectionRequest, liquidationsTableValueOptions, toLiquidationsTableRows,
  type LiquidationsTableSelection, type LiquidationsTableSelectionField, type LiquidationsTableState, type LiquidationsTableStatus, type LiquidationsTableOption,
} from './liquidationsTableModel.ts'
/** One shared Liquidations engine; the lazy-CCXT connector opens no exchange connection until the first selection. */
export const liquidationsEngine = createLiquidationsEngine([createBinanceUsdmConnector()])
export interface LiquidationsTableWidgetState { readonly selection: LiquidationsTableSelection }
const EMPTY_WIDGET_STATE: LiquidationsTableWidgetState = Object.freeze({ selection: EMPTY_LIQUIDATIONS_TABLE_SELECTION })
const widgetStates = new Map<string, LiquidationsTableWidgetState>()
const widgetListeners = new Map<string, Set<() => void>>()
const instanceSeeds = new Map<string, string>()
const instanceRefs = new Map<string, number>()
const liquidationsSeedKey = (widget: WidgetConfig | undefined): string => JSON.stringify(widget ? [widget.toolId, widget.connectorId ?? null, widget.instrument ?? null, widget.dataType ?? null, widget.settings.value ?? null] : null)
function writeWidgetState(instanceId: string, state: LiquidationsTableWidgetState): void {
  widgetStates.set(instanceId, state); for (const listener of widgetListeners.get(instanceId) ?? []) listener()
}
const liquidationsOptionEnabled = (options: readonly LiquidationsTableOption[], value: string): boolean => options.some((option) => option.value === value && !option.disabled)
/** Restores a persisted Liquidations Table WidgetConfig once through existing menu/option validation; keeps Binance-only deferred rules and falls back safely. */
export function hydrateLiquidationsTableWidgetState(widget: WidgetConfig | undefined): LiquidationsTableWidgetState {
  if (!widget || widget.toolId !== LIQUIDATIONS_TABLE_ID) return EMPTY_WIDGET_STATE
  let selection = EMPTY_LIQUIDATIONS_TABLE_SELECTION
  const { connectorId, instrument, dataType } = widget
  if (connectorId && liquidationsOptionEnabled(liquidationsTableConnectorOptions(moduleRegistry), connectorId)) {
    selection = applyLiquidationsTableSelection(selection, 'connectorId', connectorId)
    if (instrument && liquidationsOptionEnabled(liquidationsTableInstrumentOptions(moduleRegistry, connectorId), instrument)) {
      selection = applyLiquidationsTableSelection(selection, 'instrument', instrument)
      if (dataType && liquidationsOptionEnabled(liquidationsTableDataTypeOptions(moduleRegistry, connectorId, instrument), dataType)) {
        selection = applyLiquidationsTableSelection(selection, 'dataType', dataType)
        const value = widget.settings.value
        if (typeof value === 'string' && liquidationsOptionEnabled(liquidationsTableValueOptions(liquidationsTableMenuAvailability(selection)), value)) selection = applyLiquidationsTableSelection(selection, 'value', value)
      }
    }
  }
  return { selection }
}
/** Persisted runtime patch for user Liquidations Table changes; cleared optional selections emit explicit null deletions so canonical WidgetConfig storage omits them. */
export function liquidationsTableWidgetRuntimePatch(state: LiquidationsTableWidgetState): WidgetRuntimePatch {
  const { selection } = state
  return {
    connectorId: selection.connectorId || null,
    instrument: selection.instrument || null,
    dataType: selection.dataType || null,
    settings: { value: selection.value },
  }
}
/** Hydrates a logical Liquidations Table instance when it has no state or its persisted seed changed (new mount, remount or imported config). */
export function ensureLiquidationsTableWidgetState(instanceId: string, widget: WidgetConfig | undefined): void {
  const seed = liquidationsSeedKey(widget)
  if (instanceSeeds.get(instanceId) === seed) return
  instanceSeeds.set(instanceId, seed)
  widgetStates.set(instanceId, hydrateLiquidationsTableWidgetState(widget))
}
export function retainLiquidationsTableWidgetInstance(instanceId: string): void {
  instanceRefs.set(instanceId, (instanceRefs.get(instanceId) ?? 0) + 1)
}
/** Releases one mounted consumer (Header or Body); the final release clears cached state and seed so same-ID remounts rehydrate. */
export function releaseLiquidationsTableWidgetInstance(instanceId: string): void {
  const remaining = (instanceRefs.get(instanceId) ?? 1) - 1
  if (remaining > 0) { instanceRefs.set(instanceId, remaining); return }
  instanceRefs.delete(instanceId); widgetStates.delete(instanceId); instanceSeeds.delete(instanceId)
}
export function updateLiquidationsTableWidgetState(instanceId: string, change: (current: LiquidationsTableWidgetState) => LiquidationsTableWidgetState): LiquidationsTableWidgetState {
  const next = change(widgetStates.get(instanceId) ?? EMPTY_WIDGET_STATE)
  writeWidgetState(instanceId, next)
  return next
}
/** Per-Container selection shared by the Tool Header controls and Body; exported for preview/test harnesses. */
export function useLiquidationsTableWidgetState(instanceId: string) {
  const { widget, update: persistWidget } = useWidgetRuntime()
  ensureLiquidationsTableWidgetState(instanceId, widget)
  const subscribe = useCallback((listener: () => void) => {
    const listeners = widgetListeners.get(instanceId) ?? new Set<() => void>(); listeners.add(listener); widgetListeners.set(instanceId, listeners)
    return () => { listeners.delete(listener); if (listeners.size === 0) widgetListeners.delete(instanceId) }
  }, [instanceId])
  useEffect(() => {
    retainLiquidationsTableWidgetInstance(instanceId)
    ensureLiquidationsTableWidgetState(instanceId, widget)
    return () => releaseLiquidationsTableWidgetInstance(instanceId)
  }, [instanceId])
  const state = useSyncExternalStore(subscribe, () => widgetStates.get(instanceId) ?? EMPTY_WIDGET_STATE, () => widgetStates.get(instanceId) ?? EMPTY_WIDGET_STATE)
  const update = useCallback((change: (current: LiquidationsTableWidgetState) => LiquidationsTableWidgetState) => {
    persistWidget(liquidationsTableWidgetRuntimePatch(updateLiquidationsTableWidgetState(instanceId, change)))
  }, [instanceId, persistWidget])
  return [state, update] as const
}
const SELECT_TRIGGER_CLASS = 'w-[5.25rem] shrink-0 px-1.5'
const selectLabel = (value: string, placeholder: string, options: readonly LiquidationsTableOption[]): string =>
  value ? options.find((option) => option.value === value)?.label ?? value : placeholder
const STATUS_DOTS: Readonly<Record<LiquidationsTableStatus, string>> = { empty: 'bg-muted-foreground', loading: 'bg-chart-2', insufficient: 'bg-chart-2', live: 'bg-up', error: 'bg-down' }
const stopDrag = (event: { stopPropagation(): void }): void => event.stopPropagation()
function LiquidationsTableSelect({ menu, label, value, disabled, onChange, options, placeholder, title }: { menu: string; label: string; value: string; disabled?: boolean; onChange: (value: string) => void; options: ReturnType<typeof liquidationsTableConnectorOptions>; placeholder?: string; title?: string }) {
  const resolvedPlaceholder = placeholder ?? label
  return (
    <Select value={value} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger aria-label={label} data-liquidations-table-menu={menu} title={title ?? label} size="sm" className={SELECT_TRIGGER_CLASS}>
        <SelectValue placeholder={resolvedPlaceholder}>{selectLabel(value, resolvedPlaceholder, options)}</SelectValue>
      </SelectTrigger>
      <SelectContent position="popper" align="start" sideOffset={4} className="z-[200] max-h-48">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} disabled={option.disabled} title={option.reason}>
            {option.disabled ? `${option.label} — ${option.reason}` : option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
/** Tool Header: Tool (Container title) → Connector → Instrument → Data type → Value. */
export function LiquidationsTableHeader({ instanceId, registry = moduleRegistry }: ToolViewProps & { registry?: ModuleRegistry }) {
  const [state, update] = useLiquidationsTableWidgetState(instanceId), { selection } = state, availability = liquidationsTableMenuAvailability(selection)
  const select = (field: LiquidationsTableSelectionField, value: string) => update((current) => ({ ...current, selection: applyLiquidationsTableSelection(current.selection, field, value) }))
  return (
    <>
      <div data-liquidations-table-controls="" className="flex min-w-0 shrink flex-nowrap items-center gap-1 overflow-x-auto" onMouseDown={stopDrag} onTouchStart={stopDrag} onPointerDown={stopDrag}>
        <LiquidationsTableSelect menu="connector" label="Connector" placeholder="Connector" value={selection.connectorId} disabled={!availability.connector} title={availability.connector ? 'Connector' : LIQUIDATIONS_TABLE_MENU_REASONS.connector} onChange={(value) => select('connectorId', value)} options={liquidationsTableConnectorOptions(registry)} />
        <LiquidationsTableSelect menu="instrument" label="Instrument" placeholder="Instrument" value={selection.instrument} disabled={!availability.instrument} title={availability.instrument ? 'Instrument' : LIQUIDATIONS_TABLE_MENU_REASONS.instrument} onChange={(value) => select('instrument', value)} options={liquidationsTableInstrumentOptions(registry, selection.connectorId)} />
        <LiquidationsTableSelect menu="data-type" label="Data type" placeholder="Data type" value={selection.dataType} disabled={!availability.dataType} title={availability.dataType ? 'Data type' : LIQUIDATIONS_TABLE_MENU_REASONS.dataType} onChange={(value) => select('dataType', value)} options={liquidationsTableDataTypeOptions(registry, selection.connectorId, selection.instrument)} />
        <LiquidationsTableSelect menu="value" label="Value" placeholder="Value" value={selection.value} disabled={!availability.value} title={availability.value ? 'Value' : LIQUIDATIONS_TABLE_MENU_REASONS.value} onChange={(value) => select('value', value)} options={liquidationsTableValueOptions(availability)} />
      </div>
      <span data-widget-drag-area="" aria-hidden="true" className="min-w-6 flex-1 self-stretch cursor-grab rounded-sm active:cursor-grabbing" />
    </>
  )
}
/** Tool Body: consumes the shared bounded Liquidations stream once per request and renders the table/states. */
export function LiquidationsTableBody({ instanceId, engine = liquidationsEngine }: ToolViewProps & { engine?: LiquidationsEngine }) {
  const [state] = useLiquidationsTableWidgetState(instanceId), { selection } = state, request = liquidationsTableSelectionRequest(selection), requestKey = liquidationsTableRequestKey(request)
  const [tableState, setTableState] = useState<LiquidationsTableState>(EMPTY_LIQUIDATIONS_TABLE_STATE)
  useEffect(() => {
    if (!request) { setTableState(EMPTY_LIQUIDATIONS_TABLE_STATE); return }
    setTableState(LOADING_LIQUIDATIONS_TABLE_STATE)
    const delivery = createLiquidationsTableDelivery({ onState: setTableState })
    const subscription = engine.subscribeLiquidations(request, { onLiquidation: (liquidation) => delivery.push(liquidation), onError: (error) => delivery.error(error) })
    return () => { delivery.dispose(); subscription.unsubscribe() }
  }, [requestKey, engine])
  const { status, rows } = tableState, viewRows = toLiquidationsTableRows(rows)
  const message = status === 'error' ? (tableState.message ?? LIQUIDATIONS_TABLE_STATUS_MESSAGES.error) : LIQUIDATIONS_TABLE_STATUS_MESSAGES[status]
  return (
    <div data-liquidations-table-tool="" data-liquidations-table-status={status} data-liquidations-table-rows={String(rows.length)} data-liquidations-table-instrument={selection.instrument} className="flex h-full min-h-0 flex-col gap-1">
      {viewRows.length > 0 && <LiquidationsTable rows={viewRows} label={`Latest live ${selection.instrument || 'Liquidations'} Liquidations`} />}
      {message && <p data-liquidations-table-message="" role="status" className="rounded-sm bg-muted/60 px-2 py-1 text-xs text-muted-foreground">{message}</p>}
      <footer className="flex shrink-0 items-center justify-between gap-2 text-xs leading-tight text-muted-foreground">
        <span data-liquidations-table-status-label="" role="status" className="inline-flex items-center gap-1">
          <span aria-hidden="true" className={`inline-block size-1.5 rounded-full ${STATUS_DOTS[status]}`} />
          {LIQUIDATIONS_TABLE_STATUS_LABELS[status]}{status === 'error' && tableState.message ? `: ${tableState.message}` : ''}
        </span>
        {selection.instrument && <span data-liquidations-table-series-label="">{selection.instrument} · Liquidations · {LIQUIDATIONS_TABLE_VALUE_LABEL}</span>}
      </footer>
    </div>
  )
}
/** Liquidations Table Tool implementing the Tool contract; metadata/registration helper below is for INT-6. */
export const LiquidationsTableTool: Tool = {
  identity: { id: LIQUIDATIONS_TABLE_ID, displayName: LIQUIDATIONS_TABLE_NAME, version: LIQUIDATIONS_TABLE_VERSION, author: LIQUIDATIONS_TABLE_AUTHOR },
  defaultSize: { w: 18, h: 12 }, supportedData: LIQUIDATIONS_TABLE_SUPPORTED_DATA, header: LiquidationsTableHeader, body: LiquidationsTableBody,
}
/** INT-6 integration helper: static metadata record plus the Tool implementation to register/host. */
export function liquidationsTableRegistration(): { readonly metadata: ToolMetadata; readonly tool: Tool } {
  return { metadata: LIQUIDATIONS_TABLE_METADATA, tool: LiquidationsTableTool }
}
