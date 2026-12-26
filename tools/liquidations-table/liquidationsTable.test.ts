/** Deterministic Liquidations Table checks: bounded rows, formatting, selection, states, throttle, malformed drops, sharing and policy. */
// @ts-expect-error Node builtin resolves at runtime; the repo has no @types/node (same as existing tool tests).
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import type { Connector, ConnectorMetadata, Liquidation, LiquidationsListener, LiquidationsSubscription, TradesSubscription } from '../../contracts/index.ts'
import { createModuleRegistry } from '../../app/registry.ts'
import { createLiquidationsEngine } from '../../engine/index.ts'
import {
  EMPTY_LIQUIDATIONS_TABLE_SELECTION, EMPTY_LIQUIDATIONS_TABLE_STATE, LIQUIDATIONS_TABLE_CAPABILITY, LIQUIDATIONS_TABLE_ID, LIQUIDATIONS_TABLE_MENU_REASONS, LIQUIDATIONS_TABLE_METADATA, LIQUIDATIONS_TABLE_NAME,
  LIQUIDATIONS_TABLE_ROW_CAP, LIQUIDATIONS_TABLE_STATUS_LABELS, LIQUIDATIONS_TABLE_STATUS_MESSAGES, LIQUIDATIONS_TABLE_VALUE, LIQUIDATIONS_TABLE_VALUE_LABEL, LOADING_LIQUIDATIONS_TABLE_STATE, applyLiquidationsTableSelection,
  createLiquidationsTableBuffer, createLiquidationsTableDelivery, formatLiquidationNotional, formatLiquidationPrice, formatLiquidationQuantity, formatLiquidationTime, liquidationSideLabel, liquidationSideTone,
  liquidationsTableConnectorOptions, liquidationsTableDataTypeOptions, liquidationsTableInstrumentOptions, liquidationsTableMenuAvailability, liquidationsTableRequestKey, liquidationsTableSelectionRequest,
  liquidationsTableValueOptions, sanitiseLiquidation, toLiquidationsTableRows, type LiquidationsTableState,
} from './liquidationsTableModel.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (actual: unknown, expected: unknown, message: string) => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string) => eq(JSON.stringify(actual), JSON.stringify(expected), message)
const T0 = 1_700_000_000_000
const liq = (index: number, overrides: Partial<Liquidation> = {}): Liquidation => ({ timestamp: T0 + index, venue: 'binance-usdm', symbol: 'BTCUSDT', side: index % 2 === 0 ? 'long' : 'short', price: 67_432.1, quantity: 0.001, notional: 67.4321, ...overrides })

const withConnector = applyLiquidationsTableSelection(EMPTY_LIQUIDATIONS_TABLE_SELECTION, 'connectorId', 'binance-usdm'), withInstrument = applyLiquidationsTableSelection(withConnector, 'instrument', 'BTCUSDT')
const withType = applyLiquidationsTableSelection(withInstrument, 'dataType', 'liquidations'), complete = applyLiquidationsTableSelection(withType, 'value', LIQUIDATIONS_TABLE_VALUE)
same([liquidationsTableMenuAvailability(EMPTY_LIQUIDATIONS_TABLE_SELECTION), liquidationsTableMenuAvailability(withConnector), liquidationsTableMenuAvailability(withInstrument), liquidationsTableMenuAvailability(withType)], [
  { connector: true, instrument: false, dataType: false, value: false }, { connector: true, instrument: true, dataType: false, value: false }, { connector: true, instrument: true, dataType: true, value: false }, { connector: true, instrument: true, dataType: true, value: true },
], 'Connector -> Instrument -> Data type -> Value availability progresses one menu at a time')
eq(liquidationsTableSelectionRequest(withType), undefined, 'missing Value has no shared Liquidations request')
same(liquidationsTableSelectionRequest(complete), { connectorId: 'binance-usdm', dataType: 'liquidations', instrument: 'BTCUSDT' }, 'complete selection builds one shared Liquidations request')
same([applyLiquidationsTableSelection(complete, 'connectorId', 'binance-usdm'), applyLiquidationsTableSelection(complete, 'instrument', 'BAC'), applyLiquidationsTableSelection(complete, 'dataType', 'liquidations')], [{ connectorId: 'binance-usdm', instrument: '', dataType: '', value: '' }, { connectorId: 'binance-usdm', instrument: 'BAC', dataType: '', value: '' }, { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'liquidations', value: '' }], 'changing Connector, Instrument or Data type resets dependent choices')
same([liquidationsTableSelectionRequest({ ...complete, dataType: '' }), liquidationsTableSelectionRequest({ ...complete, value: '' }), liquidationsTableRequestKey(undefined)], [undefined, undefined, ''], 'incomplete selections never build a request and missing request has an empty key')
check(liquidationsTableRequestKey(liquidationsTableSelectionRequest(complete)) !== '', 'complete request has a stable non-empty key')

const baseConnector: ConnectorMetadata = { id: 'binance-usdm', displayName: 'Binance USD-M', type: 'connector', version: '0.1.0', author: 'test', capabilities: [{ dataType: 'trades', instruments: ['BTCUSDT'] }, { dataType: 'candles', instruments: ['BTCUSDT'] }] }
const liquidConnector: ConnectorMetadata = { ...baseConnector, extendedCapabilities: [LIQUIDATIONS_TABLE_CAPABILITY] } as ConnectorMetadata
const ethConnector: ConnectorMetadata = { id: 'eth-candles', displayName: 'ETH Candles', type: 'connector', version: '1.0.0', author: 'test', capabilities: [{ dataType: 'candles', instruments: ['ETHUSDT'] }] }
const registry = createModuleRegistry([LIQUIDATIONS_TABLE_METADATA, liquidConnector, ethConnector]), connectorOptions = liquidationsTableConnectorOptions(registry)
same(connectorOptions.map((option) => [option.value, option.label, option.disabled]), [['binance-usdm', 'Binance USD-M', false], ['eth-candles', 'ETH Candles', true]], 'registry lists Binance USD-M via extendedCapabilities metadata and disables incompatible Connectors')
check(connectorOptions[1].reason?.includes('liquidations-table') ?? false, 'incompatible Connector carries the registry reason')
same(liquidationsTableInstrumentOptions(registry, 'binance-usdm'), [{ value: 'BTCUSDT', label: 'BTCUSDT USD-M perpetual', disabled: false }], 'Binance USD-M lists BTCUSDT USD-M perpetual')
const dataTypes = liquidationsTableDataTypeOptions(registry, 'binance-usdm', 'BTCUSDT')
same(dataTypes.map((option) => [option.value, option.label, option.disabled]), [['trades', 'Trades', true], ['candles', 'Candles', true], ['liquidations', 'Liquidations', false]], 'only Liquidations data type is enabled and carries the label Liquidations')
check(dataTypes[0].reason?.includes('Liquidations Table does not support Trades') ?? false, 'unsupported Data type carries its reason')
same(liquidationsTableValueOptions(liquidationsTableMenuAvailability(withType)), [{ value: LIQUIDATIONS_TABLE_VALUE, label: LIQUIDATIONS_TABLE_VALUE_LABEL, disabled: false }], 'Latest Liquidations is available after data selection')
check(liquidationsTableValueOptions(liquidationsTableMenuAvailability(withInstrument))[0].disabled && liquidationsTableValueOptions(liquidationsTableMenuAvailability(withInstrument))[0].reason === LIQUIDATIONS_TABLE_MENU_REASONS.value, 'Value is unavailable with its reason before Data type selection')
const missingRegistry = createModuleRegistry([LIQUIDATIONS_TABLE_METADATA, baseConnector, ethConnector]), missingInstruments = liquidationsTableInstrumentOptions(missingRegistry, 'binance-usdm'), missingTypes = liquidationsTableDataTypeOptions(missingRegistry, 'binance-usdm', 'BTCUSDT')
check(missingInstruments[0]?.value === 'BTCUSDT' && missingInstruments[0].disabled && Boolean(missingInstruments[0].reason?.includes('Liquidations Table does not support')), 'a Connector without Liquidations capability keeps BTCUSDT disabled with reason')
check(missingTypes.find((option) => option.value === 'liquidations')?.disabled === true && (missingTypes.find((option) => option.value === 'liquidations')?.reason?.includes('does not supply Liquidations') ?? false), 'Liquidations data type stays disabled with reason without capability')
same([liquidationsTableConnectorOptions(missingRegistry).find((option) => option.value === 'eth-candles')?.disabled, liquidationsTableInstrumentOptions(registry, 'missing'), liquidationsTableDataTypeOptions(registry, 'missing', 'BTCUSDT')], [true, [], []], 'unsupported Connector reasons stay disabled and unknown Connectors have no options')
const lighterConnector: ConnectorMetadata = { id: 'lighter', displayName: 'Lighter', type: 'connector', version: '0.1.0', author: 'test', capabilities: [{ dataType: 'trades', instruments: ['BTCUSDT'] }], extendedCapabilities: [LIQUIDATIONS_TABLE_CAPABILITY] } as ConnectorMetadata
const lighterRegistry = createModuleRegistry([LIQUIDATIONS_TABLE_METADATA, liquidConnector, lighterConnector]), lighterOptions = liquidationsTableConnectorOptions(lighterRegistry)
same(lighterOptions.map((option) => [option.value, option.disabled]), [['binance-usdm', false], ['lighter', true]], 'Liquidations Table keeps Binance USD-M enabled and disables Lighter in the selector')
check(lighterOptions[1].reason?.includes('Binance USD-M') === true && lighterOptions[1].reason?.includes('Lighter Liquidations is deferred') === true, 'disabled Lighter Connector carries the deferred first-release reason')
same(lighterOptions.filter((option) => !option.disabled).map((option) => option.value), ['binance-usdm'], 'only Binance USD-M is selectable in the Liquidations Table Connector menu')
const lighterComplete = applyLiquidationsTableSelection(applyLiquidationsTableSelection(applyLiquidationsTableSelection(applyLiquidationsTableSelection(EMPTY_LIQUIDATIONS_TABLE_SELECTION, 'connectorId', 'lighter'), 'instrument', 'BTCUSDT'), 'dataType', 'liquidations'), 'value', LIQUIDATIONS_TABLE_VALUE)
same(liquidationsTableSelectionRequest(lighterComplete), undefined, 'a completed Lighter selection never reaches the Binance-only runtime or produces an unknown-connector error')

same(sanitiseLiquidation(liq(1)), liq(1), 'a valid Liquidation event is accepted unchanged')
const malformed: unknown[] = [null, undefined, 'bad', { ...liq(1), side: 'sideways' }, { ...liq(2), price: Number.NaN }, { ...liq(3), quantity: 0 }, { ...liq(4), notional: -1 }, { ...liq(5), timestamp: -1 }, { ...liq(6), symbol: '' }, { ...liq(7), timestamp: T0 + 0.5 }, { ...liq(8), timestamp: 8_640_000_000_000_001 }]
same(malformed.map((event) => sanitiseLiquidation(event)), malformed.map(() => null), 'malformed events including fractional/out-of-range timestamps are dropped without throwing')
const buffer = createLiquidationsTableBuffer(); same([buffer.capacity, LIQUIDATIONS_TABLE_ROW_CAP], [100, 100], 'default buffer cap is the 100-row bound')
for (let index = 0; index < 150; index += 1) buffer.push(liq(index))
const bounded = buffer.rows(); same([buffer.size(), bounded.length, bounded[0].timestamp, bounded[99].timestamp], [100, 100, T0 + 149, T0 + 50], 'buffer keeps the latest 100 rows newest first'); check(!bounded.some((row) => row.timestamp === T0 + 49), 'older rows are dropped from memory'); buffer.clear(); same([buffer.size(), buffer.rows()], [0, []], 'clear empties the bounded buffer')

same([formatLiquidationTime(T0 + 123), formatLiquidationTime(0), formatLiquidationTime(Number.NaN), formatLiquidationTime(-1)], ['22:13:20.123', '00:00:00.000', '—', '—'], 'UTC time keeps milliseconds and invalid timestamps stay em dashes')
same([formatLiquidationPrice(67432.1), formatLiquidationPrice(100000), formatLiquidationPrice(Number.POSITIVE_INFINITY), formatLiquidationPrice(-1)], ['67,432.10', '100,000.00', '—', '—'], 'Price formats two fixed decimals with grouping and rejects non-finite/negative values')
same([formatLiquidationQuantity(0.001), formatLiquidationQuantity(1234.5), formatLiquidationQuantity(Number.NaN), formatLiquidationNotional(10500.125), formatLiquidationNotional(Number.NaN)], ['0.001', '1,234.5', '—', '10,500.13', '—'], 'Quantity keeps grouping and trims trailing zeros while Notional formats quote currency')
same([liquidationSideLabel('long'), liquidationSideLabel('short'), liquidationSideTone('long'), liquidationSideTone('short')], ['Long', 'Short', 'var(--long)', 'var(--short)'], 'Side labels and tones use long and short tokens')
const viewRows = toLiquidationsTableRows([liq(1, { side: 'short', timestamp: T0 + 123, price: 67_432.1, quantity: 0.001, notional: 67.4321 }), liq(2)])
same([viewRows[0], viewRows[1].side, viewRows[1].tone], [{ key: `${T0 + 123}-0`, time: '22:13:20.123', side: 'Short', price: '67,432.10', quantity: '0.001', notional: '67.43', tone: 'var(--short)' }, 'Long', 'var(--long)'], 'row view formats Time, Side, Price, Quantity and Notional with semantic tones')
same([LIQUIDATIONS_TABLE_STATUS_LABELS.empty, LIQUIDATIONS_TABLE_STATUS_LABELS.loading, LIQUIDATIONS_TABLE_STATUS_LABELS.insufficient, LIQUIDATIONS_TABLE_STATUS_LABELS.live, LIQUIDATIONS_TABLE_STATUS_LABELS.error], ['Empty', 'Loading', 'Insufficient data', 'Live', 'Error'], 'status labels are explicit')
check([LIQUIDATIONS_TABLE_STATUS_MESSAGES.empty, LIQUIDATIONS_TABLE_STATUS_MESSAGES.loading, LIQUIDATIONS_TABLE_STATUS_MESSAGES.insufficient, LIQUIDATIONS_TABLE_STATUS_MESSAGES.error].every((message) => message.length > 0) && LIQUIDATIONS_TABLE_STATUS_MESSAGES.live === '', 'empty, loading, insufficient and error messages are explicit and live has no overlay')
same([EMPTY_LIQUIDATIONS_TABLE_STATE.status, LOADING_LIQUIDATIONS_TABLE_STATE.status], ['empty', 'loading'], 'initial empty and loading states are explicit')

let now = 0, nextTimer = 1
const timers = new Map<number, { at: number; run: () => void }>()
const scheduler = { schedule(callback: () => void, ms: number) { const id = nextTimer++; timers.set(id, { at: now + ms, run: callback }); return id }, cancel(handle: unknown) { timers.delete(handle as number) } }
const advance = (ms: number) => { now += ms; for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.run() } }
const states: LiquidationsTableState[] = [], delivery = createLiquidationsTableDelivery({ scheduler, onState: (state) => states.push(state) })
delivery.push(null); delivery.push({ ...liq(0), side: 'sideways' }); advance(99); eq(states.length, 0, 'malformed events stay buffered until the 100 ms throttle window elapses'); advance(1)
same([states.length, states[0].status, states[0].rows.length], [1, 'insufficient', 0], 'malformed-only events emit an explicit insufficient state with no rows')
for (let index = 0; index < 150; index += 1) delivery.push(liq(index))
advance(99); eq(states.length, 1, 'valid events stay buffered until the 100 ms throttle window elapses'); advance(1)
same([states.length, states[1].status, states[1].rows.length, states[1].rows[0].timestamp, states[1].rows[99].timestamp], [2, 'live', 100, T0 + 149, T0 + 50], 'one batched live snapshot of the latest 100 rows newest first is delivered per window')
delivery.push(null); delivery.push({ ...liq(200), price: Number.NaN }); advance(100); same([states.length, states[2].status, states[2].rows.length, states[2].rows[0].timestamp], [3, 'live', 100, T0 + 149], 'malformed events are dropped without disturbing bounded live rows')
delivery.error(new Error('socket closed')); same([states.length, states[3].status, states[3].message, states[3].rows[0].timestamp], [4, 'error', 'socket closed', T0 + 149], 'transport error emits an explicit error state that retains bounded rows')
delivery.error(new Error('still closed')); eq(states.length, 4, 'repeated error before a valid event is coalesced'); delivery.push(liq(150)); advance(100); same([states.length, states[4].status, states[4].message, states[4].rows[0].timestamp], [5, 'live', undefined, T0 + 150], 'a reconnected valid event clears the error and returns to live')
delivery.error(new Error('down again')); delivery.dispose(); delivery.push(liq(151)); delivery.error(new Error('ignored')); advance(200); check(states.length === 6 && states[5].status === 'error', 'later error stays reportable and disposed delivery ignores later events and errors')

const upstreamListeners: LiquidationsListener[] = []; let subscribeCalls = 0, activeUpstreams = 0
const upstreamConnector: Connector = {
  identity: { id: 'binance-usdm', displayName: 'Binance USD-M', version: '0.1.0', author: '0xViz' }, availableData: [], liquidationAvailableData: [LIQUIDATIONS_TABLE_CAPABILITY],
  subscribeTrades(): TradesSubscription { return { unsubscribe() {} } },
  subscribeLiquidations(_instrument, listener): LiquidationsSubscription {
    subscribeCalls += 1; activeUpstreams += 1; upstreamListeners.push(listener); let active = true
    return { unsubscribe() { if (!active) return; active = false; activeUpstreams -= 1 } }
  },
}
const engine = createLiquidationsEngine([upstreamConnector]), request = liquidationsTableSelectionRequest(complete), firstReceived: Liquidation[] = [], secondReceived: Liquidation[] = []
check(request !== undefined, 'complete selection produces a request for the shared engine'); const firstSub = engine.subscribeLiquidations(request!, { onLiquidation: (event) => firstReceived.push(event) }); eq(subscribeCalls, 1, 'first consumer starts one upstream Liquidations subscription')
const secondSub = engine.subscribeLiquidations(request!, { onLiquidation: (event) => secondReceived.push(event) }); same([subscribeCalls, activeUpstreams], [1, 1], 'second consumer shares the same upstream Liquidations subscription')
upstreamListeners[0].onLiquidation(liq(1)); check(firstReceived.length === 1 && secondReceived.length === 1 && firstReceived[0] === secondReceived[0], 'one normalised liquidation reaches both consumers')
firstSub.unsubscribe(); eq(activeUpstreams, 1, 'releasing one consumer keeps the shared upstream active'); upstreamListeners[0].onLiquidation(liq(2)); same([firstReceived.length, secondReceived.length], [1, 2], 'released consumer receives no further events while the other consumer stays live')
secondSub.unsubscribe(); eq(activeUpstreams, 0, 'releasing the last consumer stops the upstream subscription'); upstreamListeners[0].onLiquidation(liq(3)); eq(secondReceived.length, 2, 'stale upstream emissions after release are ignored')
const replacementSub = engine.subscribeLiquidations(request!, { onLiquidation: (event) => firstReceived.push(event) }); same([subscribeCalls, activeUpstreams], [2, 1], 'a new upstream starts after the last consumer released it'); upstreamListeners[1].onLiquidation(liq(4)); same([firstReceived.length, firstReceived[1].timestamp], [2, T0 + 4], 'replacement stream delivers its own events'); replacementSub.unsubscribe(); eq(activeUpstreams, 0, 'closing the replacement consumer stops the upstream once')

same([LIQUIDATIONS_TABLE_METADATA.id, LIQUIDATIONS_TABLE_METADATA.displayName, LIQUIDATIONS_TABLE_METADATA.type, LIQUIDATIONS_TABLE_METADATA.version, LIQUIDATIONS_TABLE_METADATA.author, LIQUIDATIONS_TABLE_METADATA.capabilities], [LIQUIDATIONS_TABLE_ID, LIQUIDATIONS_TABLE_NAME, 'tool', '0.1.0', '0xViz', [LIQUIDATIONS_TABLE_CAPABILITY]], 'metadata declares identity and the Liquidations BTCUSDT capability')
check(LIQUIDATIONS_TABLE_ID === 'liquidations-table' && LIQUIDATIONS_TABLE_NAME === 'Liquidations Table' && LIQUIDATIONS_TABLE_VALUE === 'latest-liquidations', 'stable identity, display name and Value match the preset contract')
const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8'), toolSource = read('./LiquidationsTableTool.tsx'), tableSource = read('../../ui/liquidations-table/LiquidationsTable.tsx'), previewSource = read('../../ui/liquidations-table/preview.html')
check(!/(?:from|import\()\s*['"]ccxt/i.test(toolSource) && !/new WebSocket|EventSource|fetch\(/.test(toolSource), 'Liquidations Table Tool has no static CCXT import or direct exchange connection')
check(toolSource.includes('createLiquidationsEngine([createBinanceUsdmConnector()])') && toolSource.includes('subscribeLiquidations'), 'Liquidations Table Tool uses the shared Binance USD-M Liquidations engine')
check(toolSource.includes('export function liquidationsTableRegistration()') && toolSource.includes('LIQUIDATIONS_TABLE_METADATA') && !toolSource.includes('preview.html'), 'registration helper exposes metadata and Tool for INT-6 without importing the preview')
check(!toolSource.includes('Math.random') && !toolSource.includes('demo'), 'Liquidations Table Tool ships no synthetic product data')
check(tableSource.includes('data-liquidations-table=""') && tableSource.includes('data-liquidations-row=""') && ['Time', 'Side', 'Price', 'Quantity', 'Notional'].every((heading) => tableSource.includes(`>${heading}</th>`)), 'presentational table renders bounded rows with Time, Side, Price, Quantity and Notional columns')
check(['tabular-nums', 'text-right', 'text-left', 'text-muted-foreground', 'bg-card', 'text-card-foreground', 'border-border', 'style={{ color: row.tone }}'].every((token) => tableSource.includes(token)) && !/#[0-9a-fA-F]{3,8}\b/.test(tableSource), 'Liquidations Table uses semantic theme tokens and tabular alignment without raw hex colours')
check(tableSource.includes('text-xs') && ['px-2', 'py-1.5', 'h-7'].every((token) => tableSource.includes(token)) && !tableSource.includes('text-[0.65rem]') && !tableSource.includes('py-0.5'), 'Liquidations Table matches 0xDeck table typography, sticky header height and cell spacing')
check(toolSource.includes("from '../../ui/primitives/select.tsx'") && toolSource.includes('SelectTrigger') && !toolSource.includes('<select ') && toolSource.includes('option.disabled ? `${option.label} — ${option.reason}` : option.label'), 'Liquidations Table header controls use F0 Select primitives and keep disabled options with their reasons')
check(toolSource.includes('text-xs leading-tight text-muted-foreground') && !toolSource.includes('text-[0.6rem]') && !toolSource.includes('text-[0.65rem]'), 'Liquidations Table footer uses the 12px muted token')
const controlsRow = toolSource.match(/data-liquidations-table-controls=""[^>]*className="([^"]*)"/)?.[1] ?? ''
const selectTriggerClass = toolSource.match(/SELECT_TRIGGER_CLASS = '([^']*)'/)?.[1] ?? ''
const liquidationsDragArea = toolSource.match(/data-widget-drag-area=""[^>]*className="([^"]*)"/)?.[1] ?? ''
check(toolSource.includes('defaultSize: { w: 18, h: 12 }') && controlsRow.includes('flex-nowrap') && controlsRow.includes('overflow-x-auto') && !controlsRow.includes('flex-wrap') && !toolSource.includes('scrollbar') && selectTriggerClass.includes('w-[5.25rem]') && selectTriggerClass.includes('shrink-0') && toolSource.includes('<SelectValue'), 'Liquidations Table keeps its 18×12 default and one non-wrapping scrollable fixed-width select row without icon collapse')
check(!controlsRow.includes('flex-1') && controlsRow.includes('min-w-0') && controlsRow.includes('shrink'), 'Liquidations Table control row shrinks instead of consuming the reserved header drag area')
check(liquidationsDragArea.includes('min-w-6') && liquidationsDragArea.includes('flex-1') && liquidationsDragArea.includes('self-stretch') && liquidationsDragArea.includes('cursor-grab') && liquidationsDragArea.includes('active:cursor-grabbing') && /data-widget-drag-area="" aria-hidden="true"/.test(toolSource) && !/data-widget-drag-area=""[^>]*(?:role=|tabindex=|title=|aria-label=)/.test(toolSource), 'Liquidations Table reserves a non-interactive flexible grab area after its controls without misleading accessibility semantics')
check(toolSource.indexOf('data-liquidations-table-controls=""') < toolSource.indexOf('data-widget-drag-area=""') && /<\/div>\s*<span data-widget-drag-area=""[\s\S]*?<\/>/.test(toolSource.slice(toolSource.indexOf('export function LiquidationsTableHeader'), toolSource.indexOf('/** Tool Body:'))), 'Liquidations Table Header returns controls first followed by the drag area before the Container close button')
check(previewSource.includes('data-preview-harness') && previewSource.includes('data-preview-theme') && previewSource.includes('data-liquidations-table') && previewSource.includes('extendedCapabilities'), 'local-only preview harness is present and uses extendedCapabilities metadata shape')
const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { hydrateLiquidationsTableWidgetState, liquidationsTableWidgetRuntimePatch, ensureLiquidationsTableWidgetState, retainLiquidationsTableWidgetInstance, releaseLiquidationsTableWidgetInstance, updateLiquidationsTableWidgetState } = await server.ssrLoadModule('/tools/liquidations-table/LiquidationsTableTool.tsx')
  const { applyWidgetRuntimePatch } = await server.ssrLoadModule('/container/widgetRuntime.ts')
  const { Container } = await server.ssrLoadModule('/container/Container.tsx')
  const { BTC_LIQUIDATIONS_TABLE_PRESET } = await server.ssrLoadModule('/workspace/presets/model.ts')
  const presetWidget = BTC_LIQUIDATIONS_TABLE_PRESET.widget, emptyState = { selection: EMPTY_LIQUIDATIONS_TABLE_SELECTION }
  const presetState = hydrateLiquidationsTableWidgetState(presetWidget)
  same(presetState, { selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'liquidations', value: LIQUIDATIONS_TABLE_VALUE } }, 'BTC Liquidations Table preset restores its Binance USD-M BTCUSDT Liquidations selection')
  same(liquidationsTableSelectionRequest(presetState.selection), { connectorId: 'binance-usdm', dataType: 'liquidations', instrument: 'BTCUSDT' }, 'restored Liquidations preset auto-loads its shared Liquidations request')
  same(hydrateLiquidationsTableWidgetState(undefined), emptyState, 'manual Liquidations Table without a WidgetConfig stays empty')
  same(hydrateLiquidationsTableWidgetState({ ...presetWidget, toolId: 'trades-table' }), emptyState, 'mismatched Tool WidgetConfig falls back to empty Liquidations state')
  same(hydrateLiquidationsTableWidgetState({ ...presetWidget, connectorId: 'lighter' }), emptyState, 'deferred Lighter Liquidations preset falls back safely to empty and keeps the Binance-only rule')
  same(hydrateLiquidationsTableWidgetState({ ...presetWidget, connectorId: 'hyperliquid' }), emptyState, 'incompatible preset Connector falls back to empty Liquidations state')
  same(hydrateLiquidationsTableWidgetState({ ...presetWidget, instrument: 'ETHUSDT' }), { selection: { connectorId: 'binance-usdm', instrument: '', dataType: '', value: '' } }, 'unsupported preset Instrument stops hydration at the Connector')
  same(hydrateLiquidationsTableWidgetState({ ...presetWidget, dataType: 'trades' }), { selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: '', value: '' } }, 'unsupported preset Data type stops before Value')
  same(hydrateLiquidationsTableWidgetState({ ...presetWidget, settings: { value: 'bogus' } }), { selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'liquidations', value: '' } }, 'invalid preset Value falls back safely')
  const changed = { selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'liquidations', value: LIQUIDATIONS_TABLE_VALUE } }
  const patch = liquidationsTableWidgetRuntimePatch(changed)
  same(patch, { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'liquidations', settings: { value: LIQUIDATIONS_TABLE_VALUE } }, 'Liquidations Table user changes serialize to a selection and settings patch')
  const seeded = { ...presetWidget, settings: { ...presetWidget.settings, keep: true } }, persisted = applyWidgetRuntimePatch(seeded, patch)
  check(persisted && persisted.connectorId === 'binance-usdm' && persisted.instrument === 'BTCUSDT' && persisted.dataType === 'liquidations' && persisted.settings.value === LIQUIDATIONS_TABLE_VALUE && persisted.settings.keep === true && persisted.requiredModules.length === 2, 'runtime patch persists Liquidations changes and preserves unrelated settings and modules')
  same(hydrateLiquidationsTableWidgetState(persisted), changed, 'reload hydration restores persisted Liquidations changes')
  same(liquidationsTableWidgetRuntimePatch({ selection: { connectorId: 'binance-usdm', instrument: '', dataType: '', value: '' } }), { connectorId: 'binance-usdm', instrument: null, dataType: null, settings: { value: '' } }, 'partial Liquidations selection emits explicit null deletions so canonical WidgetConfig storage stays valid')
  const remountId = 'ds3-liq-remount', remountPreset = { ...presetWidget, containerId: remountId }, remountWidget = { ...remountPreset, dataType: undefined, settings: {} }
  const currentRemount = () => updateLiquidationsTableWidgetState(remountId, (current) => current)
  ensureLiquidationsTableWidgetState(remountId, remountPreset)
  updateLiquidationsTableWidgetState(remountId, (current) => ({ ...current, selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'liquidations', value: '' } }))
  ensureLiquidationsTableWidgetState(remountId, remountWidget)
  same(currentRemount(), hydrateLiquidationsTableWidgetState(remountWidget), 'same-ID imported Liquidations Table WidgetConfig seed rehydrates over stale state')
  releaseLiquidationsTableWidgetInstance(remountId)
  ensureLiquidationsTableWidgetState(remountId, remountPreset)
  same(currentRemount(), presetState, 'same-ID Liquidations Table teardown and remount hydrates the fresh preset seed')
  retainLiquidationsTableWidgetInstance(remountId); retainLiquidationsTableWidgetInstance(remountId)
  releaseLiquidationsTableWidgetInstance(remountId)
  same(currentRemount(), presetState, 'one Liquidations Table consumer unmount keeps shared Header/Body state')
  releaseLiquidationsTableWidgetInstance(remountId)
  ensureLiquidationsTableWidgetState(remountId, remountPreset)
  same(currentRemount(), presetState, 'StrictMode-style final Liquidations Table teardown and remount rehydrates the seed')
  const clearConnector = { selection: applyLiquidationsTableSelection(presetState.selection, 'connectorId', '') }
  const clearConnectorWidget = applyWidgetRuntimePatch(seeded, liquidationsTableWidgetRuntimePatch(clearConnector))
  check(clearConnectorWidget && !('connectorId' in clearConnectorWidget) && !('instrument' in clearConnectorWidget) && !('dataType' in clearConnectorWidget) && clearConnectorWidget.settings.value === '' && clearConnectorWidget.settings.keep === true && clearConnectorWidget.requiredModules.length === 2, 'clearing Liquidations Table Connector deletes stale optional fields and keeps unrelated settings and modules')
  same(hydrateLiquidationsTableWidgetState(clearConnectorWidget), clearConnector, 'cleared Liquidations Table Connector reloads exactly')
  const clearInstrument = { selection: applyLiquidationsTableSelection(presetState.selection, 'instrument', '') }
  const clearInstrumentWidget = applyWidgetRuntimePatch(seeded, liquidationsTableWidgetRuntimePatch(clearInstrument))
  check(clearInstrumentWidget && clearInstrumentWidget.connectorId === 'binance-usdm' && !('instrument' in clearInstrumentWidget) && !('dataType' in clearInstrumentWidget) && clearInstrumentWidget.settings.value === '', 'clearing Liquidations Table Instrument deletes stale dependents while keeping Connector')
  same(hydrateLiquidationsTableWidgetState(clearInstrumentWidget), clearInstrument, 'cleared Liquidations Table Instrument reloads exactly')
  const clearDataType = { selection: applyLiquidationsTableSelection(presetState.selection, 'dataType', '') }
  const clearDataTypeWidget = applyWidgetRuntimePatch(seeded, liquidationsTableWidgetRuntimePatch(clearDataType))
  check(clearDataTypeWidget && clearDataTypeWidget.connectorId === 'binance-usdm' && clearDataTypeWidget.instrument === 'BTCUSDT' && !('dataType' in clearDataTypeWidget) && clearDataTypeWidget.settings.value === '', 'clearing Liquidations Table Data type deletes stale dependents while keeping parent selections')
  same(hydrateLiquidationsTableWidgetState(clearDataTypeWidget), clearDataType, 'cleared Liquidations Table Data type reloads exactly')
  ensureLiquidationsTableWidgetState(remountId, clearConnectorWidget); releaseLiquidationsTableWidgetInstance(remountId); ensureLiquidationsTableWidgetState(remountId, clearConnectorWidget)
  same(currentRemount(), clearConnector, 'cleared Liquidations Table state stays cleared after same-ID reload remount')
  const html = renderToStaticMarkup(createElement(Container, { id: 'ds3-liq-preset', title: BTC_LIQUIDATIONS_TABLE_PRESET.container.title, widget: { ...presetWidget, containerId: 'ds3-liq-preset' }, onClose: () => {} }))
  const liquidationsHeaderHtml = html.match(/<header[\s\S]*?<\/header>/)?.[0] ?? ''
  check(liquidationsHeaderHtml.includes('container-drag-handle') && liquidationsHeaderHtml.indexOf('data-liquidations-table-controls=""') < liquidationsHeaderHtml.indexOf('data-widget-drag-area=""') && liquidationsHeaderHtml.indexOf('data-widget-drag-area=""') < liquidationsHeaderHtml.indexOf('container-close') && liquidationsHeaderHtml.includes(`aria-label="Close ${BTC_LIQUIDATIONS_TABLE_PRESET.container.title}"`), 'hosted Liquidations Table Header keeps controls, reserved drag area and accessible close button in Container drag-handle order')
  check(/data-widget-drag-area="" aria-hidden="true"/.test(liquidationsHeaderHtml) && !/data-widget-drag-area=""[^>]*(?:role=|tabindex=|title=|aria-label=)/.test(liquidationsHeaderHtml), 'hosted Liquidations Table drag area stays non-interactive with no misleading label or role')
  const selectedLabel = (label: string): string => `<span data-slot="select-value" style="pointer-events:none">${label}</span>`
  check(html.includes('data-liquidations-table-instrument="BTCUSDT"') && ['Connector', 'Instrument', 'Data type', 'Value'].every((label) => html.includes(`aria-label="${label}"`)) && ['Binance USD-M', 'BTCUSDT USD-M perpetual', 'Liquidations', LIQUIDATIONS_TABLE_VALUE_LABEL].every((label) => html.includes(selectedLabel(label))), 'hosted Liquidations Header controls and Body restore the BTC Liquidations Table preset selections')
  const blankHtml = renderToStaticMarkup(createElement(Container, { id: 'ds3-liq-blank', title: 'Liquidations Table', onClose: () => {} }))
  check(blankHtml.includes('data-liquidations-table-instrument=""') && ['Connector', 'Instrument', 'Data type', 'Value'].every((label) => blankHtml.includes(selectedLabel(label))) && !blankHtml.includes(selectedLabel('BTCUSDT USD-M perpetual')) && blankHtml.includes('aria-label="Connector" data-liquidations-table-menu="connector"'), 'manual Liquidations Container stays empty and keeps its F0 Connector selector while the deferred Lighter reason stays in the disabled menu option')
  check(toolSource.includes('useWidgetRuntime') && toolSource.includes('instanceSeeds.get(instanceId)') && toolSource.includes('ensureLiquidationsTableWidgetState(instanceId, widget)') && toolSource.includes('retainLiquidationsTableWidgetInstance(instanceId)') && toolSource.includes('releaseLiquidationsTableWidgetInstance(instanceId)') && toolSource.includes('persistWidget(liquidationsTableWidgetRuntimePatch(updateLiquidationsTableWidgetState(instanceId, change)))'), 'Liquidations Table keys hydration to logical instance lifetime and persists user updates without hydration loops')
} finally {
  await server.close()
}
console.log(`PASS: liquidations table checks (${checks} assertions)`)
