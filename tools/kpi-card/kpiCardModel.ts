import type { ConnectorMetadata, DataCapability, DataSelection, DataType } from '../../contracts/index.ts'
import type { ModuleRegistry } from '../../app/registry.ts'
import type { SparklineVariant } from '../../ui/visualizations/sparklineGeometry.ts'

/** KPI Card Tool identity and supported data; mirrors the app/modules.ts metadata record. */
export const KPI_CARD_ID = 'kpi-card'
export const KPI_CARD_NAME = 'KPI Card'
export const KPI_CARD_SUPPORTED_DATA: readonly DataCapability[] = [{ dataType: 'trades', instruments: ['BTCUSDT'] }]
export const LAST_PRICE_VALUE = 'last-price'
export const LAST_PRICE_LABEL = 'Last Price'
export const SPARKLINE_VARIANTS: readonly SparklineVariant[] = ['line', 'area', 'bar']
export const DEFAULT_SPARKLINE_VARIANT: SparklineVariant = 'line'
export const MIN_SPARKLINE_POINTS = 2
const CONNECTOR_INSTRUMENT_LABELS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'binance-usdm': { BTCUSDT: 'BTCUSDT USD-M perpetual' },
  hyperliquid: { BTCUSDT: 'BTCUSDT USDC perpetual' },
  lighter: { BTCUSDT: 'BTCUSDT USDC perpetual' },
}
const DATA_TYPE_LABELS: Readonly<Record<DataType, string>> = { trades: 'Trades', candles: 'Candles' }
const VARIANT_LABELS: Readonly<Record<SparklineVariant, string>> = { line: 'Line', area: 'Area', bar: 'Bar' }

export type KpiCardValue = 'last-price'
export interface KpiCardSelection { connectorId: string; instrument: string; dataType: DataType | ''; value: KpiCardValue | '' }
export type KpiCardSelectionField = 'connectorId' | 'instrument' | 'dataType' | 'value'
export const EMPTY_KPI_CARD_SELECTION: KpiCardSelection = Object.freeze({ connectorId: '', instrument: '', dataType: '', value: '' })

export interface KpiMenuAvailability { readonly connector: boolean; readonly instrument: boolean; readonly dataType: boolean; readonly value: boolean }
export const KPI_MENU_REASONS = {
  connector: 'Select a Connector first.',
  instrument: 'Select a Connector first.',
  dataType: 'Select a Connector and Instrument first.',
  value: 'Select a Connector, Instrument and Data type first.',
} as const

/** Plan §7.2.1 order extended for KPI Card: Tool → Connector → Instrument → Data type → Value. */
export function kpiMenuAvailability(selection: KpiCardSelection): KpiMenuAvailability {
  const connector = selection.connectorId !== ''
  const instrument = connector && selection.instrument !== ''
  const dataType = instrument && selection.dataType !== ''
  return { connector: true, instrument: connector, dataType: instrument, value: dataType }
}

export function applyKpiSelection(current: KpiCardSelection, field: KpiCardSelectionField, value: string): KpiCardSelection {
  if (field === 'connectorId') return { ...EMPTY_KPI_CARD_SELECTION, connectorId: value }
  if (field === 'instrument') return { ...current, instrument: value, dataType: '', value: '' }
  if (field === 'dataType') return { ...current, dataType: value as DataType | '', value: '' }
  return { ...current, value: value as KpiCardValue | '' }
}

/** Completed shared Trades request, or undefined until Connector, Instrument, Trades and Last Price are chosen. */
export function kpiSelectionRequest(selection: KpiCardSelection): DataSelection | undefined {
  if (!selection.connectorId || !selection.instrument || selection.dataType !== 'trades' || selection.value !== LAST_PRICE_VALUE) return undefined
  return { connectorId: selection.connectorId, dataType: 'trades', instrument: selection.instrument }
}
/** Stable dependency key; identical selections share one engine stream key. */
export function kpiRequestKey(request: DataSelection | undefined): string {
  return request ? JSON.stringify([request.connectorId, request.dataType, request.instrument]) : ''
}

export interface KpiOption { readonly value: string; readonly label: string; readonly disabled: boolean; readonly reason?: string }
const connectorRecords = (registry: ModuleRegistry): ConnectorMetadata[] =>
  registry.list('connector').filter((record): record is ConnectorMetadata => record.type === 'connector')
const connectorRecord = (registry: ModuleRegistry, connectorId: string): ConnectorMetadata | undefined =>
  connectorRecords(registry).find((record) => record.id === connectorId)
const instrumentLabel = (connector: ConnectorMetadata, instrument: string): string =>
  CONNECTOR_INSTRUMENT_LABELS[connector.id]?.[instrument] ?? instrument

/** Compatible Connectors stay selectable; incompatible ones stay visible, disabled with the registry reason. */
export function kpiConnectorOptions(registry: ModuleRegistry): KpiOption[] {
  return connectorRecords(registry).map((record) => {
    const compatibility = registry.checkCompatibility(KPI_CARD_ID, record.id)
    return { value: record.id, label: record.displayName, disabled: !compatibility.compatible, reason: compatibility.compatible ? undefined : compatibility.reason }
  })
}
/** Connector instruments compatible with the Tool; unsupported ones remain listed disabled with a reason. */
export function kpiInstrumentOptions(registry: ModuleRegistry, connectorId: string): KpiOption[] {
  const connector = connectorRecord(registry, connectorId)
  if (!connector) return []
  const instruments: string[] = []
  for (const capability of connector.capabilities) for (const instrument of capability.instruments) if (!instruments.includes(instrument)) instruments.push(instrument)
  return instruments.map((instrument) => {
    const supported = KPI_CARD_SUPPORTED_DATA.some((capability) => capability.instruments.includes(instrument) && connector.capabilities.some((available) => available.dataType === capability.dataType && available.instruments.includes(instrument)))
    const label = instrumentLabel(connector, instrument)
    return { value: instrument, label, disabled: !supported, reason: supported ? undefined : `KPI Card does not support ${label} with connector "${connector.displayName}".` }
  })
}
/** Data types known to the Connector or Tool; unsupported pairings stay disabled with a reason. */
export function kpiDataTypeOptions(registry: ModuleRegistry, connectorId: string, instrument: string): KpiOption[] {
  const connector = connectorRecord(registry, connectorId)
  if (!connector) return []
  const types: DataType[] = []
  for (const capability of [...connector.capabilities, ...KPI_CARD_SUPPORTED_DATA]) if (!types.includes(capability.dataType)) types.push(capability.dataType)
  return types.map((dataType) => {
    const label = DATA_TYPE_LABELS[dataType]
    const supported = KPI_CARD_SUPPORTED_DATA.some((capability) => capability.dataType === dataType && capability.instruments.includes(instrument))
    if (!supported) return { value: dataType, label, disabled: true, reason: `KPI Card does not support ${label} for ${instrument || 'the selected instrument'}.` }
    const supplied = connector.capabilities.some((capability) => capability.dataType === dataType && capability.instruments.includes(instrument))
    return supplied ? { value: dataType, label, disabled: false } : { value: dataType, label, disabled: true, reason: `Connector "${connector.displayName}" does not supply ${label} for ${instrument}.` }
  })
}
/** KPI Card values; Last Price is the only value for Trades and waits for a completed data selection. */
export function kpiValueOptions(availability: KpiMenuAvailability): KpiOption[] {
  return [{ value: LAST_PRICE_VALUE, label: LAST_PRICE_LABEL, disabled: !availability.value, reason: availability.value ? undefined : KPI_MENU_REASONS.value }]
}
export const SPARKLINE_VARIANT_OPTIONS: readonly KpiOption[] = SPARKLINE_VARIANTS.map((value) => ({ value, label: VARIANT_LABELS[value], disabled: false }))

export interface KpiSeriesSampleLike { readonly price: number }
export interface KpiSeriesSnapshotLike { readonly samples: readonly KpiSeriesSampleLike[]; readonly lastPrice?: number }
export type KpiCardStatus = 'empty' | 'loading' | 'insufficient' | 'live' | 'error'
export const KPI_STATUS_LABELS: Readonly<Record<KpiCardStatus, string>> = { empty: 'Empty', loading: 'Loading', insufficient: 'Insufficient data', live: 'Live', error: 'Error' }
export const KPI_STATUS_MESSAGES: Readonly<Record<KpiCardStatus, string>> = {
  empty: 'Select Connector, Instrument, Data type and Value to load Last Price.',
  loading: 'Loading live Trades…',
  insufficient: 'Insufficient data for the Sparkline — collecting live Trades.',
  live: '',
  error: 'Live Trades failed to load.',
}
/** Loading until real points exist, insufficient until a Sparkline trend has at least two points. */
export function classifyKpiSeries(snapshot: KpiSeriesSnapshotLike | undefined): 'loading' | 'insufficient' | 'live' {
  if (!snapshot || snapshot.lastPrice === undefined || !Number.isFinite(snapshot.lastPrice)) return 'loading'
  return snapshot.samples.length >= MIN_SPARKLINE_POINTS ? 'live' : 'insufficient'
}
/** Shared prices are only cached for immutable (frozen) snapshot objects and sample arrays. */
const seriesPricesBySnapshot = new WeakMap<object, readonly number[]>()
/** Derives prices once per immutable shared snapshot; mutable fixtures keep fresh arrays. */
export function kpiSeriesPrices(snapshot: KpiSeriesSnapshotLike | undefined): readonly number[] {
  if (!snapshot) return []
  const cacheable = Object.isFrozen(snapshot) && Object.isFrozen(snapshot.samples)
  if (cacheable) {
    const cached = seriesPricesBySnapshot.get(snapshot)
    if (cached) return cached
  }
  const prices = snapshot.samples.map((sample) => sample.price)
  const result = cacheable ? Object.freeze(prices) : prices
  if (cacheable) seriesPricesBySnapshot.set(snapshot, result)
  return result
}
export interface KpiSeriesState { readonly status: KpiCardStatus; readonly snapshot?: KpiSeriesSnapshotLike; readonly message?: string }
/** Delivery guard: first error sticks for initial sync, a later trade clears it and resyncs, stopped listeners stay isolated. */
export function createKpiSeriesListener(apply: (state: KpiSeriesState) => void) {
  let active = true, failed = false
  const trade = (snapshot?: KpiSeriesSnapshotLike): void => { if (active) { failed = false; apply({ status: classifyKpiSeries(snapshot), snapshot }) } }
  const error = (error: unknown, snapshot?: KpiSeriesSnapshotLike): void => { if (active && !failed) { failed = true; apply({ status: 'error', snapshot, message: error instanceof Error ? error.message : undefined }) } }
  return { get syncAllowed(): boolean { return active && !failed }, trade, error, stop: () => { active = false } }
}
const LAST_PRICE_FORMAT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** Deterministic USDT Last Price formatting; non-finite values stay an em dash. */
export function formatLastPrice(price: number): string {
  return Number.isFinite(price) ? LAST_PRICE_FORMAT.format(price) : '—'
}
export function isSparklineVariant(value: string): value is SparklineVariant {
  return (SPARKLINE_VARIANTS as readonly string[]).includes(value)
}
export function parseSparklineVariant(value: string | null | undefined): SparklineVariant {
  return value && isSparklineVariant(value) ? value : DEFAULT_SPARKLINE_VARIANT
}
export function sparklineVariantLabel(variant: SparklineVariant): string {
  return VARIANT_LABELS[variant]
}
