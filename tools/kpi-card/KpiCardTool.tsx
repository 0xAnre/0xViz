import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { Tool, ToolViewProps } from '../../contracts/index.ts'
import { moduleRegistry } from '../../app/modules.ts'
import { createBinanceUsdmConnector } from '../../connectors/binance/connector.ts'
import { createTradesEngine, type TradesSeriesSnapshot } from '../../engine/index.ts'
import { KpiCard } from '../../ui/visualizations/KpiCard.tsx'
import type { SparklineVariant } from '../../ui/visualizations/sparklineGeometry.ts'
import {
  DEFAULT_SPARKLINE_VARIANT, EMPTY_KPI_CARD_SELECTION, KPI_CARD_ID, KPI_CARD_NAME, KPI_CARD_SUPPORTED_DATA, KPI_MENU_REASONS,
  KPI_STATUS_LABELS, KPI_STATUS_MESSAGES, LAST_PRICE_LABEL, MIN_SPARKLINE_POINTS, SPARKLINE_VARIANT_OPTIONS, applyKpiSelection,
  classifyKpiSeries, formatLastPrice, kpiConnectorOptions, kpiDataTypeOptions, kpiInstrumentOptions, kpiMenuAvailability,
  kpiRequestKey, kpiSelectionRequest, kpiSeriesPrices, kpiValueOptions, parseSparklineVariant,
  type KpiCardSelection, type KpiCardSelectionField, type KpiCardStatus, type KpiOption,
} from './kpiCardModel.ts'

/** One shared Trades engine; the lazy-CCXT connector opens no exchange connection until the first selection. */
const tradesEngine = createTradesEngine([createBinanceUsdmConnector()])

interface KpiWidgetState { readonly selection: KpiCardSelection; readonly variant: SparklineVariant }
const EMPTY_WIDGET_STATE: KpiWidgetState = Object.freeze({ selection: EMPTY_KPI_CARD_SELECTION, variant: DEFAULT_SPARKLINE_VARIANT })
const widgetStates = new Map<string, KpiWidgetState>()
const widgetListeners = new Map<string, Set<() => void>>()

function writeWidgetState(instanceId: string, state: KpiWidgetState): void {
  widgetStates.set(instanceId, state)
  for (const listener of widgetListeners.get(instanceId) ?? []) listener()
}

/** Per-Container selection and Sparkline variant shared by the Tool Header controls and Body. */
function useKpiWidgetState(instanceId: string) {
  const subscribe = useCallback((listener: () => void) => {
    const listeners = widgetListeners.get(instanceId) ?? new Set<() => void>()
    listeners.add(listener); widgetListeners.set(instanceId, listeners)
    return () => { listeners.delete(listener); if (listeners.size === 0) widgetListeners.delete(instanceId) }
  }, [instanceId])
  const state = useSyncExternalStore(subscribe, () => widgetStates.get(instanceId) ?? EMPTY_WIDGET_STATE, () => EMPTY_WIDGET_STATE)
  const update = useCallback((change: (current: KpiWidgetState) => KpiWidgetState) => {
    writeWidgetState(instanceId, change(widgetStates.get(instanceId) ?? EMPTY_WIDGET_STATE))
  }, [instanceId])
  return [state, update] as const
}

const MENU_CLASS = 'h-5 max-w-[8.5rem] min-w-0 rounded-sm border border-border bg-popover px-1 text-[0.65rem] text-popover-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40'
const STATUS_DOTS: Readonly<Record<KpiCardStatus, string>> = { empty: 'bg-muted-foreground', loading: 'bg-chart-2', insufficient: 'bg-chart-2', live: 'bg-up', error: 'bg-down' }
const stopDrag = (event: { stopPropagation(): void }): void => event.stopPropagation()

function KpiSelect({ menu, label, value, disabled, onChange, options, placeholder, title }: { menu: string; label: string; value: string; disabled?: boolean; onChange: (value: string) => void; options: readonly KpiOption[]; placeholder?: string; title?: string }) {
  return (
    <select aria-label={label} data-kpi-menu={menu} title={title ?? label} className={MENU_CLASS} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((option) => <option key={option.value} value={option.value} disabled={option.disabled} title={option.reason}>{option.disabled ? `${option.label} — ${option.reason}` : option.label}</option>)}
    </select>
  )
}

/** Tool Header: Tool (Container title) → Connector → Instrument → Data type → Value, plus per-card Sparkline variant. */
export function KpiCardHeader({ instanceId }: ToolViewProps) {
  const [state, update] = useKpiWidgetState(instanceId)
  const { selection, variant } = state
  const availability = kpiMenuAvailability(selection)
  const select = (field: KpiCardSelectionField, value: string) => update((current) => ({ ...current, selection: applyKpiSelection(current.selection, field, value) }))
  return (
    <div data-kpi-card-controls="" className="flex min-w-0 flex-wrap items-center gap-1" onMouseDown={stopDrag} onTouchStart={stopDrag} onPointerDown={stopDrag}>
      <KpiSelect menu="connector" label="Connector" placeholder="Connector" value={selection.connectorId} disabled={!availability.connector} title={availability.connector ? 'Connector' : KPI_MENU_REASONS.connector} onChange={(value) => select('connectorId', value)} options={kpiConnectorOptions(moduleRegistry)} />
      <KpiSelect menu="instrument" label="Instrument" placeholder="Instrument" value={selection.instrument} disabled={!availability.instrument} title={availability.instrument ? 'Instrument' : KPI_MENU_REASONS.instrument} onChange={(value) => select('instrument', value)} options={kpiInstrumentOptions(moduleRegistry, selection.connectorId)} />
      <KpiSelect menu="data-type" label="Data type" placeholder="Data type" value={selection.dataType} disabled={!availability.dataType} title={availability.dataType ? 'Data type' : KPI_MENU_REASONS.dataType} onChange={(value) => select('dataType', value)} options={kpiDataTypeOptions(moduleRegistry, selection.connectorId, selection.instrument)} />
      <KpiSelect menu="value" label="Value" placeholder="Value" value={selection.value} disabled={!availability.value} title={availability.value ? 'Value' : KPI_MENU_REASONS.value} onChange={(value) => select('value', value)} options={kpiValueOptions(availability)} />
      <KpiSelect menu="variant" label="Sparkline variant" title="Sparkline variant" value={variant} onChange={(value) => update((current) => ({ ...current, variant: parseSparklineVariant(value) }))} options={SPARKLINE_VARIANT_OPTIONS} />
    </div>
  )
}

interface KpiSeriesState { status: KpiCardStatus; snapshot?: TradesSeriesSnapshot; message?: string }

/** Tool Body: consumes the shared bounded Trades series once per stream and renders the KpiCard/Sparkline. */
export function KpiCardBody({ instanceId }: ToolViewProps) {
  const [state] = useKpiWidgetState(instanceId)
  const { selection, variant } = state
  const request = kpiSelectionRequest(selection)
  const requestKey = kpiRequestKey(request)
  const [series, setSeries] = useState<KpiSeriesState>({ status: 'empty' })

  useEffect(() => {
    if (!request) { setSeries({ status: 'empty' }); return }
    let active = true, failed = false
    const sync = () => {
      if (!active || failed) return
      const snapshot = tradesEngine.getTradesSeries(request)
      setSeries({ status: classifyKpiSeries(snapshot), snapshot })
    }
    const subscription = tradesEngine.subscribeTrades(request, {
      onTrade: sync,
      onError: (error) => {
        if (!active || failed) return
        failed = true
        setSeries({ status: 'error', snapshot: tradesEngine.getTradesSeries(request), message: error instanceof Error ? error.message : undefined })
      },
    })
    if (!failed) sync()
    return () => { active = false; subscription.unsubscribe() }
  }, [requestKey])

  const snapshot = series.snapshot
  const prices = kpiSeriesPrices(snapshot)
  const lastPrice = snapshot?.lastPrice
  const message = series.status === 'error' ? (series.message ?? KPI_STATUS_MESSAGES.error) : KPI_STATUS_MESSAGES[series.status]
  return (
    <div data-kpi-card-tool="" data-kpi-status={series.status} data-kpi-variant={variant} data-kpi-instrument={selection.instrument} data-kpi-points={String(prices.length)} className="flex h-full min-h-0 flex-col gap-1">
      {typeof lastPrice === 'number' && Number.isFinite(lastPrice) && (
        <KpiCard label={LAST_PRICE_LABEL} value={lastPrice} format={formatLastPrice} values={prices.length >= MIN_SPARKLINE_POINTS ? prices : []} sparklineVariant={variant} />
      )}
      {message && <p data-kpi-overlay="" role="status" className="rounded-sm bg-muted/60 px-2 py-1 text-xs text-muted-foreground">{message}</p>}
      <footer className="flex shrink-0 items-center justify-between gap-2 text-[0.6rem] leading-tight text-muted-foreground">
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
  defaultSize: { w: 12, h: 10 },
  supportedData: KPI_CARD_SUPPORTED_DATA,
  header: KpiCardHeader,
  body: KpiCardBody,
}
