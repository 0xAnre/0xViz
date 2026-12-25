/** Deterministic shared indicator calculation checks with fake modules and inputs; run with `node engine/indicatorEngine.test.ts`. */
import type { AnalysisPoint, Candle, CandleSeriesEngine, CandleSeriesListener, CandleSeriesRequest, CandleSeriesSubscription, Connector, DataCapability, DataSelection, Indicator, IndicatorInput, IndicatorOutput, IndicatorParameterDefinition, IndicatorParameters, ModuleIdentity, Trade, TradesListener, TradesSubscription } from '../contracts/index.ts'
import { createIndicatorEngine, createTradesEngine, type IndicatorDataEngines, type IndicatorListener, type IndicatorRequest } from './index.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
const identity = (id: string): ModuleIdentity => ({ id, displayName: id, version: '1.0.0', author: 'test' })
const output = (points: readonly AnalysisPoint[]): IndicatorOutput => ({ series: [{ key: 'value', points: [...points] }] })
function upsert(points: AnalysisPoint[], point: AnalysisPoint): void { const last = points.at(-1); if (last?.time === point.time) points[points.length - 1] = point; else points.push(point) }
function makeIndicator(id: string, inputs: readonly IndicatorInput[], parameters: readonly IndicatorParameterDefinition[], create: Indicator['createCalculation']): Indicator {
  return { identity: identity(id), inputs, parameters, outputs: [{ key: 'value', label: id, kind: 'line' }], placement: 'pane', createCalculation: create }
}
interface Consumer { outputs: IndicatorOutput[]; errors: unknown[]; listener: IndicatorListener }
function makeConsumer(): Consumer {
  const outputs: IndicatorOutput[] = [], errors: unknown[] = []
  return { outputs, errors, listener: { onOutput: (value) => { outputs.push(value) }, onError: (error) => { errors.push(error) } } }
}
class FakeConnector implements Connector {
  readonly identity: ModuleIdentity; readonly availableData: readonly DataCapability[] = [{ dataType: 'trades', instruments: ['BTCUSDT'] }]
  readonly subscriptions: { listener: TradesListener; unsubscribes: number }[] = []
  constructor(id: string) { this.identity = identity(id) }
  subscribeTrades(_instrument: string, listener: TradesListener): TradesSubscription { const record = { listener, unsubscribes: 0 }; this.subscriptions.push(record); return { unsubscribe: () => { record.unsubscribes += 1 } } }
  emit(index: number, trade: Trade): void { this.subscriptions[index].listener.onTrade(trade) }
}
class FakeCandles implements CandleSeriesEngine {
  readonly subscriptions: { listener: CandleSeriesListener; unsubscribes: number }[] = []
  subscribeCandles(_request: CandleSeriesRequest, listener: CandleSeriesListener): CandleSeriesSubscription { const record = { listener, unsubscribes: 0 }; this.subscriptions.push(record); return { unsubscribe: () => { record.unsubscribes += 1 } } }
  emit(index: number, candles: readonly Candle[]): void { this.subscriptions[index].listener.onCandles(candles) }
}
const noTrades: IndicatorDataEngines['trades'] = { subscribeTrades: () => ({ unsubscribe() {} }) }
const T0 = 1_700_000_000_000, MINUTE = 60_000
const makeCandle = (time: number, close: number): Candle => ({ openTime: time, closeTime: time + MINUTE, venue: 'fake', symbol: 'BTCUSDT', timeframe: '1m', open: close, high: close, low: close, close, volume: 1 })
let tradeSequence = 0
const makeTrade = (price: number, quantity: number, side: Trade['side'] = 'buy'): Trade => {
  tradeSequence += 1
  return { timestamp: T0 + tradeSequence, venue: 'fake', symbol: 'BTCUSDT', price, quantity, side, tradeId: String(tradeSequence) }
}
const BTC_TRADES: DataSelection = { connectorId: 'fake-a', dataType: 'trades', instrument: 'BTCUSDT' }
const tradesInput: IndicatorInput = { key: 'trades', source: 'data', dataType: 'trades', fields: ['price', 'quantity', 'side'] }
// Identical requests share one calculation; parameters, defaults, settings and key order define identity.
{
  let created = 0, updates = 0
  const cvd = makeIndicator('cvd', [tradesInput], [{ key: 'period', label: 'Period', type: 'number', defaultValue: 10, min: 1, max: 100 }], (_parameters) => {
    created += 1
    const points: AnalysisPoint[] = []
    return {
      initialize: () => output(points),
      update(inputKey, value) {
        if (inputKey !== 'trades' || !('side' in value)) throw new Error('CVD consumes Trades')
        updates += 1
        upsert(points, { time: value.timestamp, value: (points.at(-1)?.value ?? 0) + (value.side === 'buy' ? 1 : -1) * value.quantity })
        return output(points)
      },
    }
  })
  const connector = new FakeConnector('fake-a')
  const engine = createIndicatorEngine([cvd], { trades: createTradesEngine([connector]), candles: new FakeCandles() })
  const binding = { source: 'data' as const, selection: BTC_TRADES }
  const req = (parameters?: IndicatorParameters, settings: Record<string, string> = { filter: 'all', side: 'both' }): IndicatorRequest =>
    ({ moduleId: 'cvd', parameters, inputs: { trades: { ...binding, settings } } })
  const a = makeConsumer(), b = makeConsumer(), c = makeConsumer(), late = makeConsumer()
  const subA = engine.subscribeIndicator(req({ period: 10 }), a.listener), subB = engine.subscribeIndicator(req(undefined, { side: 'both', filter: 'all' }), b.listener)
  equal(created, 1, 'equivalent parameters, default parameters and settings key order share one calculation')
  const subLate = engine.subscribeIndicator(req({ period: 10 }), late.listener)
  equal(`${created}/${late.outputs.length}/${late.outputs[0] === a.outputs[0]}`, '1/1/true', 'late identical subscriber reuses the calculation and receives the same current result')
  const subC = engine.subscribeIndicator(req({ period: 20 }), c.listener)
  equal(`${created}/${connector.subscriptions.length}`, '2/1', 'differing parameters get a distinct calculation sharing one Trades stream')
  const first = makeTrade(42000, 2)
  connector.emit(0, first)
  equal(`${a.outputs.length}/${b.outputs.length}/${late.outputs.length}/${c.outputs.length}`, '2/2/2/2', 'each subscriber receives the update once')
  check(a.outputs[1] === b.outputs[1] && a.outputs[1] === late.outputs[1] && a.outputs[1] !== c.outputs[1], 'subscribers of one calculation share one result, distinct calculations do not')
  same(a.outputs[1].series[0].points, [{ time: first.timestamp, value: 2 }], 'shared result reflects the actual trade input')
  equal(updates, 2, 'one update runs per distinct calculation, not per subscriber')
  subB.unsubscribe(); subLate.unsubscribe()
  connector.emit(0, makeTrade(42100, 1))
  equal(`${a.outputs.length}/${b.outputs.length}/${late.outputs.length}/${c.outputs.length}/${updates}`, '3/2/2/3/4', 'released subscribers stop receiving while the calculation updates once for remaining consumers')
  subA.unsubscribe()
  connector.emit(0, makeTrade(42200, 1, 'sell'))
  equal(`${a.outputs.length}/${c.outputs.length}/${updates}/${connector.subscriptions[0].unsubscribes}`, '3/4/5/0', 'last release stops only its calculation; the sibling calculation keeps the Trades stream open')
  subC.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 1, 'last calculation release stops the Trades stream exactly once')
  const freshSub = engine.subscribeIndicator(req({ period: 10 }), makeConsumer().listener)
  equal(`${created}/${connector.subscriptions.length}`, '3/2', 'released calculation is recreated on demand with a fresh upstream subscription')
  freshSub.unsubscribe()
  equal(connector.subscriptions[1].unsubscribes, 1, 'fresh calculation releases its upstream once')
}
// Dependent calculation composes an upstream indicator over candles and shares it with direct subscribers.
{
  let upstreamCreated = 0, dependentCreated = 0
  const vwap = makeIndicator('vwap', [{ key: 'candles', source: 'data', dataType: 'candles', fields: ['close', 'volume'] }], [{ key: 'period', label: 'Period', type: 'number', defaultValue: 2, min: 1 }], (_parameters) => {
    upstreamCreated += 1
    const points: AnalysisPoint[] = []
    return {
      initialize(history) {
        for (const item of history.candles ?? []) { const candle = item as Candle; upsert(points, { time: candle.openTime, value: candle.close }) }
        return output(points)
      },
      update(inputKey, value) {
        if (inputKey !== 'candles' || !('openTime' in value)) throw new Error('VWAP consumes Candles')
        upsert(points, { time: value.openTime, value: value.close })
        return output(points)
      },
    }
  })
  const distance = makeIndicator('vwap-distance', [{ key: 'vwap', source: 'indicator', moduleId: 'vwap', fields: ['value'] }], [], (_parameters) => {
    dependentCreated += 1
    const points: AnalysisPoint[] = []
    return {
      initialize(history) {
        for (const item of history.vwap ?? []) { const point = item as AnalysisPoint; upsert(points, { time: point.time, value: point.value * 10 }) }
        return output(points)
      },
      update(inputKey, value) {
        if (inputKey !== 'vwap' || !('time' in value) || !('value' in value)) throw new Error('Distance consumes VWAP')
        upsert(points, { time: value.time, value: value.value * 10 })
        return output(points)
      },
    }
  })
  const candles = new FakeCandles()
  const engine = createIndicatorEngine([vwap, distance], { trades: noTrades, candles })
  const selection: DataSelection = { connectorId: 'fake-a', dataType: 'candles', instrument: 'BTCUSDT' }
  const vwapRequest: IndicatorRequest = { moduleId: 'vwap', parameters: { period: 3 }, inputs: { candles: { source: 'data', selection, timeframe: '1m' } } }
  const distanceRequest: IndicatorRequest = { moduleId: 'vwap-distance', inputs: { vwap: { source: 'indicator', parameters: { period: 3 }, inputs: { candles: { source: 'data', selection, timeframe: '1m' } } } } }
  const dependent = makeConsumer()
  const dependentSub = engine.subscribeIndicator(distanceRequest, dependent.listener)
  equal(`${upstreamCreated}/${dependentCreated}/${candles.subscriptions.length}/${dependent.outputs.length}`, '1/1/1/0', 'dependent subscription schedules upstream calculation and one candle stream while waiting for history')
  candles.emit(0, [makeCandle(T0, 10), makeCandle(T0 + MINUTE, 20)])
  equal(`${dependent.outputs.length}/${upstreamCreated}/${dependentCreated}`, '1/1/1', 'candle history initializes upstream then dependent exactly once')
  same(dependent.outputs[0].series[0].points, [{ time: T0, value: 100 }, { time: T0 + MINUTE, value: 200 }], 'dependent output derives from upstream output')
  const direct = makeConsumer()
  const directSub = engine.subscribeIndicator(vwapRequest, direct.listener)
  check(`${upstreamCreated}/${candles.subscriptions.length}/${direct.outputs.length}` === '1/1/1', 'direct upstream subscriber reuses the composed calculation and receives the current result')
  candles.emit(0, [makeCandle(T0, 10), makeCandle(T0 + MINUTE, 25), makeCandle(T0 + 2 * MINUTE, 30)])
  equal(`${direct.outputs.length}/${dependent.outputs.length}`, '3/3', 'each changed candle delivers one upstream and one dependent result')
  same(direct.outputs.at(-1)!.series[0].points, [{ time: T0, value: 10 }, { time: T0 + MINUTE, value: 25 }, { time: T0 + 2 * MINUTE, value: 30 }], 'upstream series replaces a revised candle point and appends the new one')
  same(dependent.outputs.at(-1)!.series[0].points, [{ time: T0, value: 100 }, { time: T0 + MINUTE, value: 250 }, { time: T0 + 2 * MINUTE, value: 300 }], 'dependent consumes every changed upstream output point')
  directSub.unsubscribe()
  equal(candles.subscriptions[0].unsubscribes, 0, 'releasing a direct subscriber keeps the upstream calculation and candle stream alive for the dependent')
  dependentSub.unsubscribe()
  equal(candles.subscriptions[0].unsubscribes, 1, 'releasing the dependent cascades release to upstream and its candle stream once')
}
// Calculation failures, throwing listeners and invalid requests stay isolated.
{
  const updateFailure = new Error('calculation update failed'), initializeFailure = new Error('calculation initialize failed')
  const good = makeIndicator('good', [tradesInput], [], () => {
    const total = { value: 0 }
    return { initialize: () => output([]), update: (_inputKey, value) => { total.value += (value as Trade).quantity; return output([{ time: (value as Trade).timestamp, value: total.value }]) } }
  })
  const faulty = makeIndicator('faulty', [tradesInput], [], () => ({ initialize: () => output([]), update: () => { throw updateFailure } }))
  const broken = makeIndicator('broken', [tradesInput], [], () => ({ initialize: () => { throw initializeFailure }, update: () => output([]) }))
  const connector = new FakeConnector('fake-a')
  const engine = createIndicatorEngine([good, faulty, broken], { trades: createTradesEngine([connector]), candles: new FakeCandles() })
  const request = (moduleId: string): IndicatorRequest => ({ moduleId, inputs: { trades: { source: 'data', selection: BTC_TRADES } } })
  const normal = makeConsumer(), faultyConsumer = makeConsumer(), brokenConsumer = makeConsumer(), listenerErrors: unknown[] = []
  const throwingListener: IndicatorListener = { onOutput: () => { throw new Error('listener failed') }, onError: (error) => { listenerErrors.push(error) } }
  const normalSub = engine.subscribeIndicator(request('good'), normal.listener), throwingSub = engine.subscribeIndicator(request('good'), throwingListener)
  check(normal.outputs.length === 1 && listenerErrors.length === 1, 'initialize delivers the initial result while a late throwing subscriber stays isolated')
  const faultySub = engine.subscribeIndicator(request('faulty'), faultyConsumer.listener), brokenSub = engine.subscribeIndicator(request('broken'), brokenConsumer.listener)
  check(brokenConsumer.errors[0] === initializeFailure && connector.subscriptions.length === 1, 'initialize failure reports only to its subscriber while sibling calculations share one Trades stream')
  connector.emit(0, makeTrade(42000, 1))
  equal(`${normal.outputs.length}/${faultyConsumer.errors.length}/${brokenConsumer.errors.length}/${listenerErrors.length}`, '2/1/1/2', 'update failure and listener throws stay isolated to their own subscribers')
  equal(faultyConsumer.errors[0], updateFailure, 'failing calculation receives its own update error')
  connector.emit(0, makeTrade(42100, 1))
  equal(`${normal.outputs.length}/${faultyConsumer.errors.length}`, '3/1', 'failed calculation is released while the sibling calculation keeps updating')
  const invalid = makeConsumer(), mismatch = makeConsumer()
  const invalidSub = engine.subscribeIndicator({ moduleId: 'missing', inputs: {} }, invalid.listener)
  engine.subscribeIndicator({ moduleId: 'good', inputs: { trades: { source: 'data', selection: { ...BTC_TRADES, dataType: 'candles' }, timeframe: '1m' } } }, mismatch.listener)
  check(invalid.errors.length === 1 && mismatch.errors.length === 1, 'unknown indicator and mismatched input data type report errors without opening streams')
  normalSub.unsubscribe(); throwingSub.unsubscribe(); faultySub.unsubscribe(); brokenSub.unsubscribe(); invalidSub.unsubscribe()
  equal(connector.subscriptions[0].unsubscribes, 1, 'releasing the last calculation stops its shared stream once')
}
console.log(`PASS: indicator engine checks (${checks} assertions)`)
