/** Deterministic Trades Table checks: bounded rows, formatting, selection, throttled delivery, states, sharing and policy. */
// @ts-ignore project test harness lacks @types/node declarations
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import type { Connector, ConnectorMetadata, Trade, TradesListener } from '../../contracts/index.ts'
import { MODULE_METADATA, moduleRegistry } from '../../app/modules.ts'
import { createModuleRegistry } from '../../app/registry.ts'
import { createTradesEngine } from '../../engine/index.ts'
import { EMPTY_KPI_CARD_SELECTION, KPI_CARD_ID, LAST_PRICE_VALUE, applyKpiSelection, kpiRequestKey, kpiSelectionRequest } from '../kpi-card/kpiCardModel.ts'
import {
  EMPTY_TRADES_TABLE_SELECTION, EMPTY_TRADES_TABLE_STATE, LOADING_TRADES_TABLE_STATE, TRADES_TABLE_ID, TRADES_TABLE_MENU_REASONS, TRADES_TABLE_NAME,
  TRADES_TABLE_ROW_CAP, TRADES_TABLE_STATUS_LABELS, TRADES_TABLE_STATUS_MESSAGES, TRADES_TABLE_SUPPORTED_DATA, TRADES_TABLE_VALUE,
  TRADES_TABLE_VALUE_LABEL, applyTradesTableSelection, createTradesTableBuffer, createTradesTableDelivery, formatTradePrice, formatTradeQuantity,
  formatTradeTime, toTradesTableRows, tradeSideLabel, tradeSideTone, tradesTableConnectorOptions, tradesTableDataTypeOptions, tradesTableInstrumentOptions,
  tradesTableMenuAvailability, tradesTableRequestKey, tradesTableSelectionRequest, tradesTableValueOptions, type TradesTableState,
} from './tradesTableModel.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (actual: unknown, expected: unknown, message: string) => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string) => eq(JSON.stringify(actual), JSON.stringify(expected), message)
const trade = (index: number, overrides: Partial<Trade> = {}): Trade => ({ timestamp: 1700000000123 + index, venue: 'binance-usdm', symbol: 'BTCUSDT', price: 67432.1, quantity: 0.001, side: index % 2 === 0 ? 'buy' : 'sell', tradeId: String(index), ...overrides })

same(tradesTableMenuAvailability(EMPTY_TRADES_TABLE_SELECTION), { connector: true, instrument: false, dataType: false, value: false }, 'blank Trades Table enables Connector only')
const withConnector = applyTradesTableSelection(EMPTY_TRADES_TABLE_SELECTION, 'connectorId', 'binance-usdm')
same(tradesTableMenuAvailability(withConnector), { connector: true, instrument: true, dataType: false, value: false }, 'Connector enables Instrument')
const withInstrument = applyTradesTableSelection(withConnector, 'instrument', 'BTCUSDT')
same(tradesTableMenuAvailability(withInstrument), { connector: true, instrument: true, dataType: true, value: false }, 'Instrument enables Data type')
const withType = applyTradesTableSelection(withInstrument, 'dataType', 'trades')
same(tradesTableMenuAvailability(withType), { connector: true, instrument: true, dataType: true, value: true }, 'Data type enables Value')
eq(tradesTableSelectionRequest(withType), undefined, 'missing Value has no shared Trades request')
const complete = applyTradesTableSelection(withType, 'value', TRADES_TABLE_VALUE)
same(tradesTableSelectionRequest(complete), { connectorId: 'binance-usdm', dataType: 'trades', instrument: 'BTCUSDT' }, 'complete selection builds one shared Trades request')
same([applyTradesTableSelection(complete, 'connectorId', 'binance-usdm'), applyTradesTableSelection(complete, 'instrument', 'BTCUSDT'), applyTradesTableSelection(complete, 'dataType', 'trades')], [{ connectorId: 'binance-usdm', instrument: '', dataType: '', value: '' }, { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: '', value: '' }, { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'trades', value: '' }], 'changing Connector, Instrument or Data type resets dependent choices')
same([tradesTableSelectionRequest({ ...complete, dataType: 'candles' }), tradesTableSelectionRequest({ ...complete, value: '' })], [undefined, undefined], 'incomplete selections never build a Trades Table request')

same(tradesTableConnectorOptions(moduleRegistry).map((option) => [option.value, option.label, option.disabled]), [
  ['binance-usdm', 'Binance USD-M', false], ['hyperliquid', 'Hyperliquid', false], ['lighter', 'Lighter', false],
  ['marketlens', 'MarketLens Hyperliquid L4', true], ['mdv', 'Market Data Vault', true], ['polymarket', 'Polymarket', true],
], 'registry lists Binance USD-M, Hyperliquid and Lighter as compatible Trades Connectors and keeps extended-only Connectors disabled')
check(tradesTableConnectorOptions(moduleRegistry).filter((option) => option.disabled).every((option) => option.reason?.includes('declares no available data') === true), 'disabled Connectors carry the registry compatibility reason')
same(tradesTableInstrumentOptions(moduleRegistry, 'binance-usdm'), [{ value: 'BTCUSDT', label: 'BTCUSDT USD-M perpetual', disabled: false }], 'Binance USD-M lists BTCUSDT USD-M perpetual')
same(tradesTableInstrumentOptions(moduleRegistry, 'hyperliquid'), [{ value: 'BTCUSDT', label: 'BTCUSDT USDC perpetual', disabled: false }], 'Hyperliquid lists BTCUSDT USDC perpetual for its base Trades capability')
same(tradesTableInstrumentOptions(moduleRegistry, 'lighter'), [{ value: 'BTCUSDT', label: 'BTCUSDT USDC perpetual', disabled: false }], 'Lighter lists BTCUSDT USDC perpetual for its base Trades capability')
const dataTypes = tradesTableDataTypeOptions(moduleRegistry, 'binance-usdm', 'BTCUSDT')
same(dataTypes.map((o) => [o.value, o.label, o.disabled]), [['trades', 'Trades', false], ['candles', 'Candles', true]], 'Trades is enabled and Candles is unavailable')
check(dataTypes[1].reason?.includes('Trades Table does not support Candles') ?? false, 'unsupported Data type carries its reason')
same(tradesTableDataTypeOptions(moduleRegistry, 'lighter', 'BTCUSDT').map((o) => [o.value, o.label, o.disabled]), [['trades', 'Trades', false]], 'Lighter offers only its supplied Trades data type')
same(tradesTableValueOptions(tradesTableMenuAvailability(withType)), [{ value: TRADES_TABLE_VALUE, label: TRADES_TABLE_VALUE_LABEL, disabled: false }], 'Latest 100 Trades is available after data selection')
check(tradesTableValueOptions(tradesTableMenuAvailability(withInstrument))[0].disabled && tradesTableValueOptions(tradesTableMenuAvailability(withInstrument))[0].reason === TRADES_TABLE_MENU_REASONS.value, 'Value is unavailable with its reason before Data type selection')
const ethCandles: ConnectorMetadata = { id: 'eth-candles', displayName: 'ETH Candles', type: 'connector', version: '1.0.0', author: 'test', capabilities: [{ dataType: 'candles', instruments: ['ETHUSDT'] }] }
const customRegistry = createModuleRegistry([...MODULE_METADATA, ethCandles])
check(tradesTableConnectorOptions(customRegistry).some((o) => o.value === 'eth-candles' && o.disabled && Boolean(o.reason?.includes('trades-table'))), 'incompatible Connector stays listed disabled with registry reason')
check(tradesTableInstrumentOptions(customRegistry, 'eth-candles').some((o) => o.value === 'ETHUSDT' && o.disabled && Boolean(o.reason?.includes('Trades Table does not support'))), 'incompatible Instrument stays listed disabled with reason')
same([tradesTableDataTypeOptions(customRegistry, 'eth-candles', 'BTCUSDT').map((o) => o.disabled), tradesTableInstrumentOptions(customRegistry, 'missing')], [[true, true], []], 'unsupported Data types stay disabled with reasons and unknown Connectors have no Instrument options')

const buffer = createTradesTableBuffer()
same([buffer.capacity, TRADES_TABLE_ROW_CAP], [100, 100], 'default buffer cap is the 100-row bound')
for (let index = 0; index < 150; index += 1) buffer.push(trade(index))
const bounded = buffer.rows()
same([buffer.size(), bounded.length, bounded[0].tradeId, bounded[99].tradeId], [100, 100, '149', '50'], 'buffer keeps the latest 100 rows newest first')
check(!bounded.some((row) => row.tradeId === '49'), 'older trades are dropped from memory')
same([formatTradeTime(1700000000123), formatTradeTime(0)], ['22:13:20.123', '00:00:00.000'], 'UTC trade time keeps milliseconds and formats epoch deterministically')
same([formatTradeTime(Number.NaN), formatTradeTime(-1), formatTradePrice(Number.POSITIVE_INFINITY), formatTradeQuantity(Number.NaN)], ['—', '—', '—', '—'], 'non-finite and negative values stay em dashes')
same([formatTradePrice(67432.1), formatTradePrice(100000)], ['67,432.10', '100,000.00'], 'Price formats two fixed decimals with grouping')
same([formatTradeQuantity(0.001), formatTradeQuantity(1234.5)], ['0.001', '1,234.5'], 'Quantity keeps grouping and trims trailing zeros')
same([tradeSideLabel('buy'), tradeSideLabel('sell'), tradeSideTone('buy'), tradeSideTone('sell')], ['Buy', 'Sell', 'text-up', 'text-down'], 'Side labels and tones use up and down tokens')
const viewRows = toTradesTableRows([trade(1, { timestamp: 1700000000123, price: 67432.1, quantity: 0.001, side: 'sell' }), trade(2)])
same(viewRows, [{ key: '1700000000123-1', time: '22:13:20.123', price: '67,432.10', quantity: '0.001', side: 'Sell', tone: 'text-down' }, { key: '1700000000125-2', time: '22:13:20.125', price: '67,432.10', quantity: '0.001', side: 'Buy', tone: 'text-up' }], 'row view formats Time, Price, Quantity and Side in supplied order')
same([TRADES_TABLE_STATUS_LABELS, [TRADES_TABLE_STATUS_MESSAGES.empty.length > 0, TRADES_TABLE_STATUS_MESSAGES.loading.length > 0, TRADES_TABLE_STATUS_MESSAGES.error.length > 0, TRADES_TABLE_STATUS_MESSAGES.live === ''], EMPTY_TRADES_TABLE_STATE.status, LOADING_TRADES_TABLE_STATE.status], [{ empty: 'Empty', loading: 'Loading', live: 'Live', error: 'Error' }, [true, true, true, true], 'empty', 'loading'], 'status labels, explicit messages and initial empty/loading states are explicit')

let now = 0, nextTimer = 1
const timers = new Map<number, { at: number; run: () => void }>()
const scheduler = { schedule(callback: () => void, ms: number) { const id = nextTimer++; timers.set(id, { at: now + ms, run: callback }); return id }, cancel(handle: unknown) { timers.delete(handle as number) } }
const advance = (ms: number) => { now += ms; for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.run() } }
const states: TradesTableState[] = []
const delivery = createTradesTableDelivery({ scheduler, onState: (state) => states.push(state) })
for (let index = 0; index < 150; index += 1) delivery.push(trade(index))
advance(99)
eq(states.length, 0, 'trades stay buffered until the 100 ms throttle window elapses')
advance(1)
same([states.length, states[0].status, states[0].rows.length, states[0].rows[0].tradeId], [1, 'live', 100, '149'], 'one batched live snapshot of the latest 100 rows is delivered per window')
for (let index = 150; index < 155; index += 1) delivery.push(trade(index))
advance(100)
check(states.length === 2 && states[1].rows[0].tradeId === '154', 'later trades coalesce into one subsequent batch')
delivery.error(new Error('socket closed'))
same([states.length, states[2].status, states[2].message, states[2].rows[0].tradeId], [3, 'error', 'socket closed', '154'], 'transport error emits an explicit error state that retains bounded rows')
delivery.error(new Error('still closed'))
eq(states.length, 3, 'repeated error before a trade is coalesced')
delivery.push(trade(155)); advance(100)
same([states[3].status, states[3].message, states[3].rows[0].tradeId], ['live', undefined, '155'], 'a reconnected trade clears the error and returns to live')
delivery.error(new Error('down again')); delivery.dispose(); delivery.push(trade(156)); delivery.error(new Error('ignored')); advance(200)
same([states.length, states[4].status], [5, 'error'], 'later error stays reportable and disposed delivery ignores later trades and errors')

const upstreamListeners: TradesListener[] = []
let subscribeCalls = 0, activeUpstreams = 0
const upstreamConnector: Connector = {
  identity: { id: 'binance-usdm', displayName: 'Binance USD-M', version: '0.1.0', author: '0xViz' },
  availableData: [{ dataType: 'trades', instruments: ['BTCUSDT'] }],
  subscribeTrades(_instrument, listener) {
    subscribeCalls += 1; activeUpstreams += 1; upstreamListeners.push(listener)
    let active = true
    return { unsubscribe() { if (!active) return; active = false; activeUpstreams -= 1 } }
  },
}
const engine = createTradesEngine([upstreamConnector])
const kpiRequest = kpiSelectionRequest(applyKpiSelection(applyKpiSelection(applyKpiSelection(applyKpiSelection(EMPTY_KPI_CARD_SELECTION, 'connectorId', 'binance-usdm'), 'instrument', 'BTCUSDT'), 'dataType', 'trades'), 'value', LAST_PRICE_VALUE))
const tableRequest = tradesTableSelectionRequest(complete)
check(kpiRequest !== undefined && tableRequest !== undefined && kpiRequestKey(kpiRequest) === tradesTableRequestKey(tableRequest) && JSON.stringify(kpiRequest) === JSON.stringify(tableRequest), 'KPI Card and Trades Table request builders build the same shared Trades request and key')
const kpiReceived: Trade[] = [], tableReceived: Trade[] = []
const kpiSub = engine.subscribeTrades(kpiRequest, { onTrade: (received) => kpiReceived.push(received) })
eq(subscribeCalls, 1, 'KPI Card starts one upstream Trades subscription')
const tableSub = engine.subscribeTrades(tableRequest, { onTrade: (received) => tableReceived.push(received) })
same([subscribeCalls, activeUpstreams], [1, 1], 'Trades Table reuses the same upstream Trades subscription')
upstreamListeners[0].onTrade(trade(1))
check(kpiReceived.length === 1 && tableReceived.length === 1 && kpiReceived[0] === tableReceived[0], 'one normalised trade is delivered to both Tools without per-widget processing')
tableSub.unsubscribe()
eq(activeUpstreams, 1, 'closing Trades Table leaves the KPI Card upstream live')
upstreamListeners[0].onTrade(trade(2))
same([kpiReceived.length, tableReceived.length], [2, 1], 'remaining Tool keeps receiving trades after the other closes')
kpiSub.unsubscribe()
eq(activeUpstreams, 0, 'closing the last consumer closes the upstream subscription')
upstreamListeners[0].onTrade(trade(3))
eq(kpiReceived.length, 2, 'released consumers receive no further trades')
const kpiSub2 = engine.subscribeTrades(kpiRequest, { onTrade: (received) => kpiReceived.push(received) })
const tableSub2 = engine.subscribeTrades(tableRequest, { onTrade: (received) => tableReceived.push(received) })
same([subscribeCalls, activeUpstreams], [2, 1], 'a new upstream starts after the last consumer released it and both Tools share it')
upstreamListeners[1].onTrade(trade(4)); kpiSub2.unsubscribe()
eq(activeUpstreams, 1, 'closing KPI Card leaves Trades Table live')
upstreamListeners[1].onTrade(trade(5))
same([tableReceived.length, tableReceived[2].tradeId], [3, '5'], 'Trades Table keeps receiving trades after the KPI Card closes')
tableSub2.unsubscribe(); eq(activeUpstreams, 0, 'closing the last Trades Table closes the upstream')

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const metadata = MODULE_METADATA.find((record) => record.id === TRADES_TABLE_ID)
check(metadata?.type === 'tool' && metadata.displayName === TRADES_TABLE_NAME && metadata.version === '0.1.0' && metadata.author === '0xViz', 'Trades Table metadata stays registered')
same(metadata?.capabilities, TRADES_TABLE_SUPPORTED_DATA, 'Tool supportedData matches registry metadata capabilities')
check(moduleRegistry.checkCompatibility(TRADES_TABLE_ID, 'binance-usdm').compatible, 'Trades Table is compatible with Binance USD-M Trades BTCUSDT')
const toolSource = read('./TradesTableTool.tsx'), kpiToolSource = read('../kpi-card/KpiCardTool.tsx'), tableSource = read('../../ui/trades-table/TradesTable.tsx'), containerSource = read('../../container/Container.tsx'), modulesSource = read('../../app/modules.ts')
check(!/(?:from|import\()\s*['"]ccxt/i.test(toolSource) && !/new WebSocket|EventSource|fetch\(/.test(toolSource), 'Trades Table Tool has no static CCXT import or direct exchange connection')
check(!toolSource.includes('createTradesEngine(') && !toolSource.includes('createBinanceUsdmConnector('), 'Trades Table Tool creates no second engine or connector')
check(toolSource.includes("import { tradesEngine } from '../kpi-card/KpiCardTool.tsx'") && toolSource.includes('subscribeTrades'), 'Trades Table Tool reuses the shared KPI Card module-level Trades engine')
check(!toolSource.includes('Math.random') && !toolSource.includes('demo'), 'Trades Table Tool ships no synthetic product data')
check(kpiToolSource.includes("import { connectorEngines } from '../chart/connectorRuntime.ts'") && kpiToolSource.includes('export const tradesEngine = connectorEngines.trades') && !kpiToolSource.includes('createTradesEngine(') && !kpiToolSource.includes('createBinanceUsdmConnector('), 'KPI Card Tool exports the shared multi-connector Trades engine without creating a second engine')
check(containerSource.includes('import { TradesTableTool }') && containerSource.includes('HOSTED_TOOLS: readonly Tool[] = [TradesTableTool'), 'Container hosts Trades Table first so Canvas defaults to it')
check(modulesSource.includes("id: 'trades-table'") && !modulesSource.includes('TradesTableTool'), 'static registry metadata loads no Trades Table implementation')
check(tableSource.includes('data-trades-table=""') && tableSource.includes('data-trades-row=""') && ['Time', 'Price', 'Quantity', 'Side'].every((heading) => tableSource.includes(`>${heading}</th>`)), 'Trades Table component renders bounded rows with Time, Price, Quantity and Side columns')
check(['tabular-nums', 'text-right', 'text-left', 'text-muted-foreground', 'bg-card', 'text-card-foreground', 'border-border'].every((token) => tableSource.includes(token)) && tableSource.includes('${row.tone}') && !/#[0-9a-fA-F]{3,8}\b/.test(tableSource), 'Trades Table uses semantic theme tokens and tabular alignment without raw hex colours')
check(tableSource.includes('text-xs') && ['px-2', 'py-1.5', 'h-7'].every((token) => tableSource.includes(token)) && !tableSource.includes('text-[0.65rem]') && !tableSource.includes('py-0.5'), 'Trades Table matches 0xDeck table typography, sticky header height and cell spacing')
check(toolSource.includes("from '../../ui/primitives/select.tsx'") && toolSource.includes('SelectTrigger') && !toolSource.includes('<select ') && toolSource.includes('option.disabled ? `${option.label} — ${option.reason}` : option.label'), 'Trades Table header controls use F0 Select primitives and keep disabled options with their reasons')
check(toolSource.includes('text-xs leading-tight text-muted-foreground') && !toolSource.includes('text-[0.6rem]') && !toolSource.includes('text-[0.65rem]'), 'Trades Table footer uses the 12px muted token')
const controlsRow = toolSource.match(/data-trades-table-controls=""[^>]*className="([^"]*)"/)?.[1] ?? ''
const selectTriggerClass = toolSource.match(/SELECT_TRIGGER_CLASS = '([^']*)'/)?.[1] ?? ''
const tradesDragArea = toolSource.match(/data-widget-drag-area=""[^>]*className="([^"]*)"/)?.[1] ?? ''
check(toolSource.includes('defaultSize: { w: 18, h: 12 }') && controlsRow.includes('flex-nowrap') && controlsRow.includes('overflow-x-auto') && !controlsRow.includes('flex-wrap') && !toolSource.includes('scrollbar') && selectTriggerClass.includes('w-[5.25rem]') && selectTriggerClass.includes('shrink-0') && toolSource.includes('<SelectValue'), 'Trades Table keeps its 18×12 default and one non-wrapping scrollable fixed-width select row without icon collapse')
check(!controlsRow.includes('flex-1') && controlsRow.includes('min-w-0') && controlsRow.includes('shrink'), 'Trades Table control row shrinks instead of consuming the reserved header drag area')
check(tradesDragArea.includes('min-w-6') && tradesDragArea.includes('flex-1') && tradesDragArea.includes('self-stretch') && tradesDragArea.includes('cursor-grab') && tradesDragArea.includes('active:cursor-grabbing') && /data-widget-drag-area="" aria-hidden="true"/.test(toolSource) && !/data-widget-drag-area=""[^>]*(?:role=|tabindex=|title=|aria-label=)/.test(toolSource), 'Trades Table reserves a non-interactive flexible grab area after its controls without misleading accessibility semantics')
check(toolSource.indexOf('data-trades-table-controls=""') < toolSource.indexOf('data-widget-drag-area=""') && /<\/div>\s*<span data-widget-drag-area=""[\s\S]*?<\/>/.test(toolSource.slice(toolSource.indexOf('export function TradesTableHeader'), toolSource.indexOf('export function TradesTableBody'))), 'Trades Table Header returns controls first followed by the drag area before the Container close button')
const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { hydrateTradesTableWidgetState, tradesTableWidgetRuntimePatch, ensureTradesTableWidgetState, retainTradesTableWidgetInstance, releaseTradesTableWidgetInstance, updateTradesTableWidgetState } = await server.ssrLoadModule('/tools/trades-table/TradesTableTool.tsx')
  const { applyWidgetRuntimePatch } = await server.ssrLoadModule('/container/widgetRuntime.ts')
  const { Container } = await server.ssrLoadModule('/container/Container.tsx')
  const presetWidget = { containerId: 'trades-widget', toolId: TRADES_TABLE_ID, connectorId: 'binance-usdm', dataType: 'trades', instrument: 'BTCUSDT', settings: { value: TRADES_TABLE_VALUE, keep: true }, requiredModules: [{ id: TRADES_TABLE_ID, version: '^0.1.0' }, { id: 'binance-usdm', version: '^0.1.0' }] }
  const emptyState = { selection: EMPTY_TRADES_TABLE_SELECTION }
  const presetState = hydrateTradesTableWidgetState(presetWidget)
  same(presetState, { selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'trades', value: TRADES_TABLE_VALUE } }, 'Trades Table WidgetConfig restores its complete selection and Latest 100 Trades value')
  same(tradesTableSelectionRequest(presetState.selection), { connectorId: 'binance-usdm', dataType: 'trades', instrument: 'BTCUSDT' }, 'restored Trades Table auto-loads its shared Trades request')
  same(hydrateTradesTableWidgetState(undefined), emptyState, 'manual Trades Table without a WidgetConfig stays empty')
  same(hydrateTradesTableWidgetState({ ...presetWidget, toolId: KPI_CARD_ID }), emptyState, 'mismatched Tool WidgetConfig falls back to empty Trades Table state')
  same(hydrateTradesTableWidgetState({ ...presetWidget, connectorId: 'marketlens' }), emptyState, 'incompatible preset Connector falls back to empty state')
  same(hydrateTradesTableWidgetState({ ...presetWidget, instrument: 'ETHUSDT' }), { selection: { connectorId: 'binance-usdm', instrument: '', dataType: '', value: '' } }, 'unsupported preset Instrument stops hydration at the Connector')
  same(hydrateTradesTableWidgetState({ ...presetWidget, dataType: 'candles' }), { selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: '', value: '' } }, 'unsupported preset Data type stops before Value')
  same(hydrateTradesTableWidgetState({ ...presetWidget, settings: { value: 'bogus' } }), { selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'trades', value: '' } }, 'invalid preset Value falls back safely')
  const changed = { selection: { connectorId: 'hyperliquid', instrument: 'BTCUSDT', dataType: 'trades', value: TRADES_TABLE_VALUE } }
  const patch = tradesTableWidgetRuntimePatch(changed)
  same(patch, { connectorId: 'hyperliquid', instrument: 'BTCUSDT', dataType: 'trades', settings: { value: TRADES_TABLE_VALUE } }, 'Trades Table user changes serialize to a selection and settings patch')
  const persisted = applyWidgetRuntimePatch(presetWidget, patch)
  check(persisted && persisted.connectorId === 'hyperliquid' && persisted.instrument === 'BTCUSDT' && persisted.dataType === 'trades' && persisted.settings.value === TRADES_TABLE_VALUE && persisted.settings.keep === true && persisted.requiredModules.length === 2, 'runtime patch persists Trades Table changes and preserves unrelated settings and modules')
  same(hydrateTradesTableWidgetState(persisted), changed, 'reload hydration restores persisted Trades Table changes')
  same(tradesTableWidgetRuntimePatch({ selection: { connectorId: 'binance-usdm', instrument: '', dataType: '', value: '' } }), { connectorId: 'binance-usdm', instrument: null, dataType: null, settings: { value: '' } }, 'partial Trades Table selection emits explicit null deletions so canonical WidgetConfig storage stays valid')
  const remountId = 'ds3-trades-remount', remountPreset = { ...presetWidget, containerId: remountId }, remountWidget = { ...remountPreset, connectorId: 'hyperliquid' }
  const currentRemount = () => updateTradesTableWidgetState(remountId, (current) => current)
  ensureTradesTableWidgetState(remountId, remountPreset)
  updateTradesTableWidgetState(remountId, (current) => ({ ...current, selection: { connectorId: 'binance-usdm', instrument: 'BTCUSDT', dataType: 'trades', value: '' } }))
  ensureTradesTableWidgetState(remountId, remountWidget)
  same(currentRemount(), hydrateTradesTableWidgetState(remountWidget), 'same-ID imported Trades Table WidgetConfig seed rehydrates over stale state')
  releaseTradesTableWidgetInstance(remountId)
  ensureTradesTableWidgetState(remountId, remountPreset)
  same(currentRemount(), presetState, 'same-ID Trades Table teardown and remount hydrates the fresh preset seed')
  retainTradesTableWidgetInstance(remountId); retainTradesTableWidgetInstance(remountId)
  releaseTradesTableWidgetInstance(remountId)
  same(currentRemount(), presetState, 'one Trades Table consumer unmount keeps shared Header/Body state')
  releaseTradesTableWidgetInstance(remountId)
  ensureTradesTableWidgetState(remountId, remountPreset)
  same(currentRemount(), presetState, 'StrictMode-style final Trades Table teardown and remount rehydrates the seed')
  const clearConnector = { selection: applyTradesTableSelection(presetState.selection, 'connectorId', '') }
  const clearConnectorWidget = applyWidgetRuntimePatch(presetWidget, tradesTableWidgetRuntimePatch(clearConnector))
  check(clearConnectorWidget && !('connectorId' in clearConnectorWidget) && !('instrument' in clearConnectorWidget) && !('dataType' in clearConnectorWidget) && clearConnectorWidget.settings.value === '' && clearConnectorWidget.settings.keep === true && clearConnectorWidget.requiredModules.length === 2, 'clearing Trades Table Connector deletes stale optional fields and keeps unrelated settings and modules')
  same(hydrateTradesTableWidgetState(clearConnectorWidget), clearConnector, 'cleared Trades Table Connector reloads exactly')
  const clearInstrument = { selection: applyTradesTableSelection(presetState.selection, 'instrument', '') }
  const clearInstrumentWidget = applyWidgetRuntimePatch(presetWidget, tradesTableWidgetRuntimePatch(clearInstrument))
  check(clearInstrumentWidget && clearInstrumentWidget.connectorId === 'binance-usdm' && !('instrument' in clearInstrumentWidget) && !('dataType' in clearInstrumentWidget) && clearInstrumentWidget.settings.value === '', 'clearing Trades Table Instrument deletes stale dependents while keeping Connector')
  same(hydrateTradesTableWidgetState(clearInstrumentWidget), clearInstrument, 'cleared Trades Table Instrument reloads exactly')
  const clearDataType = { selection: applyTradesTableSelection(presetState.selection, 'dataType', '') }
  const clearDataTypeWidget = applyWidgetRuntimePatch(presetWidget, tradesTableWidgetRuntimePatch(clearDataType))
  check(clearDataTypeWidget && clearDataTypeWidget.connectorId === 'binance-usdm' && clearDataTypeWidget.instrument === 'BTCUSDT' && !('dataType' in clearDataTypeWidget) && clearDataTypeWidget.settings.value === '', 'clearing Trades Table Data type deletes stale dependents while keeping parent selections')
  same(hydrateTradesTableWidgetState(clearDataTypeWidget), clearDataType, 'cleared Trades Table Data type reloads exactly')
  ensureTradesTableWidgetState(remountId, clearConnectorWidget); releaseTradesTableWidgetInstance(remountId); ensureTradesTableWidgetState(remountId, clearConnectorWidget)
  same(currentRemount(), clearConnector, 'cleared Trades Table state stays cleared after same-ID reload remount')
  const html = renderToStaticMarkup(createElement(Container, { id: 'ds3-trades-preset', title: TRADES_TABLE_NAME, widget: { ...presetWidget, containerId: 'ds3-trades-preset' }, onClose: () => {} }))
  const tradesHeaderHtml = html.match(/<header[\s\S]*?<\/header>/)?.[0] ?? ''
  check(tradesHeaderHtml.includes('container-drag-handle') && tradesHeaderHtml.indexOf('data-trades-table-controls=""') < tradesHeaderHtml.indexOf('data-widget-drag-area=""') && tradesHeaderHtml.indexOf('data-widget-drag-area=""') < tradesHeaderHtml.indexOf('container-close') && tradesHeaderHtml.includes(`aria-label="Close ${TRADES_TABLE_NAME}"`), 'hosted Trades Table Header keeps controls, reserved drag area and accessible close button in Container drag-handle order')
  check(/data-widget-drag-area="" aria-hidden="true"/.test(tradesHeaderHtml) && !/data-widget-drag-area=""[^>]*(?:role=|tabindex=|title=|aria-label=)/.test(tradesHeaderHtml), 'hosted Trades Table drag area stays non-interactive with no misleading label or role')
  const selectedLabel = (label: string): string => `<span data-slot="select-value" style="pointer-events:none">${label}</span>`
  check(html.includes('data-trades-table-instrument="BTCUSDT"') && ['Connector', 'Instrument', 'Data type', 'Value'].every((label) => html.includes(`aria-label="${label}"`)) && ['Binance USD-M', 'BTCUSDT USD-M perpetual', 'Trades', TRADES_TABLE_VALUE_LABEL].every((label) => html.includes(selectedLabel(label))), 'hosted Trades Table Header controls and Body restore persisted selections')
  const blankHtml = renderToStaticMarkup(createElement(Container, { id: 'ds3-trades-blank', title: TRADES_TABLE_NAME, onClose: () => {} }))
  check(blankHtml.includes('data-trades-table-instrument=""') && ['Connector', 'Instrument', 'Data type', 'Value'].every((label) => blankHtml.includes(selectedLabel(label))) && !blankHtml.includes(selectedLabel('BTCUSDT USD-M perpetual')), 'manual Trades Table Container stays empty without a WidgetConfig')
  check(toolSource.includes('useWidgetRuntime') && toolSource.includes('instanceSeeds.get(instanceId)') && toolSource.includes('ensureTradesTableWidgetState(instanceId, widget)') && toolSource.includes('retainTradesTableWidgetInstance(instanceId)') && toolSource.includes('releaseTradesTableWidgetInstance(instanceId)') && toolSource.includes('persistWidget(tradesTableWidgetRuntimePatch(updateTradesTableWidgetState(instanceId, change)))'), 'Trades Table keys hydration to logical instance lifetime and persists user updates without hydration loops')
} finally {
  await server.close()
}
console.log(`PASS: trades table checks (${checks} assertions)`)
