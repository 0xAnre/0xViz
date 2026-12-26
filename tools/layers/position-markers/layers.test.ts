/** Deterministic Position Markers layer checks: fill validation/mapping, native markers, shared Account Fills streams, wallet selection, visibility, theme tokens and boundaries. */
import type { AccountFill, AccountFillsCapability, AccountFillsConnector, AccountFillsListener, AccountFillsSubscription, DataCapability, ModuleIdentity } from '../../../contracts/index.ts'
import type { ChartLayerSeries } from '../../chart/chartHost.ts'
import { createAccountFillsEngine } from '../../../engine/accountFillsEngine.ts'
import {
  POSITION_MARKERS_ID, POSITION_MARKERS_NAME, applyPositionMarkers, createPositionMarkersLayers, isValidAccountFill, isValidWalletSelection,
  mapPositionMarkers, positionMarkerColor, positionMarkerShape, toSeriesMarkers, updatePositionMarkers, type PositionMarkersSnapshot, type PositionMarkersTheme,
} from './layers.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => eq(JSON.stringify(actual), JSON.stringify(expected), message)
class FixtureConnector implements AccountFillsConnector {
  readonly identity: ModuleIdentity; readonly availableData: readonly DataCapability[] = []; readonly accountFillsAvailableData: readonly AccountFillsCapability[] = [{ dataType: 'accountFills', instruments: ['BTC'] }]
  readonly subscriptions: Array<{ instrument: string; address: string; listener: AccountFillsListener; unsubscribes: number }> = []
  constructor(id: string) { this.identity = { id, displayName: id, version: '0.1.0', author: 'test' } }
  subscribeTrades() { return { unsubscribe() {} } }
  subscribeAccountFills(instrument: string, address: string, listener: AccountFillsListener): AccountFillsSubscription {
    const record = { instrument, address, listener, unsubscribes: 0 }; this.subscriptions.push(record)
    return { unsubscribe: () => { record.unsubscribes += 1 } }
  }
  emit(index: number, fill: AccountFill): void { this.subscriptions[index].listener.onAccountFill(fill) }
  fail(index: number, error: unknown): void { this.subscriptions[index].listener.onError?.(error) }
}
// @ts-expect-error Node built-in types are outside the browser typecheck
const { readFileSync } = await import('node:fs')
const T0 = 1_700_000_040_000, MIN = 60_000, ADDRESS = '0x000000000000000000000000000000000000dEaD', OTHER = '0x1111111111111111111111111111111111111111'
const wallet = { venue: 'hyperliquid' as const, address: ADDRESS }, candles = [0, 1, 2, 3].map((index) => ({ openTime: T0 + index * MIN }))
const fill = (timestamp: number, side: 'buy' | 'sell' = 'buy', price = 42_000, extra: Partial<AccountFill> = {}): AccountFill => ({ timestamp, venue: 'hyperliquid', address: ADDRESS, symbol: 'BTC', price, quantity: 0.25, side, tradeId: `t-${timestamp}-${side}-${price}`, ...extra })

same(mapPositionMarkers([fill(T0 + 2 * MIN + 45_000, 'sell', 42_250, { tradeId: 's-2' }), fill(T0 + 10_000, 'buy', 42_010, { tradeId: 'b-1' }), fill(T0 + 2 * MIN + 30_000, 'buy', 41_990, { tradeId: 'b-2' }), fill(T0 + 4 * MIN - 1, 'sell', 42_010, { tradeId: 's-3' }), fill(T0 - 1), fill(T0 + 4 * MIN)], candles, MIN), {
  marks: [{ time: T0, price: 42_010, side: 'buy', tradeId: 'b-1' }, { time: T0 + 2 * MIN, price: 41_990, side: 'buy', tradeId: 'b-2' }, { time: T0 + 2 * MIN, price: 42_250, side: 'sell', tradeId: 's-2' }, { time: T0 + 3 * MIN, price: 42_010, side: 'sell', tradeId: 's-3' }], matched: 4, skipped: 2,
}, 'fills map to the containing candle open time and fill execution price, sorted deterministically')
same(mapPositionMarkers([fill(T0 + MIN + 1)], [candles[2], candles[0], candles[0], candles[1], { openTime: Number.NaN }], MIN).marks.map((mark) => mark.time), [T0 + MIN], 'duplicate, unsorted or invalid candle times are normalised')
same(mapPositionMarkers([fill(T0 + 1)], [], MIN), { marks: [], matched: 0, skipped: 1 }, 'missing candles skip fills gracefully')
same(mapPositionMarkers([fill(T0 + 1)], candles, 0), { marks: [], matched: 0, skipped: 1 }, 'invalid interval skips fills gracefully')
same(mapPositionMarkers([fill(T0 + MIN + 1_000)], [candles[0], candles[2]], MIN), { marks: [], matched: 0, skipped: 1 }, 'fills in missing candle intervals are skipped')
const malformed = [fill(T0 + 1, 'buy', 42_000, { quantity: 0 }), { ...fill(T0 + 1), side: 'sideways' }, { ...fill(T0 + 1), price: Number.NaN }, { ...fill(T0 + 1), timestamp: Infinity }, { ...fill(T0 + 1), address: `0x${'1'.repeat(64)}` }, { ...fill(T0 + 1), tradeId: '' }, null] as unknown as AccountFill[]
same(mapPositionMarkers(malformed, candles, MIN), { marks: [], matched: 0, skipped: 7 }, 'malformed or incomplete fills are skipped gracefully')
check(!isValidAccountFill(malformed[0]) && !isValidAccountFill(malformed[6]), 'runtime guard rejects incomplete and null fills')
same(mapPositionMarkers([fill(T0 + 1), fill(T0 + 2, 'sell', 42_100, { venue: 'lighter' }), fill(T0 + 3, 'buy', 42_000, { address: OTHER }), fill(T0 + 4, 'buy', 42_000, { symbol: 'ETH' })], candles, MIN, { venue: 'hyperliquid', instrument: 'BTC', address: ` ${ADDRESS.toLowerCase()} ` }).matched, 1, 'target filter keeps only fills for the selected venue, instrument and wallet address')
const WEEK = 604_800_000, MONDAY = Date.UTC(2024, 0, 1), weekly = [MONDAY - WEEK, MONDAY, MONDAY + WEEK].map((openTime) => ({ openTime }))
same(mapPositionMarkers([fill(MONDAY - 1), fill(MONDAY), fill(MONDAY + WEEK - 1), fill(MONDAY + WEEK)], weekly, WEEK).marks.map((mark) => [mark.time, mark.side]), [[MONDAY - WEEK, 'buy'], [MONDAY, 'buy'], [MONDAY, 'buy'], [MONDAY + WEEK, 'buy']], 'weekly fills align to Monday-open candles across Sunday/Monday boundaries')

const theme: PositionMarkersTheme = { long: 'rgb(1, 2, 3)', short: 'rgb(4, 5, 6)' }
const mapped = mapPositionMarkers([fill(T0 + 20_000, 'sell', 42_300, { tradeId: 's' }), fill(T0 + 10_000, 'buy', 42_100, { tradeId: 'b' })], candles, MIN).marks
same(toSeriesMarkers(mapped, theme), [{ time: Math.floor(T0 / 1000), position: 'atPriceMiddle', shape: 'arrowUp', color: 'rgb(1, 2, 3)', price: 42_100, size: 1 }, { time: Math.floor(T0 / 1000), position: 'atPriceMiddle', shape: 'arrowDown', color: 'rgb(4, 5, 6)', price: 42_300, size: 1 }], 'fills become native price-anchored arrow markers with semantic side tokens')
eq(positionMarkerShape('buy'), 'arrowUp', 'buy fill markers point up'); eq(positionMarkerShape('sell'), 'arrowDown', 'sell fill markers point down')
eq(positionMarkerColor('buy', theme), 'rgb(1, 2, 3)', 'buy markers use the long token'); eq(positionMarkerColor('sell', theme), 'rgb(4, 5, 6)', 'sell markers use the short token')
let sent: unknown = null
updatePositionMarkers({ setMarkers(markers) { sent = markers } }, mapped, theme, false); same(sent, [], 'hidden markers layer clears native markers')
updatePositionMarkers({ setMarkers(markers) { sent = markers } }, mapped, theme); same(sent, toSeriesMarkers(mapped, theme), 'visible markers layer restores native markers')
let appliedSeries: unknown, appliedMarkers: unknown
const plugin = applyPositionMarkers({ createSeriesMarkers: (series: unknown, markers: unknown) => { appliedSeries = series; appliedMarkers = markers; return { setMarkers() {}, detach() {}, markers: () => [], getSeries: () => null } } } as never, 'price-series' as never, mapped, theme)
check(plugin !== null && appliedSeries === 'price-series' && JSON.stringify(appliedMarkers) === JSON.stringify(toSeriesMarkers(mapped, theme)), 'native marker plugin attaches to the candle price series')
const css = readFileSync(new URL('../../../app/app.css', import.meta.url), 'utf8')
for (const name of ['neutral', 'stone', 'mauve', 'taupe', 'olive', 'black', 'cream']) { const block = css.split(`[data-theme='${name}']`)[1]?.split('}')[0] ?? ''; check(block.includes('--long:') && block.includes('--short:'), `${name} theme defines semantic --long and --short tokens`) }

const hyper = new FixtureConnector('hyperliquid'), lighter = new FixtureConnector('lighter'), engine = createAccountFillsEngine([hyper, lighter])
same([isValidWalletSelection(wallet), isValidWalletSelection({ venue: 'lighter', address: ADDRESS }), isValidWalletSelection({ venue: 'bybit', address: ADDRESS }), isValidWalletSelection({ venue: 'hyperliquid', address: `0x${'1'.repeat(64)}` }), isValidWalletSelection({ ...wallet, apiKey: 'credential-fixture' }), isValidWalletSelection(null)], [true, true, false, false, false, false], 'shared wallet selection accepts only read-only public addresses on supported venues without credential fields')
const controller = createPositionMarkersLayers({ engine, wallet, intervalMs: MIN, candles })
const updates: PositionMarkersSnapshot[] = []
const unsubscribe = controller.subscribe((snapshot) => { updates.push(snapshot) })
const initial = controller.snapshot()
same([initial.status.id, initial.status.label, initial.status.source, initial.status.status], [POSITION_MARKERS_ID, POSITION_MARKERS_NAME, { connectorId: 'hyperliquid', dataType: 'accountFills', instrument: 'BTC', address: ADDRESS }, 'idle'], 'initial snapshot carries the marker layer identity and idle status')
same([initial.layer.attachment.id, initial.layer.attachment.moduleId, initial.layer.attachment.placement, initial.layer.attachment.visible, initial.layer.attachment.settings], [POSITION_MARKERS_ID, POSITION_MARKERS_ID, 'overlay', true, { instrument: 'BTC', intervalMs: MIN }], 'marker layer attaches as a visible price-pane overlay without persisting the shared wallet selection')
const compatible: ChartLayerSeries = initial.layer
check(Array.isArray(compatible.descriptors) && compatible.descriptors.length === 0 && compatible.series.length === 0 && initial.layer.marks.length === 0, 'marker layer satisfies the chart host layer shape and holds no marks while idle')
controller.start(); eq(controller.snapshot().status.status, 'loading', 'starting the shared stream reports loading')
same(hyper.subscriptions.map((subscription) => [subscription.instrument, subscription.address]), [['BTC', ADDRESS]], 'the controller opens one shared Account Fills stream keyed by venue, instrument and public address')
const firstFills = [fill(T0 + 10_000, 'buy', 42_100), fill(T0 + 20_000, 'sell', 42_300), fill(T0 + 2 * MIN + 30_000, 'buy', 42_200, { tradeId: 'b-3' })]
for (const item of firstFills) hyper.emit(0, item)
const live = controller.snapshot()
same([live.status.status, live.status.fillCount, live.status.markerCount, live.status.buyCount, live.status.sellCount, live.status.skippedCount], ['live', 3, 3, 2, 1, 0], 'one shared stream updates status counts and live marker layer')
same(live.layer.marks.map((mark) => [mark.time, mark.price, mark.side, mark.tradeId]), [[T0, 42_100, 'buy', firstFills[0].tradeId], [T0, 42_300, 'sell', firstFills[1].tradeId], [T0 + 2 * MIN, 42_200, 'buy', firstFills[2].tradeId]], 'live markers map to their corresponding candle times and fill prices')
const second = createPositionMarkersLayers({ engine, wallet, intervalMs: MIN, candles }); second.start()
same([hyper.subscriptions.length, lighter.subscriptions.length, second.snapshot().status.fillCount], [1, 0, 0], 'a second chart controller reuses the shared stream and receives no replayed completed fills')
hyper.emit(0, fill(T0 + 3 * MIN - 10, 'sell', 42_400)); same([controller.snapshot().status.fillCount, second.snapshot().status.fillCount], [4, 1], 'both shared consumers receive subsequent fills from one upstream')
second.setVisible(POSITION_MARKERS_ID, false)
same([second.snapshot().layer.attachment.visible, controller.snapshot().layer.attachment.visible, second.snapshot().layer.marks.length, hyper.subscriptions.length], [false, true, 1, 1], 'per-chart visibility hides only that chart layer while marks and the shared upstream stay intact')
second.setVisible('missing-layer', false); second.setVisible(POSITION_MARKERS_ID, true)
same([second.snapshot().layer.attachment.visible, controller.snapshot().layer.attachment.visible], [true, true], 'unknown layer ids are ignored and visibility restores per chart')
second.setWallet({ venue: 'lighter', address: ADDRESS })
same([hyper.subscriptions.length, lighter.subscriptions.map((subscription) => [subscription.instrument, subscription.address]), hyper.subscriptions[0].unsubscribes], [1, [['BTC', ADDRESS]], 0], 'switching to a Lighter shared wallet routes to the Lighter connector stream while the first chart keeps its own')
lighter.emit(0, fill(T0 + 5_000, 'buy', 42_050, { venue: 'lighter', tradeId: 'l-1' }))
same([second.snapshot().status.source, second.snapshot().status.fillCount, second.snapshot().status.markerCount], [{ connectorId: 'lighter', dataType: 'accountFills', instrument: 'BTC', address: ADDRESS }, 1, 1], 'lighter fills map only into the Lighter chart after the wallet switch')
second.setWallet({ venue: 'lighter', address: ADDRESS }); eq(lighter.subscriptions.length, 1, 'setting the same shared wallet selection is a no-op')
second.setWallet(null); const missingWallet = second.snapshot()
same([missingWallet.status.status, missingWallet.status.message, lighter.subscriptions[0].unsubscribes, missingWallet.layer.marks.length], ['unavailable', 'Select a tracked wallet to show position markers.', 1, 0], 'clearing the shared wallet selection releases the stream and reports unavailable')
second.setWallet({ venue: 'lighter', address: ADDRESS }); same([second.snapshot().status.status, lighter.subscriptions.length, lighter.subscriptions[0].unsubscribes], ['loading', 2, 1], 'reselecting a valid shared wallet reopens its stream while the first chart stays independent')
const invalidController = createPositionMarkersLayers({ engine, wallet: { venue: 'hyperliquid', address: `0x${'1'.repeat(64)}`, apiKey: 'credential-fixture' } as never, intervalMs: MIN, candles }); invalidController.start()
const invalidSnap = invalidController.snapshot()
same([invalidSnap.status.status, invalidSnap.status.message, invalidSnap.status.source.connectorId, invalidSnap.status.source.address, hyper.subscriptions.length, lighter.subscriptions.length], ['unavailable', 'Tracked wallet selection must be a read-only public address for a supported venue.', '', '', 1, 2], 'invalid or credential-carrying wallet selections are rejected without exposing private data or opening a stream'); invalidController.stop()
controller.setCandles([]); const noCandles = controller.snapshot()
same([noCandles.status.status, noCandles.status.message, noCandles.status.fillCount, noCandles.status.markerCount, noCandles.layer.marks.length], ['unavailable', 'No candles loaded to place position markers.', 4, 0, 0], 'missing candles surface unavailable and clear mapped markers while retaining buffered fills')
controller.setCandles(candles); same([controller.snapshot().status.status, controller.snapshot().status.markerCount], ['live', 4], 'restoring candles remaps buffered fills')
hyper.emit(0, { ...fill(T0 + 1), quantity: 0 }); same([controller.snapshot().status.fillCount, controller.snapshot().status.skippedCount, controller.snapshot().status.markerCount], [5, 1, 4], 'malformed stream fills increment skipped counts without breaking mapping')
controller.setIntervalMs(0); same([controller.snapshot().status.status, controller.snapshot().status.message, controller.snapshot().status.markerCount], ['unavailable', 'Select a valid candle interval for position markers.', 0], 'invalid candle interval reports unavailable without dropping fills')
controller.setIntervalMs(2 * MIN); same([controller.snapshot().status.status, controller.snapshot().status.markerCount], ['live', 4], 'changing the candle interval remaps buffered fills deterministically'); controller.setIntervalMs(MIN)
hyper.fail(0, new Error('stream down')); const failed = controller.snapshot()
same([failed.status.status, failed.status.message, failed.status.fillCount, failed.status.markerCount], ['error', 'stream down', 5, 4], 'stream errors surface with a message while retaining existing markers')
hyper.emit(0, fill(T0 + 3 * MIN - 5, 'buy', 42_500)); same([controller.snapshot().status.status, controller.snapshot().status.fillCount], ['live', 6], 'the next shared fill recovers from a transient stream error')
const evictConnector = new FixtureConnector('hyperliquid'), evictController = createPositionMarkersLayers({ engine: createAccountFillsEngine([evictConnector]), wallet, intervalMs: MIN, candles, maxFills: 2 }); evictController.start()
for (const timestamp of [T0, T0 + MIN, T0 + 2 * MIN]) evictConnector.emit(0, fill(timestamp))
same([evictController.snapshot().status.fillCount, evictController.snapshot().status.markerCount, evictController.snapshot().status.skippedCount, evictController.snapshot().layer.marks.map((mark) => mark.time)], [2, 2, 0, [T0 + MIN, T0 + 2 * MIN]], 'maxFills evicts the oldest buffered fill without marking it skipped'); evictController.stop()
second.stop(); same([second.snapshot().status.status, lighter.subscriptions.map((subscription) => subscription.unsubscribes)], ['idle', [1, 1]], 'stopping one chart controller releases its own shared stream once')
controller.stop(); const stopped = controller.snapshot()
same([stopped.status.status, hyper.subscriptions[0].unsubscribes, stopped.status.fillCount, stopped.layer.marks.length], ['idle', 1, 0, 0], 'stopping the last consumer stops the shared upstream once and resets the idle layer')
controller.stop(); second.stop(); eq(hyper.subscriptions[0].unsubscribes, 1, 'repeated stop stays idempotent'); unsubscribe()
const defaultSelection = createPositionMarkersLayers({ engine, intervalMs: MIN, candles }); defaultSelection.start()
same([defaultSelection.snapshot().status.status, defaultSelection.snapshot().status.message, hyper.subscriptions.length], ['unavailable', 'Select a tracked wallet to show position markers.', 1], 'an absent shared wallet selection reports unavailable without opening a stream')
const badInterval = createPositionMarkersLayers({ engine, wallet, intervalMs: 0 }); badInterval.start()
same([badInterval.snapshot().status.status, badInterval.snapshot().status.message, hyper.subscriptions.length], ['unavailable', 'Select a valid candle interval for position markers.', 1], 'invalid candle interval reports unavailable without subscribing')
const missingInstrument = createPositionMarkersLayers({ engine, wallet, instrument: ' ', intervalMs: MIN }); missingInstrument.start()
same([missingInstrument.snapshot().status.status, missingInstrument.snapshot().status.message, hyper.subscriptions.length], ['unavailable', 'Select an instrument for position markers.', 1], 'missing instrument reports unavailable without subscribing')
const missingConnector = createPositionMarkersLayers({ engine: createAccountFillsEngine([new FixtureConnector('hyperliquid')]), wallet: { venue: 'lighter', address: ADDRESS }, intervalMs: MIN, candles }); missingConnector.start()
same([missingConnector.snapshot().status.status, missingConnector.snapshot().status.message, missingConnector.snapshot().status.source.connectorId], ['error', 'Unknown connector "lighter".', 'lighter'], 'engine subscription errors surface gracefully for a missing venue connector'); missingConnector.stop()
check(updates.length >= 8, 'stream, wallet and visibility updates notify subscribers')
const source = readFileSync(new URL('./layers.ts', import.meta.url), 'utf8')
const runtimeSource = source.replace(/^import type [^\n]* from 'lightweight-charts'$/gm, '')
check(!/(?:from\s*['"]lightweight-charts['"]|(?<!typeof )import\(\s*['"]lightweight-charts['"]\s*\))/.test(runtimeSource), 'position markers layer keeps Lightweight Charts type-only and lazy')
check(!/(?:from|import\()\s*['"]ccxt/i.test(source), 'position markers layer has no CCXT coupling')
type HistoryCall = { instrument: string; address: string; startTime: number; endTime: number; resolve: (fills: readonly AccountFill[]) => void; reject: (error: unknown) => void }
class HistoryFixtureConnector extends FixtureConnector {
  readonly historyCalls: HistoryCall[] = []
  fetchAccountFillsHistory(instrument: string, address: string, range: { startTime: number; endTime: number }): Promise<readonly AccountFill[]> {
    return new Promise((resolve, reject) => { this.historyCalls.push({ instrument, address, startTime: range.startTime, endTime: range.endTime, resolve, reject }) })
  }
}
async function historyCheck(): Promise<void> {
  const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
  const hyper = new HistoryFixtureConnector('hyperliquid'), controller = createPositionMarkersLayers({ engine: createAccountFillsEngine([hyper]), wallet, intervalMs: MIN, candles })
  controller.start()
  same(hyper.historyCalls.map((call) => [call.instrument, call.address, call.startTime, call.endTime]), [['BTC', ADDRESS, T0, T0 + 4 * MIN]], 'start requests historical fills spanning loaded candles plus one interval with the public address')
  eq(controller.snapshot().status.historyStatus, 'loading', 'history loading is reported separately from the shared live stream')
  const liveFill = fill(T0 + MIN + 100, 'buy', 42_050, { tradeId: 'shared' }); hyper.emit(0, liveFill)
  hyper.historyCalls[0].resolve([liveFill, fill(T0 + 10_000, 'sell', 42_100, { tradeId: 'hist-1' }), fill(T0 + 2 * MIN + 10, 'buy', 42_200, { tradeId: 'hist-2', address: ADDRESS.toLowerCase() }), fill(T0 + 20_000, 'buy', 42_300, { tradeId: 'other-wallet', address: OTHER }), fill(T0 + 30_000, 'buy', 42_300, { tradeId: 'other-venue', venue: 'lighter' }), fill(T0 + 40_000, 'buy', 42_300, { tradeId: 'malformed', quantity: 0 }), fill(T0 - 5, 'buy', 42_000, { tradeId: 'before' }), fill(T0 + 4 * MIN, 'buy', 42_000, { tradeId: 'at-end' })]); await tick()
  const merged = controller.snapshot()
  same([merged.status.status, merged.status.historyStatus, merged.status.fillCount, merged.status.markerCount, merged.status.skippedCount], ['live', 'live', 3, 3, 0], 'history merges with live fills, dedupes trade identity and drops invalid, other-wallet, other-venue or out-of-range fills')
  same(merged.layer.marks.map((mark) => mark.tradeId), ['hist-1', 'shared', 'hist-2'], 'merged history and live markers stay sorted by candle time'); controller.stop()
  const capHyper = new HistoryFixtureConnector('hyperliquid'), capController = createPositionMarkersLayers({ engine: createAccountFillsEngine([capHyper]), wallet, intervalMs: MIN, candles, maxFills: 3 })
  capController.start(); capHyper.historyCalls[0].resolve([fill(T0, 'buy', 42_000, { tradeId: 'oldest' }), fill(T0 + 10_000, 'buy', 42_010, { tradeId: 'mid' }), fill(T0 + MIN + 10_000, 'buy', 42_020, { tradeId: 'newer' })]); await tick()
  capHyper.emit(0, fill(T0 + 2 * MIN + 10_000, 'sell', 42_100, { tradeId: 'live-newest' }))
  same([capController.snapshot().status.fillCount, capController.snapshot().layer.marks.map((mark) => mark.tradeId)], [3, ['mid', 'newer', 'live-newest']], 'maxFills bounds merged history and live fills by evicting the oldest'); capController.stop()
  const staleHyper = new HistoryFixtureConnector('hyperliquid'), staleController = createPositionMarkersLayers({ engine: createAccountFillsEngine([staleHyper]), wallet, intervalMs: MIN, candles })
  staleController.start(); staleController.setCandles([...candles, { openTime: T0 + 4 * MIN }])
  staleHyper.historyCalls[0].resolve([fill(T0 + 1_000, 'buy', 42_000, { tradeId: 'stale' })]); await tick()
  same([staleHyper.historyCalls.map((call) => [call.startTime, call.endTime]), staleController.snapshot().status.fillCount, staleController.snapshot().status.historyStatus], [[[T0, T0 + 4 * MIN], [T0, T0 + 5 * MIN]], 0, 'loading'], 'loaded candle range expansion requests the expanded range and ignores stale history')
  staleHyper.historyCalls[1].resolve([fill(T0 + 1_000, 'buy', 42_000, { tradeId: 'fresh' })]); await tick()
  same([staleController.snapshot().status.fillCount, staleController.snapshot().status.historyStatus, staleController.snapshot().layer.marks[0]?.tradeId], [1, 'live', 'fresh'], 'history for the expanded range merges once the stale response is ignored'); staleController.stop()
  const switchHyper = new HistoryFixtureConnector('hyperliquid'), switchLighter = new HistoryFixtureConnector('lighter'), switchController = createPositionMarkersLayers({ engine: createAccountFillsEngine([switchHyper, switchLighter]), wallet, intervalMs: MIN, candles })
  switchController.start(); switchController.setWallet({ venue: 'lighter', address: ADDRESS }); await tick()
  switchHyper.historyCalls[0].resolve([fill(T0 + 1_000, 'buy', 42_000, { tradeId: 'old-wallet' })]); await tick()
  same([switchLighter.historyCalls.length, switchController.snapshot().status.fillCount, switchController.snapshot().status.historyStatus], [1, 0, 'loading'], 'history from the previous wallet/venue is ignored after a switch and previous fills stay cleared')
  switchLighter.historyCalls[0].resolve([fill(T0 + 1_000, 'sell', 42_000, { venue: 'lighter', tradeId: 'new-wallet' })]); await tick()
  same([switchController.snapshot().status.fillCount, switchController.snapshot().layer.marks[0]?.tradeId], [1, 'new-wallet'], 'the switched wallet merges only its own history'); switchController.stop()
  const errorHyper = new HistoryFixtureConnector('hyperliquid'), errorController = createPositionMarkersLayers({ engine: createAccountFillsEngine([errorHyper]), wallet, intervalMs: MIN, candles })
  errorController.start(); errorHyper.emit(0, fill(T0 + 10_000, 'buy', 42_100, { tradeId: 'live-1' })); errorHyper.historyCalls[0].reject(new Error('history down')); await tick()
  const errored = errorController.snapshot()
  same([errored.status.status, errored.status.message, errored.status.historyStatus, errored.status.historyMessage, errored.status.fillCount, errored.status.markerCount], ['live', 'history down', 'error', 'history down', 1, 1], 'history errors surface without dropping live fills or markers'); errorController.stop()
  const liveOnly = new FixtureConnector('hyperliquid'), liveOnlyController = createPositionMarkersLayers({ engine: createAccountFillsEngine([liveOnly]), wallet, intervalMs: MIN, candles })
  liveOnlyController.start(); liveOnly.emit(0, fill(T0 + 10_000, 'buy', 42_100, { tradeId: 'live-only' })); await tick()
  const notice = liveOnlyController.snapshot()
  same([notice.status.status, notice.status.historyStatus, notice.status.message, notice.status.markerCount], ['live', 'unavailable', 'Connector "hyperliquid" does not supply accountFills history for BTC.', 1], 'connectors without history stay live and expose a non-fatal history notice'); liveOnlyController.stop()
}
await historyCheck()
console.log(`PASS: position markers layer checks (${checks} assertions)`)
