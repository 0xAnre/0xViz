/** Deterministic chart indicator runtime checks: shared bindings, upstream VWAP distance, OBI helper, lifecycle and error isolation. */
import type {
  Candle, CandlesListener, CandlesSubscription, Connector, DataCapability, Indicator, IndicatorOutput, ModuleIdentity,
  OrderBook, OrderBookCapability, OrderBookListener, OrderBookSubscription, Timeframe, Trade, TradesListener, TradesSubscription,
} from '../../contracts/index.ts'
import { CHART_ANALYSIS_MODULES } from './analysisModules.ts'
import {
  CHART_ENGINE_INDICATORS, INDICATOR_STATUS_LABELS, INDICATOR_STATUS_MESSAGES, classifyIndicatorOutput, createChartIndicatorRuntime,
  isValidIndicatorOutput,
} from './indicatorRuntime.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)

const T0 = 1_700_000_000_000, MINUTE = 60_000
const candle = (index: number, close: number, volume = 2): Candle => ({ openTime: T0 + index * MINUTE, closeTime: T0 + index * MINUTE + MINUTE - 1, venue: 'fixture', symbol: 'BTCUSDT', timeframe: '1m', open: close, high: close + 1, low: close - 1, close, volume })
const HISTORY = Array.from({ length: 20 }, (_, index) => candle(index, 10 + index))
const chartIndicator = (id: string): Indicator => CHART_ANALYSIS_MODULES.indicators.find((indicator) => indicator.identity.id === id)!
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
interface Collector { outputs: IndicatorOutput[]; errors: unknown[]; malformed: number[]; listener: { onOutput(output: IndicatorOutput): void; onError(error: unknown): void; onMalformed(): void } }
function collector(): Collector {
  const outputs: IndicatorOutput[] = [], errors: unknown[] = [], malformed: number[] = []
  return { outputs, errors, malformed, listener: { onOutput: (output) => { outputs.push(output) }, onError: (error) => { errors.push(error) }, onMalformed: () => { malformed.push(1) } } }
}
class FakeConnector implements Connector {
  readonly identity: ModuleIdentity = { id: 'fake-a', displayName: 'Fake A', version: '1.0.0', author: 'test' }
  readonly availableData: readonly DataCapability[] = [{ dataType: 'trades', instruments: ['BTCUSDT'] }, { dataType: 'candles', instruments: ['BTCUSDT'] }]
  readonly orderBookAvailableData: readonly OrderBookCapability[] = [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }]
  history: readonly Candle[] = []
  fetched = 0
  readonly tradeSubs: { listener: TradesListener; active: boolean; stops: number }[] = []
  readonly candleSubs: { listener: CandlesListener; active: boolean; stops: number }[] = []
  readonly bookSubs: { listener: OrderBookListener; active: boolean; stops: number }[] = []
  fetchCandleHistory(_instrument: string, _timeframe: Timeframe): Promise<readonly Candle[]> { this.fetched += 1; return Promise.resolve(this.history) }
  subscribeTrades(_instrument: string, listener: TradesListener): TradesSubscription { const record = { listener, active: true, stops: 0 }; this.tradeSubs.push(record); return { unsubscribe: () => { record.active = false; record.stops += 1 } } }
  subscribeCandles(_instrument: string, _timeframe: Timeframe, listener: CandlesListener): CandlesSubscription { const record = { listener, active: true, stops: 0 }; this.candleSubs.push(record); return { unsubscribe: () => { record.active = false; record.stops += 1 } } }
  subscribeOrderBook(_instrument: string, listener: OrderBookListener): OrderBookSubscription { const record = { listener, active: true, stops: 0 }; this.bookSubs.push(record); return { unsubscribe: () => { record.active = false; record.stops += 1 } } }
  emitTrade(trade: Trade): void { for (const record of this.tradeSubs) if (record.active) record.listener.onTrade(trade) }
  emitCandle(next: Candle): void { for (const record of this.candleSubs) if (record.active) record.listener.onCandle(next) }
  emitBook(orderBook: OrderBook): void { for (const record of this.bookSubs) if (record.active) record.listener.onOrderBook(orderBook) }
}
const SELECTION = { connectorId: 'fake-a', instrument: 'BTCUSDT', timeframe: '1m' as const }
const empty = (key = 'value'): IndicatorOutput => ({ series: [{ key, points: [] }] });

// Shared candle calculations, upstream Rolling VWAP distance and lifecycle through one runtime.
{
  const fake = new FakeConnector(); fake.history = HISTORY
  let vwapCreated = 0
  const wrapped = CHART_ENGINE_INDICATORS.map((indicator) => indicator.identity.id === 'rolling-vwap'
    ? { ...indicator, createCalculation(parameters: Parameters<Indicator['createCalculation']>[0]) { vwapCreated += 1; return indicator.createCalculation(parameters) } } : indicator)
  const runtime = createChartIndicatorRuntime([fake], { indicators: wrapped })
  const ema = collector(), emaSame = collector(), emaFast = collector(), rsi = collector(), vwap = collector(), distance = collector(), session = collector()
  const subscriptions = [
    runtime.subscribe({ moduleId: 'ema' }, SELECTION, ema.listener), runtime.subscribe({ moduleId: 'ema' }, SELECTION, emaSame.listener),
    runtime.subscribe({ moduleId: 'ema', settings: { period: 5 } }, SELECTION, emaFast.listener), runtime.subscribe({ moduleId: 'rsi' }, SELECTION, rsi.listener),
    runtime.subscribe({ moduleId: 'rolling-vwap' }, SELECTION, vwap.listener), runtime.subscribe({ moduleId: 'rolling-vwap-distance' }, SELECTION, distance.listener),
    runtime.subscribe({ moduleId: 'time-based-vwap' }, SELECTION, session.listener),
  ]
  equal(`${fake.candleSubs.length}/${fake.fetched}`, '1/1', 'all candle indicators and the distance upstream share one candle subscription and history fetch')
  await flush()
  check(ema.outputs.length === 1 && emaSame.outputs.length === 1 && emaFast.outputs.length === 1 && rsi.outputs.length === 1 && vwap.outputs.length === 1 && distance.outputs.length === 1 && session.outputs.length === 1, 'every subscribed indicator initializes once from the shared candle history')
  check(ema.outputs[0] === emaSame.outputs[0], 'identical indicator requests share one calculation result')
  equal(ema.outputs[0].series[0].points.length, 8, 'default EMA emits period-windowed points'); equal(emaFast.outputs[0].series[0].points.length, 16, 'overridden period setting recomputes a distinct EMA calculation')
  equal(rsi.outputs[0].series[0].points.length, 6, 'RSI emits post warm-up points'); equal(session.outputs[0].series.map((series) => series.key).join(','), 'vwap,upper,lower', 'time-based VWAP emits vwap and both band series')
  check(Math.abs(vwap.outputs[0].series[0].points[0].value - 19.5) < 1e-9, 'Rolling VWAP averages the weighted typical price over its window')
  check(Math.abs(distance.outputs[0].series[0].points[0].value - ((29 - 19.5) / 19.5) * 100) < 1e-9, 'Rolling VWAP Distance derives from the upstream Rolling VWAP output')
  equal(vwapCreated, 1, 'direct Rolling VWAP and the distance upstream share one calculation')
  equal(classifyIndicatorOutput(chartIndicator('ema'), ema.outputs[0]), 'live', 'populated indicator output classifies as live')
  fake.emitCandle({ ...HISTORY[19], close: 30, high: 31, low: 29, volume: 4 })
  equal(`${ema.outputs.length}/${emaSame.outputs.length}/${ema.outputs.at(-1) === emaSame.outputs.at(-1)}`, '2/2/true', 'live candle updates publish one shared result to every matching subscriber')
  for (const subscription of subscriptions) subscription.unsubscribe()
  equal(fake.candleSubs[0].stops, 1, 'releasing the last indicator consumer stops the candle upstream once')
  const fresh = collector(), freshSub = runtime.subscribe({ moduleId: 'ema' }, SELECTION, fresh.listener)
  await flush()
  check(fake.candleSubs.length === 2 && fake.fetched === 2 && fresh.outputs.length === 1, 'a later indicator subscription starts a fresh shared candle stream')
  freshSub.unsubscribe(); equal(fake.candleSubs[1].stops, 1, 'the fresh candle stream releases its upstream once')
}

// Shared Trades stream, parameter variants and lifecycle for CVD.
{
  const fake = new FakeConnector(), runtime = createChartIndicatorRuntime([fake])
  const a = collector(), b = collector(), laterStart = collector()
  const subscriptions = [
    runtime.subscribe({ moduleId: 'cvd' }, SELECTION, a.listener), runtime.subscribe({ moduleId: 'cvd' }, SELECTION, b.listener),
    runtime.subscribe({ moduleId: 'cvd', settings: { startTime: T0 + 1000 } }, SELECTION, laterStart.listener),
  ]
  equal(fake.tradeSubs.length, 1, 'identical and differently parameterized CVD requests share one Trades stream')
  check(a.outputs.length === 1 && b.outputs.length === 1 && laterStart.outputs.length === 1 && a.outputs[0] === b.outputs[0], 'trade indicators initialize an empty output before live trades')
  equal(classifyIndicatorOutput(chartIndicator('cvd'), a.outputs[0]), 'no-data', 'empty CVD output classifies as no data')
  fake.emitTrade({ timestamp: T0, venue: 'fixture', symbol: 'BTCUSDT', price: 42000, quantity: 2, side: 'buy', tradeId: '1' })
  fake.emitTrade({ timestamp: T0 + 1000, venue: 'fixture', symbol: 'BTCUSDT', price: 42000, quantity: 0.5, side: 'sell', tradeId: '2' })
  same(a.outputs.at(-1)!.series[0].points, [{ time: T0, value: 2 }, { time: T0 + 1000, value: 1.5 }], 'default CVD accumulates every shared live trade')
  same(laterStart.outputs.at(-1)!.series[0].points, [{ time: T0 + 1000, value: -0.5 }], 'startTime parameter filters live trades on a distinct calculation')
  check(a.outputs.at(-1) === b.outputs.at(-1), 'identical CVD subscribers share one live output')
  for (const subscription of subscriptions) subscription.unsubscribe()
  equal(fake.tradeSubs[0].stops, 1, 'releasing the last CVD consumer stops the Trades upstream once')
  const freshSub = runtime.subscribe({ moduleId: 'cvd' }, SELECTION, collector().listener)
  equal(fake.tradeSubs.length, 2, 'a later CVD subscription starts a fresh Trades stream'); freshSub.unsubscribe(); equal(fake.tradeSubs[1].stops, 1, 'fresh Trades stream releases once')
}

// OBI Option A: existing stream helper over one shared OrderBook engine, never through IndicatorEngine orderBook binding.
{
  const fake = new FakeConnector(), runtime = createChartIndicatorRuntime([fake])
  same(runtime.indicators.map((indicator) => indicator.identity.id), ['ema', 'rsi', 'cvd', 'rolling-vwap', 'rolling-vwap-distance', 'time-based-vwap'], 'OBI stays out of the native IndicatorEngine indicator list')
  const a = collector(), b = collector(), shallow = collector()
  const subscriptions = [
    runtime.subscribe({ moduleId: 'order-book-imbalance' }, SELECTION, a.listener),
    runtime.subscribe({ moduleId: 'order-book-imbalance' }, SELECTION, b.listener),
    runtime.subscribe({ moduleId: 'order-book-imbalance', settings: { depth: 1 } }, SELECTION, shallow.listener),
  ]
  equal(fake.bookSubs.length, 1, 'differing OBI parameters share one raw OrderBook upstream stream')
  check(a.outputs.length === 0 && b.outputs.length === 0 && shallow.outputs.length === 0, 'OBI waits for the first order book snapshot before emitting')
  fake.emitBook({ timestamp: T0, venue: 'fixture', symbol: 'BTCUSDT', bids: [{ price: 100, quantity: 3 }, { price: 99, quantity: 5 }], asks: [{ price: 101, quantity: 1 }, { price: 102, quantity: 1 }] })
  equal(`${a.outputs.length}/${b.outputs.length}/${shallow.outputs.length}/${a.outputs[0] === b.outputs[0]}`, '1/1/1/true', 'OBI helper publishes one shared output per subscriber from the shared snapshot')
  check(Math.abs(a.outputs[0].series[0].points[0].value - 0.6) < 1e-9 && Math.abs(shallow.outputs[0].series[0].points[0].value - 0.5) < 1e-9, 'default depth and depth override calculate distinct imbalances from the same snapshot')
  const late = collector(), lateSub = runtime.subscribe({ moduleId: 'order-book-imbalance' }, SELECTION, late.listener)
  check(fake.bookSubs.length === 1 && late.outputs.length === 1 && late.outputs[0] === a.outputs[0], 'late identical OBI subscriber reuses the shared helper output')
  subscriptions.push(lateSub)
  for (const subscription of subscriptions) subscription.unsubscribe()
  equal(fake.bookSubs[0].stops, 1, 'removing the last OBI consumer releases the shared OrderBook stream')
}

// Output validation, warm-up classification and isolated malformed/error handling.
{
  same(INDICATOR_STATUS_LABELS, { empty: 'Empty', loading: 'Loading', live: 'Live', 'no-data': 'No data', insufficient: 'Insufficient data', malformed: 'Malformed', error: 'Error' }, 'status labels cover every layer state')
  check(Object.keys(INDICATOR_STATUS_MESSAGES).length === 7 && INDICATOR_STATUS_MESSAGES['no-data'].length > 0 && INDICATOR_STATUS_MESSAGES.insufficient.length > 0, 'status messages explain loading, no-data, insufficient, malformed and error states')
  same([classifyIndicatorOutput(chartIndicator('ema'), empty()), classifyIndicatorOutput(chartIndicator('rolling-vwap-distance'), empty()), classifyIndicatorOutput(chartIndicator('cvd'), empty()), classifyIndicatorOutput(chartIndicator('order-book-imbalance'), empty())],
    ['insufficient', 'insufficient', 'no-data', 'no-data'], 'empty outputs distinguish warm-up windows from no data')
  check(isValidIndicatorOutput(chartIndicator('ema'), { series: [{ key: 'value', points: [{ time: 1, value: 2 }] }] }), 'valid finite sorted output passes validation')
  check(!isValidIndicatorOutput(chartIndicator('ema'), { series: [{ key: 'value', points: [{ time: 1, value: Number.NaN }] }] }) && !isValidIndicatorOutput(chartIndicator('ema'), { series: [{ key: 'other', points: [] }] }) && !isValidIndicatorOutput(chartIndicator('time-based-vwap'), empty('vwap')), 'non-finite points, undeclared keys and missing declared series are malformed')
  const fakeIndicator = (id: string, createCalculation: Indicator['createCalculation']): Indicator => ({ identity: { id, displayName: id, version: '0.1.0', author: 'test' }, inputs: [{ key: 'candles', source: 'data', dataType: 'candles', fields: ['close'] }], parameters: [], outputs: [{ key: 'value', label: id, kind: 'line' }], placement: 'pane', createCalculation })
  const defective = fakeIndicator('defective', () => ({ initialize: () => ({ series: [{ key: 'value', points: [{ time: T0, value: Number.NaN }] }] }), update: () => ({ series: [{ key: 'value', points: [{ time: T0, value: Number.NaN }] }] }) }))
  const throwing = fakeIndicator('throwing', () => ({ initialize: () => { throw new Error('initialize failed') }, update: () => empty() }))
  const working = fakeIndicator('working', () => ({
    initialize: (history) => ({ series: [{ key: 'value', points: (history.candles ?? []).map((value) => ({ time: (value as Candle).openTime, value: (value as Candle).close })) }] }),
    update: (_key, value) => ({ series: [{ key: 'value', points: [{ time: (value as Candle).openTime, value: (value as Candle).close }] }] }),
  }))
  const fake = new FakeConnector(); fake.history = HISTORY.slice(0, 3)
  const runtime = createChartIndicatorRuntime([fake], { indicators: [defective, throwing, working] })
  const bad = collector(), failed = collector(), good = collector()
  const subscriptions = [runtime.subscribe({ moduleId: 'defective' }, SELECTION, bad.listener), runtime.subscribe({ moduleId: 'throwing' }, SELECTION, failed.listener), runtime.subscribe({ moduleId: 'working' }, SELECTION, good.listener)]
  await flush()
  check(bad.malformed.length === 1 && bad.outputs.length === 0, 'malformed indicator output is reported as malformed instead of reaching chart series')
  check(failed.errors.length === 1 && failed.errors[0] instanceof Error && failed.errors[0].message === 'initialize failed' && failed.outputs.length === 0, 'a throwing indicator reports only to its own subscriber')
  check(good.outputs.length === 1 && good.outputs[0].series[0].points.length === 3 && good.malformed.length === 0 && fake.candleSubs.length === 1, 'sibling indicators keep sharing candles and publishing valid output after failures')
  fake.emitCandle({ ...HISTORY[2], close: 99 }); await flush()
  equal(`${good.outputs.length}/${good.outputs.at(-1)!.series[0].points[0].value}/${bad.outputs.length}/${bad.malformed.length}/${failed.outputs.length}`, '2/99/0/2/0', 'valid siblings continue receiving live updates while failed indicators stay isolated')
  for (const subscription of subscriptions) subscription.unsubscribe()
  const defaultRuntime = createChartIndicatorRuntime([new FakeConnector()])
  const invalidParam = collector(), invalidSub = defaultRuntime.subscribe({ moduleId: 'ema', settings: { period: 0 } }, SELECTION, invalidParam.listener)
  check(invalidParam.errors.length === 1 && invalidParam.errors[0] instanceof Error && invalidParam.errors[0].message.includes('out of range') && invalidParam.outputs.length === 0, 'an invalid parameter reports an isolated error without opening a calculation')
  invalidSub.unsubscribe()
  const unknownConnector = collector(); defaultRuntime.subscribe({ moduleId: 'ema' }, { ...SELECTION, connectorId: 'missing' }, unknownConnector.listener)
  check(unknownConnector.errors.length === 1 && unknownConnector.errors[0] instanceof Error && unknownConnector.errors[0].message.includes('Unknown connector'), 'unknown connector selection reports an error without throwing')
  const unknownModule = collector(); defaultRuntime.subscribe({ moduleId: 'missing' }, SELECTION, unknownModule.listener)
  check(unknownModule.errors.length === 1 && unknownModule.errors[0] instanceof Error && unknownModule.errors[0].message.includes('Unknown indicator'), 'unknown indicator id reports an error without throwing')
  const shortFake = new FakeConnector(); shortFake.history = HISTORY.slice(0, 2)
  const shortRuntime = createChartIndicatorRuntime([shortFake]), emaEmpty = collector(), cvdEmpty = collector()
  const shortSubs = [shortRuntime.subscribe({ moduleId: 'ema' }, SELECTION, emaEmpty.listener), shortRuntime.subscribe({ moduleId: 'cvd' }, SELECTION, cvdEmpty.listener)]
  await flush()
  check(emaEmpty.outputs.length === 1 && emaEmpty.outputs[0].series[0].points.length === 0 && classifyIndicatorOutput(chartIndicator('ema'), emaEmpty.outputs[0]) === 'insufficient', 'short candle history yields an insufficient-data EMA output')
  check(cvdEmpty.outputs.length === 1 && cvdEmpty.outputs[0].series[0].points.length === 0 && classifyIndicatorOutput(chartIndicator('cvd'), cvdEmpty.outputs[0]) === 'no-data', 'empty Trades yield a no-data CVD output')
  for (const subscription of shortSubs) subscription.unsubscribe()
}
console.log(`PASS: chart indicator runtime checks (${checks} assertions)`)
