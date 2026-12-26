import type { ConnectorMetadata, DataCapability, DataSelection, DataType, Trade, TradeSide } from '../../contracts/index.ts'
import type { ModuleRegistry } from '../../app/registry.ts'
/** Trades Table Tool identity, selection, bounded rows and formatting; mirrors the app/modules.ts metadata record. */
export const TRADES_TABLE_ID = 'trades-table'
export const TRADES_TABLE_NAME = 'Trades Table'
export const TRADES_TABLE_SUPPORTED_DATA: readonly DataCapability[] = [{ dataType: 'trades', instruments: ['BTCUSDT'] }]
export const TRADES_TABLE_VALUE = 'latest-trades'
export const TRADES_TABLE_VALUE_LABEL = 'Latest 100 Trades'
export const TRADES_TABLE_ROW_CAP = 100
export const TRADES_TABLE_FLUSH_MS = 100
const CONNECTOR_INSTRUMENT_LABELS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'binance-usdm': { BTCUSDT: 'BTCUSDT USD-M perpetual' },
  hyperliquid: { BTCUSDT: 'BTCUSDT USDC perpetual' },
  lighter: { BTCUSDT: 'BTCUSDT USDC perpetual' },
}
const DATA_TYPE_LABELS: Readonly<Record<DataType, string>> = { trades: 'Trades', candles: 'Candles' }
export type TradesTableValue = 'latest-trades'
export interface TradesTableSelection { connectorId: string; instrument: string; dataType: DataType | ''; value: TradesTableValue | '' }
export type TradesTableSelectionField = 'connectorId' | 'instrument' | 'dataType' | 'value'
export const EMPTY_TRADES_TABLE_SELECTION: TradesTableSelection = Object.freeze({ connectorId: '', instrument: '', dataType: '', value: '' })
export interface TradesTableMenuAvailability { readonly connector: boolean; readonly instrument: boolean; readonly dataType: boolean; readonly value: boolean }
export const TRADES_TABLE_MENU_REASONS = { connector: 'Select a Connector first.', instrument: 'Select a Connector first.', dataType: 'Select a Connector and Instrument first.', value: 'Select a Connector, Instrument and Data type first.' } as const
export function tradesTableMenuAvailability(selection: TradesTableSelection): TradesTableMenuAvailability {
  const connector = selection.connectorId !== '', instrument = connector && selection.instrument !== '', dataType = instrument && selection.dataType !== ''
  return { connector: true, instrument: connector, dataType: instrument, value: dataType }
}
export function applyTradesTableSelection(current: TradesTableSelection, field: TradesTableSelectionField, value: string): TradesTableSelection {
  if (field === 'connectorId') return { ...EMPTY_TRADES_TABLE_SELECTION, connectorId: value }
  if (field === 'instrument') return { ...current, instrument: value, dataType: '', value: '' }
  if (field === 'dataType') return { ...current, dataType: value as DataType | '', value: '' }
  return { ...current, value: value as TradesTableValue | '' }
}
export function tradesTableSelectionRequest(selection: TradesTableSelection): DataSelection | undefined {
  return selection.connectorId && selection.instrument && selection.dataType === 'trades' && selection.value === TRADES_TABLE_VALUE ? { connectorId: selection.connectorId, dataType: 'trades', instrument: selection.instrument } : undefined
}
export function tradesTableRequestKey(request: DataSelection | undefined): string {
  return request ? JSON.stringify([request.connectorId, request.dataType, request.instrument]) : ''
}
export interface TradesTableOption { readonly value: string; readonly label: string; readonly disabled: boolean; readonly reason?: string }
const connectorRecords = (registry: ModuleRegistry): ConnectorMetadata[] => registry.list('connector').filter((record): record is ConnectorMetadata => record.type === 'connector')
const connectorRecord = (registry: ModuleRegistry, connectorId: string): ConnectorMetadata | undefined => connectorRecords(registry).find((record) => record.id === connectorId)
const instrumentLabel = (connector: ConnectorMetadata, instrument: string): string =>
  CONNECTOR_INSTRUMENT_LABELS[connector.id]?.[instrument] ?? instrument
export function tradesTableConnectorOptions(registry: ModuleRegistry): TradesTableOption[] {
  return connectorRecords(registry).map((record) => { const compatibility = registry.checkCompatibility(TRADES_TABLE_ID, record.id); return { value: record.id, label: record.displayName, disabled: !compatibility.compatible, reason: compatibility.compatible ? undefined : compatibility.reason } })
}
export function tradesTableInstrumentOptions(registry: ModuleRegistry, connectorId: string): TradesTableOption[] {
  const connector = connectorRecord(registry, connectorId)
  if (!connector) return []
  const instruments: string[] = []
  for (const capability of connector.capabilities) for (const instrument of capability.instruments) if (!instruments.includes(instrument)) instruments.push(instrument)
  return instruments.map((instrument) => {
    const supported = TRADES_TABLE_SUPPORTED_DATA.some((capability) => capability.instruments.includes(instrument) && connector.capabilities.some((available) => available.dataType === capability.dataType && available.instruments.includes(instrument)))
    const label = instrumentLabel(connector, instrument)
    return { value: instrument, label, disabled: !supported, reason: supported ? undefined : `Trades Table does not support ${label} with connector "${connector.displayName}".` }
  })
}
export function tradesTableDataTypeOptions(registry: ModuleRegistry, connectorId: string, instrument: string): TradesTableOption[] {
  const connector = connectorRecord(registry, connectorId)
  if (!connector) return []
  const types: DataType[] = []
  for (const capability of [...connector.capabilities, ...TRADES_TABLE_SUPPORTED_DATA]) if (!types.includes(capability.dataType)) types.push(capability.dataType)
  return types.map((dataType) => {
    const label = DATA_TYPE_LABELS[dataType]
    if (!TRADES_TABLE_SUPPORTED_DATA.some((capability) => capability.dataType === dataType && capability.instruments.includes(instrument))) return { value: dataType, label, disabled: true, reason: `Trades Table does not support ${label} for ${instrument || 'the selected instrument'}.` }
    const supplied = connector.capabilities.some((capability) => capability.dataType === dataType && capability.instruments.includes(instrument))
    return supplied ? { value: dataType, label, disabled: false } : { value: dataType, label, disabled: true, reason: `Connector "${connector.displayName}" does not supply ${label} for ${instrument}.` }
  })
}
export function tradesTableValueOptions(availability: TradesTableMenuAvailability): TradesTableOption[] {
  return [{ value: TRADES_TABLE_VALUE, label: TRADES_TABLE_VALUE_LABEL, disabled: !availability.value, reason: availability.value ? undefined : TRADES_TABLE_MENU_REASONS.value }]
}
export interface TradesTableBuffer { readonly capacity: number; push(trade: Trade): void; size(): number; rows(): readonly Trade[]; clear(): void }
export function createTradesTableBuffer(capacity: number = TRADES_TABLE_ROW_CAP): TradesTableBuffer {
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error('Trades Table buffer capacity must be a positive integer.')
  const slots = new Array<Trade | undefined>(capacity)
  let next = 0, length = 0
  return {
    capacity,
    push(trade) { slots[next] = trade; next = (next + 1) % capacity; if (length < capacity) length += 1 },
    size: () => length,
    rows() { const rows: Trade[] = []; for (let offset = 1; offset <= length; offset += 1) { const row = slots[(next - offset + capacity) % capacity]; if (row) rows.push(row) } return rows },
    clear() { slots.fill(undefined); next = 0; length = 0 },
  }
}
export type TradesTableStatus = 'empty' | 'loading' | 'live' | 'error'
export const TRADES_TABLE_STATUS_LABELS: Readonly<Record<TradesTableStatus, string>> = { empty: 'Empty', loading: 'Loading', live: 'Live', error: 'Error' }
export const TRADES_TABLE_STATUS_MESSAGES: Readonly<Record<TradesTableStatus, string>> = { empty: 'Select Connector, Instrument, Data type and Value to load Trades.', loading: 'Loading live Trades…', live: '', error: 'Live Trades failed to load.' }
export interface TradesTableState { readonly status: TradesTableStatus; readonly rows: readonly Trade[]; readonly message?: string }
export const EMPTY_TRADES_TABLE_STATE: TradesTableState = Object.freeze({ status: 'empty' as const, rows: Object.freeze([]) })
export const LOADING_TRADES_TABLE_STATE: TradesTableState = Object.freeze({ status: 'loading' as const, rows: Object.freeze([]) })
export interface TradesTableScheduler { schedule(callback: () => void, ms: number): unknown; cancel(handle: unknown): void }
const DEFAULT_SCHEDULER: TradesTableScheduler = { schedule: (callback, ms) => setTimeout(callback, ms), cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>) }
export interface TradesTableDeliveryOptions { capacity?: number; flushMs?: number; onState: (state: TradesTableState) => void; scheduler?: TradesTableScheduler }
export interface TradesTableDelivery { push(trade: Trade): void; error(error: unknown): void; dispose(): void }
/** Buffers live trades and delivers throttled live snapshots; errors stick until a reconnected trade arrives. */
export function createTradesTableDelivery({ capacity = TRADES_TABLE_ROW_CAP, flushMs = TRADES_TABLE_FLUSH_MS, onState, scheduler = DEFAULT_SCHEDULER }: TradesTableDeliveryOptions): TradesTableDelivery {
  const buffer = createTradesTableBuffer(capacity)
  let disposed = false, failed = false, pending = false, handle: unknown
  const cancel = (): void => { if (!pending) return; pending = false; scheduler.cancel(handle); handle = undefined }
  const schedule = (): void => {
    if (pending || disposed) return
    pending = true
    handle = scheduler.schedule(() => { pending = false; handle = undefined; if (disposed) return; failed = false; onState({ status: 'live', rows: buffer.rows() }) }, flushMs)
  }
  return {
    push(trade) { if (disposed) return; buffer.push(trade); schedule() },
    error(error) { if (disposed || failed) return; failed = true; cancel(); onState({ status: 'error', rows: buffer.rows(), message: error instanceof Error ? error.message : undefined }) },
    dispose() { disposed = true; cancel() },
  }
}
const PRICE_FORMAT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const QUANTITY_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 5 })
const pad = (value: number, length: number): string => String(value).padStart(length, '0')
export function formatTradeTime(timestamp: number): string {
  const date = new Date(timestamp)
  return Number.isFinite(timestamp) && timestamp >= 0 && !Number.isNaN(date.getTime()) ? `${pad(date.getUTCHours(), 2)}:${pad(date.getUTCMinutes(), 2)}:${pad(date.getUTCSeconds(), 2)}.${pad(date.getUTCMilliseconds(), 3)}` : '—'
}
export const formatTradePrice = (price: number): string => (Number.isFinite(price) ? PRICE_FORMAT.format(price) : '—')
export const formatTradeQuantity = (quantity: number): string => (Number.isFinite(quantity) ? QUANTITY_FORMAT.format(quantity) : '—')
export const tradeSideLabel = (side: TradeSide): string => (side === 'buy' ? 'Buy' : 'Sell')
export const tradeSideTone = (side: TradeSide): string => (side === 'buy' ? 'text-up' : 'text-down')
export interface TradesTableRowView { readonly key: string; readonly time: string; readonly price: string; readonly quantity: string; readonly side: string; readonly tone: string }
export function toTradesTableRows(trades: readonly Trade[]): TradesTableRowView[] {
  return trades.map((trade) => ({ key: `${trade.timestamp}-${trade.tradeId}`, time: formatTradeTime(trade.timestamp), price: formatTradePrice(trade.price), quantity: formatTradeQuantity(trade.quantity), side: tradeSideLabel(trade.side), tone: tradeSideTone(trade.side) }))
}
