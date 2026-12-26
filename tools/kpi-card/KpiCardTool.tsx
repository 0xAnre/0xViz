import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { Tool, ToolViewProps } from '../../contracts/index.ts'
import { moduleRegistry } from '../../app/modules.ts'
import { useWidgetRuntime, type WidgetRuntimePatch } from '../../container/widgetRuntime.ts'
import type { WidgetConfig } from '../../workspace/core/model.ts'
import { connectorEngines } from '../chart/connectorRuntime.ts'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select'
import { KpiCard } from '../../ui/visualizations/KpiCard.tsx'
import type { SparklineVariant } from '../../ui/visualizations/sparklineGeometry.ts'
import {
  DEFAULT_SPARKLINE_VARIANT, EMPTY_KPI_CARD_SELECTION, KPI_CARD_ID, KPI_CARD_NAME, KPI_CARD_SUPPORTED_DATA, KPI_MENU_REASONS,
  KPI_STATUS_LABELS, KPI_STATUS_MESSAGES, LAST_PRICE_LABEL, MIN_SPARKLINE_POINTS, SPARKLINE_VARIANT_OPTIONS, applyKpiSelection,
  formatLastPrice, kpiConnectorOptions, kpiDataTypeOptions, kpiInstrumentOptions, kpiMenuAvailability,
  kpiRequestKey, kpiSelectionRequest, kpiSeriesPrices, kpiValueOptions, parseSparklineVariant, createKpiSeriesListener,
  type KpiCardSelection, type KpiCardSelectionField, type KpiCardStatus, type KpiOption, type KpiSeriesState,
} from './kpiCardModel.ts'

/** One shared multi-connector Trades engine (Binance USD-M, Hyperliquid, Lighter) shared by the KPI Card and Trades Table; lazy-CCXT connectors open no exchange connection until the first selection. */
export const tradesEngine = connectorEngines.trades

export interface KpiWidgetState { readonly selection: KpiCardSelection; readonly variant: SparklineVariant }
const EMPTY_WIDGET_STATE: KpiWidgetState = Object.freeze({ selection: EMPTY_KPI_CARD_SELECTION, variant: DEFAULT_SPARKLINE_VARIANT })
const widgetStates = new Map<string, KpiWidgetState>()
const widgetListeners = new Map<string, Set<() => void>>()
const instanceSeeds = new Map<string, string>()
const instanceRefs = new Map<string, number>()
const kpiSeedKey = (widget: WidgetConfig | undefined): string => JSON.stringify(widget ? [widget.toolId, widget.connectorId ?? null, widget.instrument ?? null, widget.dataType ?? null, widget.settings.value ?? null, widget.settings.sparklineVariant ?? null] : null)

function writeWidgetState(instanceId: string, state: KpiWidgetState): void {
  widgetStates.set(instanceId, state)
  for (const listener of widgetListeners.get(instanceId) ?? []) listener()
}
const kpiOptionEnabled = (options: readonly KpiOption[], value: string): boolean => options.some((option) => option.value === value && !option.disabled)
/** Restores a persisted KPI Card WidgetConfig once through existing menu/option compatibility validation; invalid state falls back to empty/defaults. */
export function hydrateKpiWidgetState(widget: WidgetConfig | undefined): KpiWidgetState {
  if (!widget || widget.toolId !== KPI_CARD_ID) return EMPTY_WIDGET_STATE
  let selection = EMPTY_KPI_CARD_SELECTION
  const { connectorId, instrument, dataType } = widget
  if (connectorId && kpiOptionEnabled(kpiConnectorOptions(moduleRegistry), connectorId)) {
    selection = applyKpiSelection(selection, 'connectorId', connectorId)
    if (instrument && kpiOptionEnabled(kpiInstrumentOptions(moduleRegistry, connectorId), instrument)) {
      selection = applyKpiSelection(selection, 'instrument', instrument)
      if (dataType && kpiOptionEnabled(kpiDataTypeOptions(moduleRegistry, connectorId, instrument), dataType)) {
        selection = applyKpiSelection(selection, 'dataType', dataType)
        const value = widget.settings.value
        if (typeof value === 'string' && kpiOptionEnabled(kpiValueOptions(kpiMenuAvailability(selection)), value)) selection = applyKpiSelection(selection, 'value', value)
      }
    }
  }
  const persistedVariant = widget.settings.sparklineVariant
  return { selection, variant: parseSparklineVariant(typeof persistedVariant === 'string' ? persistedVariant : undefined) }
}
/** Persisted runtime patch for user KPI changes; cleared optional selections emit explicit null deletions so canonical WidgetConfig storage omits them. */
export function kpiWidgetRuntimePatch(state: KpiWidgetState): WidgetRuntimePatch {
  const { selection, variant } = state
  return {
    connectorId: selection.connectorId || null,
    instrument: selection.instrument || null,
    dataType: selection.dataType || null,
    settings: { value: selection.value, sparklineVariant: variant },
  }
}
/** Hydrates a logical KPI instance when it has no state or its persisted seed changed (new mount, remount or imported config). */
export function ensureKpiWidgetState(instanceId: string, widget: WidgetConfig | undefined): void {
  const seed = kpiSeedKey(widget)
  if (instanceSeeds.get(instanceId) === seed) return
  instanceSeeds.set(instanceId, seed)
  widgetStates.set(instanceId, hydrateKpiWidgetState(widget))
}
export function retainKpiWidgetInstance(instanceId: string): void {
  instanceRefs.set(instanceId, (instanceRefs.get(instanceId) ?? 0) + 1)
}
/** Releases one mounted consumer (Header or Body); the final release clears cached state and seed so same-ID remounts rehydrate. */
export function releaseKpiWidgetInstance(instanceId: string): void {
  const remaining = (instanceRefs.get(instanceId) ?? 1) - 1
  if (remaining > 0) { instanceRefs.set(instanceId, remaining); return }
  instanceRefs.delete(instanceId); widgetStates.delete(instanceId); instanceSeeds.delete(instanceId)
}
export function updateKpiWidgetState(instanceId: string, change: (current: KpiWidgetState) => KpiWidgetState): KpiWidgetState {
  const next = change(widgetStates.get(instanceId) ?? EMPTY_WIDGET_STATE)
  writeWidgetState(instanceId, next)
  return next
}

/** Per-Container selection and Sparkline variant shared by the Tool Header controls and Body. */
function useKpiWidgetState(instanceId: string) {
  const { widget, update: persistWidget } = useWidgetRuntime()
  ensureKpiWidgetState(instanceId, widget)
  const subscribe = useCallback((listener: () => void) => {
    const listeners = widgetListeners.get(instanceId) ?? new Set<() => void>()
    listeners.add(listener); widgetListeners.set(instanceId, listeners)
    return () => { listeners.delete(listener); if (listeners.size === 0) widgetListeners.delete(instanceId) }
  }, [instanceId])
  useEffect(() => {
    retainKpiWidgetInstance(instanceId)
    ensureKpiWidgetState(instanceId, widget)
    return () => releaseKpiWidgetInstance(instanceId)
  }, [instanceId])
  const state = useSyncExternalStore(subscribe, () => widgetStates.get(instanceId) ?? EMPTY_WIDGET_STATE, () => widgetStates.get(instanceId) ?? EMPTY_WIDGET_STATE)
  const update = useCallback((change: (current: KpiWidgetState) => KpiWidgetState) => {
    persistWidget(kpiWidgetRuntimePatch(updateKpiWidgetState(instanceId, change)))
  }, [instanceId, persistWidget])
  return [state, update] as const
}

const MENU_TRIGGER_CLASS = 'h-6 min-w-0 shrink-0 px-1.5 text-xs'
const STATUS_DOTS: Readonly<Record<KpiCardStatus, string>> = { empty: 'bg-muted-foreground', loading: 'bg-chart-2', insufficient: 'bg-chart-2', live: 'bg-up', error: 'bg-down' }
const stopDrag = (event: { stopPropagation(): void }): void => event.stopPropagation()

/** Non-empty Radix Select sentinel for the reset entry: Radix rejects `value=""`, but the #149 selection model uses `''` for a cleared field. */
export const KPI_CLEAR_VALUE = '__kpi_clear__'
/** Maps the reset entry back to `''` so clearing emits the same applyKpiSelection/persistence updates as the former native placeholder option. */
export function parseKpiSelectValue(next: string): string {
  return next === KPI_CLEAR_VALUE ? '' : next
}

/** F0 Select trigger (24px/12px/chevron) with a popover list that keeps reset, disabled options and their reasons visible. */
function KpiSelect({ menu, label, value, disabled, onChange, options, placeholder, title, className, clearable }: { menu: string; label: string; value: string; disabled?: boolean; onChange: (value: string) => void; options: readonly KpiOption[]; placeholder?: string; title?: string; className: string; clearable?: boolean }) {
  const selected = options.find((option) => option.value === value)
  return (
    <Select value={value} disabled={disabled} onValueChange={(next) => onChange(parseKpiSelectValue(next))}>
      <SelectTrigger aria-label={label} data-kpi-menu={menu} title={title ?? label} size="sm" className={`${MENU_TRIGGER_CLASS} ${className}`}>
        <SelectValue placeholder={placeholder}>{selected?.label ?? value}</SelectValue>
      </SelectTrigger>
      <SelectContent position="popper" align="start" sideOffset={4} className="z-[200] max-h-[min(14rem,var(--radix-select-content-available-height))] min-w-[10rem] [&>[data-position=popper]]:h-auto!">
        {clearable && <SelectItem value={KPI_CLEAR_VALUE} disabled={!value} className="text-muted-foreground">Clear {label}</SelectItem>}
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} disabled={option.disabled} title={option.reason}>
            {option.disabled && option.reason ? `${option.label} — ${option.reason}` : option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Tool Header: Tool (Container title) → Connector → Instrument → Data type → Value, plus per-card Sparkline variant. */
export function KpiCardHeader({ instanceId }: ToolViewProps) {
  const [state, update] = useKpiWidgetState(instanceId)
  const { selection, variant } = state
  const availability = kpiMenuAvailability(selection)
  const select = (field: KpiCardSelectionField, value: string) => update((current) => ({ ...current, selection: applyKpiSelection(current.selection, field, value) }))
  return (
    <>
      <div data-kpi-card-controls="" className="flex min-w-0 shrink flex-nowrap items-center gap-1 overflow-x-auto [&_button]:cursor-pointer" onMouseDown={stopDrag} onTouchStart={stopDrag} onPointerDown={stopDrag}>
        <KpiSelect menu="connector" label="Connector" placeholder="Connector" className="w-[5.75rem]" value={selection.connectorId} disabled={!availability.connector} title={availability.connector ? 'Connector' : KPI_MENU_REASONS.connector} onChange={(value) => select('connectorId', value)} options={kpiConnectorOptions(moduleRegistry)} clearable />
        <KpiSelect menu="instrument" label="Instrument" placeholder="Instrument" className="w-[6.5rem]" value={selection.instrument} disabled={!availability.instrument} title={availability.instrument ? 'Instrument' : KPI_MENU_REASONS.instrument} onChange={(value) => select('instrument', value)} options={kpiInstrumentOptions(moduleRegistry, selection.connectorId)} clearable />
        <KpiSelect menu="data-type" label="Data type" placeholder="Data type" className="w-[5.25rem]" value={selection.dataType} disabled={!availability.dataType} title={availability.dataType ? 'Data type' : KPI_MENU_REASONS.dataType} onChange={(value) => select('dataType', value)} options={kpiDataTypeOptions(moduleRegistry, selection.connectorId, selection.instrument)} clearable />
        <KpiSelect menu="value" label="Value" placeholder="Value" className="w-[5.25rem]" value={selection.value} disabled={!availability.value} title={availability.value ? 'Value' : KPI_MENU_REASONS.value} onChange={(value) => select('value', value)} options={kpiValueOptions(availability)} clearable />
        <KpiSelect menu="variant" label="Sparkline variant" title="Sparkline variant" className="w-[4.25rem]" value={variant} onChange={(value) => update((current) => ({ ...current, variant: parseSparklineVariant(value) }))} options={SPARKLINE_VARIANT_OPTIONS} />
      </div>
      <span data-widget-drag-area="" aria-hidden="true" className="min-w-6 flex-1 self-stretch cursor-grab rounded-sm active:cursor-grabbing" />
    </>
  )
}

/** Tool Body: consumes the shared bounded Trades series once per stream and renders the KpiCard/Sparkline. */
export function KpiCardBody({ instanceId }: ToolViewProps) {
  const [state] = useKpiWidgetState(instanceId)
  const { selection, variant } = state
  const request = kpiSelectionRequest(selection)
  const requestKey = kpiRequestKey(request)
  const [series, setSeries] = useState<KpiSeriesState>({ status: 'empty' })

  useEffect(() => {
    if (!request) { setSeries({ status: 'empty' }); return }
    const listener = createKpiSeriesListener(setSeries)
    const snapshot = () => tradesEngine.getTradesSeries(request)
    const subscription = tradesEngine.subscribeTrades(request, { onTrade: () => listener.trade(snapshot()), onError: (error) => listener.error(error, snapshot()) })
    if (listener.syncAllowed) listener.trade(snapshot())
    return () => { listener.stop(); subscription.unsubscribe() }
  }, [requestKey])

  const snapshot = series.snapshot
  const prices = kpiSeriesPrices(snapshot)
  const lastPrice = snapshot?.lastPrice
  const message = series.status === 'error' ? (series.message ?? KPI_STATUS_MESSAGES.error) : KPI_STATUS_MESSAGES[series.status]
  return (
    <div data-kpi-card-tool="" data-kpi-status={series.status} data-kpi-variant={variant} data-kpi-instrument={selection.instrument} data-kpi-points={String(prices.length)} className="flex h-full min-h-0 flex-col gap-1">
      {typeof lastPrice === 'number' && Number.isFinite(lastPrice) && (
        <KpiCard variant="plain" label={LAST_PRICE_LABEL} value={lastPrice} format={formatLastPrice} values={prices.length >= MIN_SPARKLINE_POINTS ? prices : []} sparklineVariant={variant} />
      )}
      {message && <p data-kpi-overlay="" role="status" className="rounded-sm bg-muted/60 px-2 py-1 text-xs text-muted-foreground">{message}</p>}
      <footer className="flex shrink-0 items-center justify-between gap-2 text-xs leading-tight text-muted-foreground">
        <span data-kpi-status-label="" role="status" className="inline-flex items-center gap-1">
          <span aria-hidden="true" className={`inline-block size-1.5 rounded-full ${STATUS_DOTS[series.status]}`} />
          {KPI_STATUS_LABELS[series.status]}{series.status === 'error' && series.message ? `: ${series.message}` : ''}
        </span>
        {selection.instrument && <span data-kpi-series-label="">{selection.instrument} · Trades · {LAST_PRICE_LABEL}</span>}
      </footer>
    </div>
  )
}

/** KPI Card Tool implementing the Tool contract and static registry metadata. */
export const KpiCardTool: Tool = {
  identity: { id: KPI_CARD_ID, displayName: KPI_CARD_NAME, version: '0.1.0', author: '0xViz' },
  defaultSize: { w: 6, h: 4 },
  supportedData: KPI_CARD_SUPPORTED_DATA,
  header: KpiCardHeader,
  body: KpiCardBody,
}
