/** Deterministic Price Levels layer checks: profile layers, level mapping, shared Engine streams, statuses, visibility, theme palette and boundaries. */
import type { Connector, DataCapability, ModuleIdentity, PriceLevel, PriceLevelProfile, PriceLevelsCapability, PriceLevelsListener, PriceLevelsSnapshot, PriceLevelsSubscription } from '../../../contracts/index.ts'
import type { ChartLayerSeries } from '../../chart/chartHost.ts'
import { createPriceLevelsEngine } from '../../../engine/index.ts'
import {
  LIQUIDATION_LEVELS_ID, LIQUIDATION_LEVELS_NAME, PRICE_LEVELS_LAYERS, STOP_LOSS_LEVELS_ID, STOP_LOSS_LEVELS_NAME, TAKE_PROFIT_LEVELS_ID, TAKE_PROFIT_LEVELS_NAME,
  createPriceLevelsLayers, isValidPriceLevel, mapPriceLevels, priceLevelsAnalysisColors, type PriceLevelsLayersSnapshot,
} from './layers.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => eq(JSON.stringify(actual), JSON.stringify(expected), message)
class FixtureConnector implements Connector {
  readonly identity: ModuleIdentity; readonly availableData: readonly DataCapability[] = []
  readonly priceLevelsAvailableData: readonly PriceLevelsCapability[] = [{ dataType: 'priceLevels', instruments: ['BTC'], profiles: ['liquidation', 'stop-loss', 'take-profit'] }]
  readonly subscriptions: Array<{ instrument: string; profile: PriceLevelProfile; listener: PriceLevelsListener; unsubscribes: number }> = []
  constructor(id = 'fixture-a') { this.identity = { id, displayName: 'Fixture', version: '0.1.0', author: 'test' } }
  subscribeTrades() { return { unsubscribe() {} } }
  subscribePriceLevels(instrument: string, profile: PriceLevelProfile, listener: PriceLevelsListener): PriceLevelsSubscription {
    const record = { instrument, profile, listener, unsubscribes: 0 }; this.subscriptions.push(record)
    return { unsubscribe: () => { record.unsubscribes += 1 } }
  }
  emit(index: number, snapshot: PriceLevelsSnapshot): void { this.subscriptions[index].listener.onPriceLevels(snapshot) }
  fail(index: number, error: unknown): void { this.subscriptions[index].listener.onError?.(error) }
}
// @ts-expect-error Node built-in types are outside the browser typecheck
const { readFileSync } = await import('node:fs')
const T0 = 1_700_000_040_000, MIN = 60_000
const level = (profile: PriceLevelProfile, side: 'long' | 'short', price: number, extra: Partial<PriceLevel> = {}): PriceLevel => ({ timestamp: T0, venue: 'fixture', symbol: 'BTC', profile, side, price, quantity: 1, ...extra })
const snapshot = (profile: PriceLevelProfile, levels: readonly PriceLevel[], timestamp = T0): PriceLevelsSnapshot => ({ timestamp, venue: 'fixture', symbol: 'BTC', profile, levels })
const candles = [{ openTime: T0 }, { openTime: T0 + MIN }, { openTime: T0 + 2 * MIN }]
same(PRICE_LEVELS_LAYERS, [
  { id: LIQUIDATION_LEVELS_ID, label: LIQUIDATION_LEVELS_NAME, profile: 'liquidation' },
  { id: STOP_LOSS_LEVELS_ID, label: STOP_LOSS_LEVELS_NAME, profile: 'stop-loss' },
  { id: TAKE_PROFIT_LEVELS_ID, label: TAKE_PROFIT_LEVELS_NAME, profile: 'take-profit' },
], 'three profile layers map Liquidation, Stop Loss and Take Profit Levels in order')
const mapping = mapPriceLevels([
  level('liquidation', 'short', 42_500), level('liquidation', 'long', 41_900), level('liquidation', 'long', 41_700), level('liquidation', 'short', 42_700),
], candles)
same([mapping.longCount, mapping.shortCount, mapping.levelCount, mapping.skippedCount, mapping.pointCount], [2, 2, 4, 0, 12], 'mapping counts valid levels and candle-anchored points')
same(mapping.descriptors.map((d) => [d.key, d.label, d.kind, d.side, d.price]), [
  ['long-0', 'Long 41700', 'line', 'long', 41_700], ['short-0', 'Short 42500', 'line', 'short', 42_500],
  ['long-1', 'Long 41900', 'line', 'long', 41_900], ['short-1', 'Short 42700', 'line', 'short', 42_700],
], 'descriptors alternate long/short slots sorted ascending by price')
same(mapping.series.map((s) => [s.key, s.points.map((p) => p.value)]), [
  ['long-0', [41_700, 41_700, 41_700]], ['short-0', [42_500, 42_500, 42_500]], ['long-1', [41_900, 41_900, 41_900]], ['short-1', [42_700, 42_700, 42_700]],
], 'series draw each level horizontally across loaded candle open times')
same(mapping.series.flatMap((s) => s.points.map((p) => p.time)), [T0, T0 + MIN, T0 + 2 * MIN, T0, T0 + MIN, T0 + 2 * MIN, T0, T0 + MIN, T0 + 2 * MIN, T0, T0 + MIN, T0 + 2 * MIN], 'series anchor to sorted candle open times')
const uneven = mapPriceLevels([level('stop-loss', 'short', 42_600), level('stop-loss', 'long', 41_800), level('stop-loss', 'short', 42_400)], candles)
same(uneven.descriptors.map((d) => [d.key, d.side, d.price ?? null, d.label]), [
  ['long-0', 'long', 41_800, 'Long 41800'], ['short-0', 'short', 42_400, 'Short 42400'], ['long-1', 'long', null, 'Long level'], ['short-1', 'short', 42_600, 'Short 42600'],
], 'uneven sides keep empty placeholder slots so descriptor pairs stay aligned')
same(uneven.series.map((s) => [s.key, s.points.length]), [['long-0', 3], ['short-0', 3], ['long-1', 0], ['short-1', 3]], 'placeholder slots emit no points')
check(uneven.descriptors.length % 2 === 0 && uneven.descriptors.every((d, index) => d.side === (index % 2 === 0 ? 'long' : 'short')), 'each layer emits even long/short slot pairs so the repeating semantic palette stays aligned')
same(mapPriceLevels([], candles), { descriptors: [], series: [], levelCount: 0, longCount: 0, shortCount: 0, pointCount: 0, skippedCount: 0 }, 'empty profiles yield no level series')
const noCandles = mapPriceLevels([level('take-profit', 'long', 42_100)], [])
same([noCandles.descriptors.length, noCandles.levelCount, noCandles.pointCount, noCandles.series[0].points], [2, 1, 0, []], 'levels without candles keep their slots but emit no points')
same(mapPriceLevels([level('take-profit', 'long', 42_100)], [{ openTime: T0 + MIN }, { openTime: T0 }, { openTime: T0 }, { openTime: Number.NaN }]).series[0].points.map((p) => p.time), [T0, T0 + MIN], 'duplicate, unsorted or invalid candle times are normalised')
const malformed = [
  level('liquidation', 'long', 42_000, { quantity: 0 }), { ...level('liquidation', 'long', 42_000), side: 'sideways' },
  { ...level('liquidation', 'long', 42_000), price: Number.NaN }, { ...level('liquidation', 'long', 42_000), timestamp: Infinity },
  { ...level('liquidation', 'long', 42_000), profile: 'candles' }, null,
] as unknown as PriceLevel[]
const malformedMapping = mapPriceLevels(malformed, candles)
same([isValidPriceLevel(malformed[0]), malformedMapping.levelCount, malformedMapping.skippedCount, malformedMapping.pointCount], [false, 0, 6, 0], 'malformed levels are rejected and skipped gracefully')
same(priceLevelsAnalysisColors({ long: 'rgb(1, 2, 3)', short: 'rgb(4, 5, 6)', paneSeparator: 'rgba(1, 2, 3, 0.35)', paneSeparatorHover: 'rgba(4, 5, 6, 0.2)', lineWidth: 2 }), {
  series: ['rgb(1, 2, 3)', 'rgb(4, 5, 6)'], paneSeparator: 'rgba(1, 2, 3, 0.35)', paneSeparatorHover: 'rgba(4, 5, 6, 0.2)', lineWidth: 2,
}, 'layer palette maps long/short level slots to semantic theme tokens')
const css = readFileSync(new URL('../../../app/app.css', import.meta.url), 'utf8')
for (const name of ['neutral', 'stone', 'mauve', 'taupe', 'olive', 'black', 'cream']) {
  const block = css.split(`[data-theme='${name}']`)[1]?.split('}')[0] ?? ''
  check(block.includes('--long:') && block.includes('--short:'), `${name} theme defines semantic --long and --short tokens`)
}
const connector = new FixtureConnector('fixture-a'), engine = createPriceLevelsEngine([connector])
const layers = createPriceLevelsLayers({ engine, connectorId: 'fixture-a', instrument: 'BTC', candles })
const updates: PriceLevelsLayersSnapshot[] = []
const unsubscribe = layers.subscribe((snapshot) => { updates.push(snapshot) })
const initial = layers.snapshot()
same(initial.statuses.map((s) => [s.id, s.label, s.profile]), [
  [LIQUIDATION_LEVELS_ID, LIQUIDATION_LEVELS_NAME, 'liquidation'], [STOP_LOSS_LEVELS_ID, STOP_LOSS_LEVELS_NAME, 'stop-loss'], [TAKE_PROFIT_LEVELS_ID, TAKE_PROFIT_LEVELS_NAME, 'take-profit'],
], 'snapshot carries one labelled layer per profile')
same(initial.statuses.map((s) => [s.source.connectorId, s.source.dataType, s.source.instrument, s.source.profile, s.status]), [
  ['fixture-a', 'priceLevels', 'BTC', 'liquidation', 'idle'], ['fixture-a', 'priceLevels', 'BTC', 'stop-loss', 'idle'], ['fixture-a', 'priceLevels', 'BTC', 'take-profit', 'idle'],
], 'each layer exposes its Price Levels source and idle status')
same(initial.layers.map((l) => [l.attachment.id, l.attachment.placement, l.attachment.visible, l.attachment.settings]), [
  [LIQUIDATION_LEVELS_ID, 'overlay', true, { profile: 'liquidation' }], [STOP_LOSS_LEVELS_ID, 'overlay', true, { profile: 'stop-loss' }], [TAKE_PROFIT_LEVELS_ID, 'overlay', true, { profile: 'take-profit' }],
], 'each profile attaches as a visible price-pane overlay')
check(initial.layers.every((l) => l.descriptors.length === 0 && l.series.length === 0), 'idle layers hold no level series')
const compatible: readonly ChartLayerSeries[] = initial.layers
check(compatible.length === 3, 'layer snapshots satisfy the chart host layer shape')
layers.start()
same(layers.snapshot().statuses.map((s) => s.status), ['loading', 'loading', 'loading'], 'starting streams reports loading per profile')
same(connector.subscriptions.map((s) => [s.instrument, s.profile]), [['BTC', 'liquidation'], ['BTC', 'stop-loss'], ['BTC', 'take-profit']], 'the controller opens exactly one shared Engine stream per profile')
connector.emit(0, snapshot('liquidation', [level('liquidation', 'long', 41_900), level('liquidation', 'short', 42_500)]))
const liquidationLive = layers.snapshot()
same(liquidationLive.statuses.map((s) => s.status), ['live', 'loading', 'loading'], 'one profile update stays isolated from other profiles')
same([liquidationLive.statuses[0].levelCount, liquidationLive.statuses[0].longCount, liquidationLive.statuses[0].shortCount, liquidationLive.statuses[0].pointCount, liquidationLive.statuses[0].updatedAt], [2, 1, 1, 6, T0], 'live liquidation status reports counts and snapshot freshness')
same(liquidationLive.layers[0].series.map((s) => [s.key, s.points.map((p) => p.value)]), [
  ['long-0', [41_900, 41_900, 41_900]], ['short-0', [42_500, 42_500, 42_500]],
], 'live liquidation layer renders horizontal level series across candles')
connector.emit(1, snapshot('stop-loss', [level('stop-loss', 'long', 41_950)]))
connector.emit(2, snapshot('take-profit', [level('take-profit', 'short', 42_300), level('take-profit', 'long', 42_150)]))
same(layers.snapshot().statuses.map((s) => [s.status, s.levelCount]), [['live', 2], ['live', 1], ['live', 2]], 'all three profiles turn live from their own shared streams')
check(updates.length >= 4, 'stream updates notify subscribers')
layers.setVisible(STOP_LOSS_LEVELS_ID, false)
same(layers.snapshot().layers.map((l) => l.attachment.visible), [true, false, true], 'optional visibility controls hide one profile layer without affecting others')
layers.setVisible(STOP_LOSS_LEVELS_ID, true); layers.setVisible('missing-layer', false)
same(layers.snapshot().layers.map((l) => l.attachment.visible), [true, true, true], 'restoring visibility and ignoring unknown layer ids keep layers stable')
const shared = createPriceLevelsLayers({ engine, connectorId: 'fixture-a', instrument: 'BTC', candles })
shared.start()
same(connector.subscriptions.length, 3, 'a second controller reuses the same Engine streams without extra upstream subscriptions')
same(shared.snapshot().statuses.map((s) => s.status), ['live', 'live', 'live'], 'shared consumers replay the latest profile snapshots')
shared.stop()
same([connector.subscriptions.length, connector.subscriptions.map((s) => s.unsubscribes)], [3, [0, 0, 0]], 'stopping a shared consumer keeps the upstream alive for the remaining controller')
connector.emit(2, snapshot('take-profit', []))
same([layers.snapshot().statuses[2].status, layers.snapshot().statuses[2].levelCount, layers.snapshot().statuses[2].message, layers.snapshot().layers[2].series.length], ['live', 0, 'No current levels in this profile.', 0], 'empty profile snapshots stay live with zero levels and no series')
layers.setCandles([])
const withoutCandles = layers.snapshot()
same([withoutCandles.statuses[0].status, withoutCandles.statuses[0].message, withoutCandles.statuses[0].pointCount, withoutCandles.layers[0].series.every((s) => s.points.length === 0)], ['unavailable', 'No candles loaded to place price levels.', 0, true], 'missing candles mark levels unavailable without dropping them')
eq(withoutCandles.statuses[2].status, 'live', 'an empty profile stays live without candles')
layers.setCandles(candles)
same([layers.snapshot().statuses[0].status, layers.snapshot().statuses[0].pointCount], ['live', 6], 'restoring candles re-anchors existing levels')
connector.emit(1, { ...snapshot('stop-loss', []), profile: 'take-profit' })
same([layers.snapshot().statuses[1].status, layers.snapshot().statuses[1].message, layers.snapshot().statuses[1].levelCount], ['error', 'Malformed stop-loss price levels snapshot.', 1], 'malformed snapshots surface an error while retaining the last valid levels')
check(layers.snapshot().statuses[0].status === 'live' && layers.snapshot().statuses[2].status === 'live', 'a malformed profile does not affect healthy profiles')
connector.fail(0, new Error('stream down'))
const failed = layers.snapshot()
same([failed.statuses[0].status, failed.statuses[0].message, failed.statuses[0].levelCount, failed.layers[0].series.length], ['error', 'stream down', 2, 2], 'stream errors surface per layer while retaining existing levels')
connector.emit(0, snapshot('liquidation', [level('liquidation', 'long', 41_800)]))
same([layers.snapshot().statuses[0].status, layers.snapshot().statuses[0].levelCount], ['live', 1], 'the next snapshot clears a transient profile error')
eq(layers.snapshot().statuses[0].message, undefined, 'recovered profile clears its previous error message')
layers.stop()
same(layers.snapshot().statuses.map((s) => s.status), ['idle', 'idle', 'idle'], 'stopping resets every profile layer to idle')
same(connector.subscriptions.map((s) => s.unsubscribes), [1, 1, 1], 'last consumer stops each shared upstream once')
layers.stop(); same(connector.subscriptions.map((s) => s.unsubscribes), [1, 1, 1], 'repeated stop stays idempotent'); unsubscribe()
const missing = createPriceLevelsLayers({ engine, connectorId: '', instrument: 'BTC', candles }); missing.start()
same([missing.snapshot().statuses[0].status, missing.snapshot().statuses[0].message], ['unavailable', 'Select a connector and instrument for price levels.'], 'missing source reports unavailable without subscribing')
eq(connector.subscriptions.length, 3, 'missing source never touches the engine')
const unknown = createPriceLevelsLayers({ engine, connectorId: 'missing', instrument: 'BTC', candles }); unknown.start()
check(unknown.snapshot().statuses.every((s) => s.status === 'error' && s.message === 'Unknown connector "missing".'), 'engine subscription errors surface gracefully per profile'); unknown.stop()
eq(connector.subscriptions.length, 3, 'unknown connector never opens an upstream subscription')
const source = readFileSync(new URL('./layers.ts', import.meta.url), 'utf8')
check(!/(?:from|import\()\s*['"]ccxt/i.test(source), 'price levels layer has no CCXT coupling')
check(!/lightweight-charts/.test(source), 'price levels layer has no direct chart-library import')
console.log(`PASS: price levels layer checks (${checks} assertions)`)
