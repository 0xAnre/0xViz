import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { Tool, ToolViewProps } from '../../contracts/index.ts'
import { moduleRegistry } from '../../app/modules.ts'
import { useWidgetRuntime, type WidgetRuntimePatch } from '../../container/widgetRuntime.ts'
import type { WidgetConfig } from '../../workspace/core/model.ts'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/primitives/select.tsx'
import { TradesTable } from '../../ui/trades-table/TradesTable.tsx'
import { tradesEngine } from '../kpi-card/KpiCardTool.tsx'
import {
  EMPTY_TRADES_TABLE_SELECTION, EMPTY_TRADES_TABLE_STATE, LOADING_TRADES_TABLE_STATE, TRADES_TABLE_ID, TRADES_TABLE_MENU_REASONS, TRADES_TABLE_NAME,
  TRADES_TABLE_STATUS_LABELS, TRADES_TABLE_STATUS_MESSAGES, TRADES_TABLE_SUPPORTED_DATA, TRADES_TABLE_VALUE_LABEL, applyTradesTableSelection,
  createTradesTableDelivery, toTradesTableRows, tradesTableConnectorOptions, tradesTableDataTypeOptions, tradesTableInstrumentOptions, tradesTableMenuAvailability,
  tradesTableRequestKey, tradesTableSelectionRequest, tradesTableValueOptions, type TradesTableOption, type TradesTableSelection,
  type TradesTableSelectionField, type TradesTableState, type TradesTableStatus,
} from './tradesTableModel.ts'
export interface TradesTableWidgetState { readonly selection: TradesTableSelection }
const EMPTY_WIDGET_STATE: TradesTableWidgetState = Object.freeze({ selection: EMPTY_TRADES_TABLE_SELECTION })
const widgetStates = new Map<string, TradesTableWidgetState>()
const widgetListeners = new Map<string, Set<() => void>>()
const instanceSeeds = new Map<string, string>()
const instanceRefs = new Map<string, number>()
const tradesSeedKey = (widget: WidgetConfig | undefined): string => JSON.stringify(widget ? [widget.toolId, widget.connectorId ?? null, widget.instrument ?? null, widget.dataType ?? null, widget.settings.value ?? null] : null)
function writeWidgetState(instanceId: string, state: TradesTableWidgetState): void {
  widgetStates.set(instanceId, state)
  for (const listener of widgetListeners.get(instanceId) ?? []) listener()
}
const tradesTableOptionEnabled = (options: readonly TradesTableOption[], value: string): boolean => options.some((option) => option.value === value && !option.disabled)
/** Restores a persisted Trades Table WidgetConfig once through existing menu/option compatibility validation; invalid state falls back to empty. */
export function hydrateTradesTableWidgetState(widget: WidgetConfig | undefined): TradesTableWidgetState {
  if (!widget || widget.toolId !== TRADES_TABLE_ID) return EMPTY_WIDGET_STATE
  let selection = EMPTY_TRADES_TABLE_SELECTION
  const { connectorId, instrument, dataType } = widget
  if (connectorId && tradesTableOptionEnabled(tradesTableConnectorOptions(moduleRegistry), connectorId)) {
    selection = applyTradesTableSelection(selection, 'connectorId', connectorId)
    if (instrument && tradesTableOptionEnabled(tradesTableInstrumentOptions(moduleRegistry, connectorId), instrument)) {
      selection = applyTradesTableSelection(selection, 'instrument', instrument)
      if (dataType && tradesTableOptionEnabled(tradesTableDataTypeOptions(moduleRegistry, connectorId, instrument), dataType)) {
        selection = applyTradesTableSelection(selection, 'dataType', dataType)
        const value = widget.settings.value
        if (typeof value === 'string' && tradesTableOptionEnabled(tradesTableValueOptions(tradesTableMenuAvailability(selection)), value)) selection = applyTradesTableSelection(selection, 'value', value)
      }
    }
  }
  return { selection }
}
/** Persisted runtime patch for user Trades Table changes; cleared optional selections emit explicit null deletions so canonical WidgetConfig storage omits them. */
export function tradesTableWidgetRuntimePatch(state: TradesTableWidgetState): WidgetRuntimePatch {
  const { selection } = state
  return {
    connectorId: selection.connectorId || null,
    instrument: selection.instrument || null,
    dataType: selection.dataType || null,
    settings: { value: selection.value },
  }
}
/** Hydrates a logical Trades Table instance when it has no state or its persisted seed changed (new mount, remount or imported config). */
export function ensureTradesTableWidgetState(instanceId: string, widget: WidgetConfig | undefined): void {
  const seed = tradesSeedKey(widget)
  if (instanceSeeds.get(instanceId) === seed) return
  instanceSeeds.set(instanceId, seed)
  widgetStates.set(instanceId, hydrateTradesTableWidgetState(widget))
}
export function retainTradesTableWidgetInstance(instanceId: string): void {
  instanceRefs.set(instanceId, (instanceRefs.get(instanceId) ?? 0) + 1)
}
/** Releases one mounted consumer (Header or Body); the final release clears cached state and seed so same-ID remounts rehydrate. */
export function releaseTradesTableWidgetInstance(instanceId: string): void {
  const remaining = (instanceRefs.get(instanceId) ?? 1) - 1
  if (remaining > 0) { instanceRefs.set(instanceId, remaining); return }
  instanceRefs.delete(instanceId); widgetStates.delete(instanceId); instanceSeeds.delete(instanceId)
}
export function updateTradesTableWidgetState(instanceId: string, change: (current: TradesTableWidgetState) => TradesTableWidgetState): TradesTableWidgetState {
  const next = change(widgetStates.get(instanceId) ?? EMPTY_WIDGET_STATE)
  writeWidgetState(instanceId, next)
  return next
}
function useTradesTableWidgetState(instanceId: string) {
  const { widget, update: persistWidget } = useWidgetRuntime()
  ensureTradesTableWidgetState(instanceId, widget)
  const subscribe = useCallback((listener: () => void) => {
    const listeners = widgetListeners.get(instanceId) ?? new Set<() => void>()
    listeners.add(listener); widgetListeners.set(instanceId, listeners)
    return () => { listeners.delete(listener); if (listeners.size === 0) widgetListeners.delete(instanceId) }
  }, [instanceId])
  useEffect(() => {
    retainTradesTableWidgetInstance(instanceId)
    ensureTradesTableWidgetState(instanceId, widget)
    return () => releaseTradesTableWidgetInstance(instanceId)
  }, [instanceId])
  const state = useSyncExternalStore(subscribe, () => widgetStates.get(instanceId) ?? EMPTY_WIDGET_STATE, () => widgetStates.get(instanceId) ?? EMPTY_WIDGET_STATE)
  const update = useCallback((change: (current: TradesTableWidgetState) => TradesTableWidgetState) => {
    persistWidget(tradesTableWidgetRuntimePatch(updateTradesTableWidgetState(instanceId, change)))
  }, [instanceId, persistWidget])
  return [state, update] as const
}
const SELECT_TRIGGER_CLASS = 'w-[5.25rem] shrink-0 px-1.5'
const selectLabel = (value: string, placeholder: string, options: readonly TradesTableOption[]): string =>
  value ? options.find((option) => option.value === value)?.label ?? value : placeholder
const STATUS_DOTS: Readonly<Record<TradesTableStatus, string>> = { empty: 'bg-muted-foreground', loading: 'bg-chart-2', live: 'bg-up', error: 'bg-down' }
const stopDrag = (event: { stopPropagation(): void }): void => event.stopPropagation()
function TradesTableSelect({ menu, label, value, disabled, onChange, options, placeholder, title }: { menu: string; label: string; value: string; disabled?: boolean; onChange: (value: string) => void; options: readonly TradesTableOption[]; placeholder?: string; title?: string }) {
  const resolvedPlaceholder = placeholder ?? label
  return (
    <Select value={value} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger aria-label={label} data-trades-table-menu={menu} title={title ?? label} size="sm" className={SELECT_TRIGGER_CLASS}>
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
export function TradesTableHeader({ instanceId }: ToolViewProps) {
  const [state, update] = useTradesTableWidgetState(instanceId)
  const { selection } = state
  const availability = tradesTableMenuAvailability(selection)
  const select = (field: TradesTableSelectionField, value: string) => update((current) => ({ ...current, selection: applyTradesTableSelection(current.selection, field, value) }))
  return (
    <>
      <div data-trades-table-controls="" className="flex min-w-0 shrink flex-nowrap items-center gap-1 overflow-x-auto" onMouseDown={stopDrag} onTouchStart={stopDrag} onPointerDown={stopDrag}>
        <TradesTableSelect menu="connector" label="Connector" placeholder="Connector" value={selection.connectorId} disabled={!availability.connector} title={availability.connector ? 'Connector' : TRADES_TABLE_MENU_REASONS.connector} onChange={(value) => select('connectorId', value)} options={tradesTableConnectorOptions(moduleRegistry)} />
        <TradesTableSelect menu="instrument" label="Instrument" placeholder="Instrument" value={selection.instrument} disabled={!availability.instrument} title={availability.instrument ? 'Instrument' : TRADES_TABLE_MENU_REASONS.instrument} onChange={(value) => select('instrument', value)} options={tradesTableInstrumentOptions(moduleRegistry, selection.connectorId)} />
        <TradesTableSelect menu="data-type" label="Data type" placeholder="Data type" value={selection.dataType} disabled={!availability.dataType} title={availability.dataType ? 'Data type' : TRADES_TABLE_MENU_REASONS.dataType} onChange={(value) => select('dataType', value)} options={tradesTableDataTypeOptions(moduleRegistry, selection.connectorId, selection.instrument)} />
        <TradesTableSelect menu="value" label="Value" placeholder="Value" value={selection.value} disabled={!availability.value} title={availability.value ? 'Value' : TRADES_TABLE_MENU_REASONS.value} onChange={(value) => select('value', value)} options={tradesTableValueOptions(availability)} />
      </div>
      <span data-widget-drag-area="" aria-hidden="true" className="min-w-6 flex-1 self-stretch cursor-grab rounded-sm active:cursor-grabbing" />
    </>
  )
}
export function TradesTableBody({ instanceId }: ToolViewProps) {
  const [state] = useTradesTableWidgetState(instanceId)
  const { selection } = state
  const request = tradesTableSelectionRequest(selection)
  const requestKey = tradesTableRequestKey(request)
  const [tableState, setTableState] = useState<TradesTableState>(EMPTY_TRADES_TABLE_STATE)
  useEffect(() => {
    if (!request) { setTableState(EMPTY_TRADES_TABLE_STATE); return }
    setTableState(LOADING_TRADES_TABLE_STATE)
    const delivery = createTradesTableDelivery({ onState: setTableState })
    const subscription = tradesEngine.subscribeTrades(request, {
      onTrade: (trade) => delivery.push(trade),
      onError: (error) => delivery.error(error),
    })
    return () => { delivery.dispose(); subscription.unsubscribe() }
  }, [requestKey])
  const { status, rows } = tableState
  const viewRows = toTradesTableRows(rows)
  const message = status === 'error' ? (tableState.message ?? TRADES_TABLE_STATUS_MESSAGES.error) : TRADES_TABLE_STATUS_MESSAGES[status]
  return (
    <div data-trades-table-tool="" data-trades-table-status={status} data-trades-table-rows={String(rows.length)} data-trades-table-instrument={selection.instrument} className="flex h-full min-h-0 flex-col gap-1">
      {viewRows.length > 0 && <TradesTable rows={viewRows} label={`Latest live ${selection.instrument || 'Trades'} Trades`} />}
      {message && <p data-trades-table-message="" role="status" className="rounded-sm bg-muted/60 px-2 py-1 text-xs text-muted-foreground">{message}</p>}
      <footer className="flex shrink-0 items-center justify-between gap-2 text-xs leading-tight text-muted-foreground">
        <span data-trades-table-status-label="" role="status" className="inline-flex items-center gap-1">
          <span aria-hidden="true" className={`inline-block size-1.5 rounded-full ${STATUS_DOTS[status]}`} />
          {TRADES_TABLE_STATUS_LABELS[status]}{status === 'error' && tableState.message ? `: ${tableState.message}` : ''}
        </span>
        {selection.instrument && <span data-trades-table-series-label="">{selection.instrument} · Trades · {TRADES_TABLE_VALUE_LABEL}</span>}
      </footer>
    </div>
  )
}
export const TradesTableTool: Tool = {
  identity: { id: TRADES_TABLE_ID, displayName: TRADES_TABLE_NAME, version: '0.1.0', author: '0xViz' },
  defaultSize: { w: 18, h: 12 },
  supportedData: TRADES_TABLE_SUPPORTED_DATA,
  header: TradesTableHeader,
  body: TradesTableBody,
}
