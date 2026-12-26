import type { ConnectorMetadata, DataCapability, Liquidation, LiquidationCapability, LiquidationSide, ToolMetadata } from '../../contracts/index.ts'
import type { ModuleRegistry } from '../../app/registry.ts'
export const LIQUIDATIONS_TABLE_ID = 'liquidations-table', LIQUIDATIONS_TABLE_NAME = 'Liquidations Table', LIQUIDATIONS_TABLE_VERSION = '0.1.0', LIQUIDATIONS_TABLE_AUTHOR = '0xViz'
export const LIQUIDATIONS_TABLE_CAPABILITY: LiquidationCapability = { dataType: 'liquidations', instruments: ['BTCUSDT'] }
/** Base Tool/Registry metadata types predate extended Liquidations capabilities; declare it unchanged at runtime for INT-1/INT-6. */
export const LIQUIDATIONS_TABLE_SUPPORTED_DATA = [LIQUIDATIONS_TABLE_CAPABILITY] as unknown as readonly DataCapability[]
export const LIQUIDATIONS_TABLE_METADATA: ToolMetadata = {
  id: LIQUIDATIONS_TABLE_ID, displayName: LIQUIDATIONS_TABLE_NAME, type: 'tool', version: LIQUIDATIONS_TABLE_VERSION, author: LIQUIDATIONS_TABLE_AUTHOR, capabilities: LIQUIDATIONS_TABLE_SUPPORTED_DATA,
}
export const LIQUIDATIONS_TABLE_VALUE = 'latest-liquidations', LIQUIDATIONS_TABLE_VALUE_LABEL = 'Latest Liquidations', LIQUIDATIONS_TABLE_ROW_CAP = 100, LIQUIDATIONS_TABLE_FLUSH_MS = 100
/** Connector IDs wired into the Liquidations Table runtime engine for the first release; metadata-only Liquidations connectors stay disabled. */
const LIQUIDATIONS_TABLE_RUNTIME_CONNECTOR_IDS: readonly string[] = ['binance-usdm']
const liquidationsTableRuntimeSupports = (connectorId: string): boolean => LIQUIDATIONS_TABLE_RUNTIME_CONNECTOR_IDS.includes(connectorId)
const INSTRUMENT_LABELS: Readonly<Record<string, string>> = { BTCUSDT: 'BTCUSDT USD-M perpetual' }
const DATA_TYPE_LABELS: Readonly<Record<string, string>> = { trades: 'Trades', candles: 'Candles', liquidations: 'Liquidations' }
const instrumentLabel = (instrument: string): string => INSTRUMENT_LABELS[instrument] ?? instrument
export type LiquidationsTableValue = 'latest-liquidations'
export type LiquidationsTableDataType = 'liquidations' | ''
export interface LiquidationsTableSelection { connectorId: string; instrument: string; dataType: LiquidationsTableDataType; value: LiquidationsTableValue | '' }
export type LiquidationsTableSelectionField = 'connectorId' | 'instrument' | 'dataType' | 'value'
export const EMPTY_LIQUIDATIONS_TABLE_SELECTION: LiquidationsTableSelection = Object.freeze({ connectorId: '', instrument: '', dataType: '', value: '' })
export interface LiquidationsTableMenuAvailability { readonly connector: boolean; readonly instrument: boolean; readonly dataType: boolean; readonly value: boolean }
export const LIQUIDATIONS_TABLE_MENU_REASONS = { connector: 'Select a Connector first.', instrument: 'Select a Connector first.', dataType: 'Select a Connector and Instrument first.', value: 'Select a Connector, Instrument and Data type first.' } as const
export function liquidationsTableMenuAvailability(selection: LiquidationsTableSelection): LiquidationsTableMenuAvailability {
  const connector = selection.connectorId !== '', instrument = connector && selection.instrument !== '', dataType = instrument && selection.dataType !== ''
  return { connector: true, instrument: connector, dataType: instrument, value: dataType }
}
export function applyLiquidationsTableSelection(current: LiquidationsTableSelection, field: LiquidationsTableSelectionField, value: string): LiquidationsTableSelection {
  if (field === 'connectorId') return { ...EMPTY_LIQUIDATIONS_TABLE_SELECTION, connectorId: value }
  if (field === 'instrument') return { ...current, instrument: value, dataType: '', value: '' }
  if (field === 'dataType') return { ...current, dataType: value === LIQUIDATIONS_TABLE_CAPABILITY.dataType ? 'liquidations' : '', value: '' }
  return { ...current, value: value === LIQUIDATIONS_TABLE_VALUE ? value : '' }
}
export interface LiquidationsTableRequest { connectorId: string; dataType: 'liquidations'; instrument: string }
export function liquidationsTableSelectionRequest(selection: LiquidationsTableSelection): LiquidationsTableRequest | undefined {
  return liquidationsTableRuntimeSupports(selection.connectorId) && selection.instrument && selection.dataType === 'liquidations' && selection.value === LIQUIDATIONS_TABLE_VALUE ? { connectorId: selection.connectorId, dataType: 'liquidations', instrument: selection.instrument } : undefined
}
export const liquidationsTableRequestKey = (request: LiquidationsTableRequest | undefined): string => (request ? JSON.stringify([request.connectorId, request.dataType, request.instrument]) : '')
export interface LiquidationsTableOption { readonly value: string; readonly label: string; readonly disabled: boolean; readonly reason?: string }
type ConnectorCapability = { readonly dataType: string; readonly instruments: readonly string[] }
type ConnectorMetadataExtensions = { readonly extendedCapabilities?: readonly ConnectorCapability[]; readonly liquidationAvailableData?: readonly ConnectorCapability[] }
const connectorRecords = (registry: ModuleRegistry): ConnectorMetadata[] => registry.list('connector').filter((record): record is ConnectorMetadata => record.type === 'connector')
const connectorRecord = (registry: ModuleRegistry, connectorId: string): ConnectorMetadata | undefined => connectorRecords(registry).find((record) => record.id === connectorId)
const connectorCapabilities = (connector: ConnectorMetadata): readonly ConnectorCapability[] => {
  const extensions = connector as unknown as ConnectorMetadataExtensions, extended = [...(extensions.extendedCapabilities ?? []), ...(extensions.liquidationAvailableData ?? [])]
  return extended.length > 0 ? [...connector.capabilities, ...extended] : connector.capabilities
}
const connectorSupports = (connector: ConnectorMetadata, capability: ConnectorCapability): boolean => connectorCapabilities(connector).some((available) => available.dataType === capability.dataType && capability.instruments.some((instrument) => available.instruments.includes(instrument)))
export function liquidationsTableConnectorOptions(registry: ModuleRegistry): LiquidationsTableOption[] {
  const toolRegistered = registry.list('tool').some((record) => record.id === LIQUIDATIONS_TABLE_ID)
  return connectorRecords(registry).map((record) => {
    const compatibility = registry.checkCompatibility(LIQUIDATIONS_TABLE_ID, record.id), supported = toolRegistered && connectorSupports(record, LIQUIDATIONS_TABLE_CAPABILITY)
    if (!compatibility.compatible && !supported) return { value: record.id, label: record.displayName, disabled: true, reason: compatibility.reason }
    if (!liquidationsTableRuntimeSupports(record.id)) return { value: record.id, label: record.displayName, disabled: true, reason: `Liquidations Table only supports Binance USD-M in the first release; ${record.displayName} Liquidations is deferred.` }
    return { value: record.id, label: record.displayName, disabled: false }
  })
}
export function liquidationsTableInstrumentOptions(registry: ModuleRegistry, connectorId: string): LiquidationsTableOption[] {
  const connector = connectorRecord(registry, connectorId); if (!connector) return []
  const capabilities = connectorCapabilities(connector), instruments: string[] = []
  for (const capability of capabilities) for (const instrument of capability.instruments) if (!instruments.includes(instrument)) instruments.push(instrument)
  return instruments.map((instrument) => { const supported = LIQUIDATIONS_TABLE_CAPABILITY.instruments.includes(instrument) && capabilities.some((capability) => capability.dataType === LIQUIDATIONS_TABLE_CAPABILITY.dataType && capability.instruments.includes(instrument)); return { value: instrument, label: instrumentLabel(instrument), disabled: !supported, reason: supported ? undefined : `Liquidations Table does not support ${instrumentLabel(instrument)} with connector "${connector.displayName}".` } })
}
export function liquidationsTableDataTypeOptions(registry: ModuleRegistry, connectorId: string, instrument: string): LiquidationsTableOption[] {
  const connector = connectorRecord(registry, connectorId); if (!connector) return []
  const capabilities = connectorCapabilities(connector), types: string[] = []
  for (const capability of [...capabilities, LIQUIDATIONS_TABLE_CAPABILITY]) if (!types.includes(capability.dataType)) types.push(capability.dataType)
  return types.map((dataType) => {
    const label = DATA_TYPE_LABELS[dataType] ?? dataType, supported = dataType === LIQUIDATIONS_TABLE_CAPABILITY.dataType && LIQUIDATIONS_TABLE_CAPABILITY.instruments.includes(instrument)
    if (!supported) return { value: dataType, label, disabled: true, reason: `Liquidations Table does not support ${label} for ${instrument || 'the selected instrument'}.` }
    return capabilities.some((capability) => capability.dataType === dataType && capability.instruments.includes(instrument)) ? { value: dataType, label, disabled: false } : { value: dataType, label, disabled: true, reason: `Connector "${connector.displayName}" does not supply ${label} for ${instrument}.` }
  })
}
export const liquidationsTableValueOptions = (availability: LiquidationsTableMenuAvailability): LiquidationsTableOption[] => [{ value: LIQUIDATIONS_TABLE_VALUE, label: LIQUIDATIONS_TABLE_VALUE_LABEL, disabled: !availability.value, reason: availability.value ? undefined : LIQUIDATIONS_TABLE_MENU_REASONS.value }]
export type LiquidationsTableStatus = 'empty' | 'loading' | 'insufficient' | 'live' | 'error'
export const LIQUIDATIONS_TABLE_STATUS_LABELS: Readonly<Record<LiquidationsTableStatus, string>> = { empty: 'Empty', loading: 'Loading', insufficient: 'Insufficient data', live: 'Live', error: 'Error' }
export const LIQUIDATIONS_TABLE_STATUS_MESSAGES: Readonly<Record<LiquidationsTableStatus, string>> = {
  empty: 'Select Connector, Instrument, Data type and Value to load Liquidations.', loading: 'Loading live Liquidations…', insufficient: 'Insufficient data — no valid Liquidation events yet.', live: '', error: 'Live Liquidations failed to load.',
}
export interface LiquidationsTableState { readonly status: LiquidationsTableStatus; readonly rows: readonly Liquidation[]; readonly message?: string }
export const EMPTY_LIQUIDATIONS_TABLE_STATE: LiquidationsTableState = Object.freeze({ status: 'empty' as const, rows: Object.freeze([]) })
export const LOADING_LIQUIDATIONS_TABLE_STATE: LiquidationsTableState = Object.freeze({ status: 'loading' as const, rows: Object.freeze([]) })
/** Validates one untrusted liquidation event; malformed values are dropped without throwing. */
export function sanitiseLiquidation(raw: unknown): Liquidation | null {
  if (typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Partial<Liquidation>, positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0
  if (typeof candidate.timestamp !== 'number' || !Number.isSafeInteger(candidate.timestamp) || candidate.timestamp < 0 || candidate.timestamp > 8_640_000_000_000_000 || (candidate.side !== 'long' && candidate.side !== 'short')) return null
  if (typeof candidate.venue !== 'string' || candidate.venue === '' || typeof candidate.symbol !== 'string' || candidate.symbol === '') return null
  if (!positive(candidate.price) || !positive(candidate.quantity) || !positive(candidate.notional)) return null
  return { timestamp: candidate.timestamp, venue: candidate.venue, symbol: candidate.symbol, side: candidate.side, price: candidate.price, quantity: candidate.quantity, notional: candidate.notional }
}
export interface LiquidationsTableBuffer { readonly capacity: number; push(liquidation: Liquidation): void; size(): number; rows(): readonly Liquidation[]; clear(): void }
/** Bounded ring buffer that returns the latest rows newest first. */
export function createLiquidationsTableBuffer(capacity: number = LIQUIDATIONS_TABLE_ROW_CAP): LiquidationsTableBuffer {
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error('Liquidations Table buffer capacity must be a positive integer.')
  const slots = new Array<Liquidation | undefined>(capacity); let next = 0, length = 0
  return {
    capacity, push(liquidation) { slots[next] = liquidation; next = (next + 1) % capacity; if (length < capacity) length += 1 }, size: () => length,
    rows() { const rows: Liquidation[] = []; for (let offset = 1; offset <= length; offset += 1) { const row = slots[(next - offset + capacity) % capacity]; if (row) rows.push(row) } return rows },
    clear() { slots.fill(undefined); next = 0; length = 0 },
  }
}
export interface LiquidationsTableScheduler { schedule(callback: () => void, ms: number): unknown; cancel(handle: unknown): void }
const DEFAULT_SCHEDULER: LiquidationsTableScheduler = { schedule: (callback, ms) => setTimeout(callback, ms), cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>) }
export interface LiquidationsTableDeliveryOptions { capacity?: number; flushMs?: number; onState: (state: LiquidationsTableState) => void; scheduler?: LiquidationsTableScheduler }
export interface LiquidationsTableDelivery { push(liquidation: unknown): void; error(error: unknown): void; dispose(): void }
/** Buffers valid events, drops malformed ones and delivers throttled live snapshots; errors stick until a valid event arrives. */
export function createLiquidationsTableDelivery({ capacity = LIQUIDATIONS_TABLE_ROW_CAP, flushMs = LIQUIDATIONS_TABLE_FLUSH_MS, onState, scheduler = DEFAULT_SCHEDULER }: LiquidationsTableDeliveryOptions): LiquidationsTableDelivery {
  const buffer = createLiquidationsTableBuffer(capacity); let disposed = false, failed = false, pending = false, dropped = false, handle: unknown
  const cancel = (): void => { if (!pending) return; pending = false; scheduler.cancel(handle); handle = undefined }
  const schedule = (): void => {
    if (pending || disposed) return
    pending = true; handle = scheduler.schedule(() => {
      pending = false; handle = undefined; if (disposed) return
      if (buffer.size() > 0) { failed = false; dropped = false; onState({ status: 'live', rows: buffer.rows() }); return }
      if (dropped) { dropped = false; onState({ status: 'insufficient', rows: [] }) }
    }, flushMs)
  }
  return {
    push(liquidation) {
      if (disposed) return
      const valid = sanitiseLiquidation(liquidation)
      if (!valid) { if (!failed) { dropped = true; schedule() }; return }
      failed = false; buffer.push(valid); schedule()
    },
    error(error) { if (disposed || failed) return; failed = true; cancel(); onState({ status: 'error', rows: buffer.rows(), message: error instanceof Error ? error.message : undefined }) },
    dispose() { disposed = true; cancel() },
  }
}
const PRICE_FORMAT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const QUANTITY_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 5 })
const pad = (value: number, length: number): string => String(value).padStart(length, '0')
export function formatLiquidationTime(timestamp: number): string {
  const date = new Date(timestamp)
  return Number.isFinite(timestamp) && timestamp >= 0 && !Number.isNaN(date.getTime()) ? `${pad(date.getUTCHours(), 2)}:${pad(date.getUTCMinutes(), 2)}:${pad(date.getUTCSeconds(), 2)}.${pad(date.getUTCMilliseconds(), 3)}` : '—'
}
const formatNonNegative = (format: Intl.NumberFormat, value: number): string => (Number.isFinite(value) && value >= 0 ? format.format(value) : '—')
export const formatLiquidationPrice = (price: number): string => formatNonNegative(PRICE_FORMAT, price), formatLiquidationQuantity = (quantity: number): string => formatNonNegative(QUANTITY_FORMAT, quantity), formatLiquidationNotional = (notional: number): string => formatNonNegative(PRICE_FORMAT, notional)
export const liquidationSideLabel = (side: LiquidationSide): string => (side === 'long' ? 'Long' : 'Short'), liquidationSideTone = (side: LiquidationSide): string => (side === 'long' ? 'var(--long)' : 'var(--short)')
export interface LiquidationsTableRowView { readonly key: string; readonly time: string; readonly side: string; readonly price: string; readonly quantity: string; readonly notional: string; readonly tone: string }
export function toLiquidationsTableRows(rows: readonly Liquidation[]): LiquidationsTableRowView[] {
  return rows.map((row, index) => ({ key: `${row.timestamp}-${index}`, time: formatLiquidationTime(row.timestamp), side: liquidationSideLabel(row.side), price: formatLiquidationPrice(row.price), quantity: formatLiquidationQuantity(row.quantity), notional: formatLiquidationNotional(row.notional), tone: liquidationSideTone(row.side) }))
}
