/** Deterministic OBI checks: contract, reference snapshots, edge books and shared Order Book stream composition. */
import type {
  AnalysisPoint, Connector, DataCapability, IndicatorOutput, IndicatorParameters, IndicatorValue, ModuleIdentity,
  NumericTolerance, OrderBook, OrderBookCapability, OrderBookLevel, OrderBookListener, OrderBookSubscription,
  TradesListener, TradesSubscription, ValidationRecord,
} from '../../contracts/index.ts'
import { createOrderBookEngine } from '../../engine/index.ts'
import {
  ORDER_BOOK_IMBALANCE_DEFAULT_DEPTH, ORDER_BOOK_IMBALANCE_DEFAULT_LOWER, ORDER_BOOK_IMBALANCE_DEFAULT_UPPER,
  ORDER_BOOK_IMBALANCE_IDENTITY, ORDER_BOOK_IMBALANCE_INPUTS, ORDER_BOOK_IMBALANCE_OUTPUTS, ORDER_BOOK_IMBALANCE_PARAMETERS,
  createOrderBookImbalanceStream, orderBookImbalanceIndicator, type OrderBookImbalanceListener, type OrderBookImbalanceRequest,
} from './orderBookImbalance.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
const throws = (action: () => unknown, message: string): void => { let threw = false; try { action() } catch { threw = true } check(threw, message) }
const tolerance: NumericTolerance = { absolute: 1e-12, relative: 1e-12 }
const within = (actual: number, expected: number): boolean => Math.abs(actual - expected) <= tolerance.absolute + tolerance.relative * Math.abs(expected)
function comparePoints(actual: readonly AnalysisPoint[], expected: readonly AnalysisPoint[], message: string): number {
  equal(actual.length, expected.length, `${message}: point count`)
  let maxError = 0
  for (let index = 0; index < expected.length; index += 1) {
    equal(actual[index].time, expected[index].time, `${message}: time at point ${index}`)
    check(within(actual[index].value, expected[index].value), `${message}: value at point ${index} within tolerance`)
    maxError = Math.max(maxError, Math.abs(actual[index].value - expected[index].value))
  }
  return maxError
}

// Fixed full-snapshot fixture: prices USDT/BTC, quantities BTC, bids descending and asks ascending.
const T0 = 1_700_000_000_000
const level = (price: number, quantity: number): OrderBookLevel => ({ price, quantity })
const book = (timestamp: number, bids: readonly OrderBookLevel[], asks: readonly OrderBookLevel[]): OrderBook =>
  ({ timestamp, venue: 'binance-usdm', symbol: 'BTCUSDT', bids, asks })
const fixture: readonly OrderBook[] = [
  book(T0, [level(42000.5, 2), level(42000, 1), level(41999, 5), level(41800, 100)], [level(42001, 1.5), level(42002, 1.5), level(42003, 4), level(42004, 1000)]),
  book(T0 + 1_000, [level(42010, 4), level(42009.5, 2)], [level(42011, 1), level(42012, 1)]),
  book(T0 + 2_000, [level(42000, 0.5), level(41999, 0.5)], [level(42001, 1.5), level(42002, 2.5)]),
  book(T0 + 3_000, [], []),
  book(T0 + 4_000, [level(42000, 2), level(41999, 1)], []),
  book(T0 + 5_000, [], [level(42001, 3)]),
]
const expected: readonly AnalysisPoint[] = [
  { time: T0, value: 0 }, { time: T0 + 1_000, value: 0.5 }, { time: T0 + 2_000, value: -0.6 },
  { time: T0 + 3_000, value: 0 }, { time: T0 + 4_000, value: 1 }, { time: T0 + 5_000, value: -1 },
]
const deepExpected: readonly AnalysisPoint[] = [{ time: T0, value: (108 - 1007) / 1115 }, ...expected.slice(1)]
const indicatorValue = (item: OrderBook): IndicatorValue => item as unknown as IndicatorValue
const history = (books: readonly OrderBook[] = fixture): Readonly<Record<string, readonly IndicatorValue[]>> => ({ orderBook: books.map(indicatorValue) })

// Indicator Contract declarations.
same(orderBookImbalanceIndicator.identity, ORDER_BOOK_IMBALANCE_IDENTITY, 'indicator exposes its stable module identity')
same(ORDER_BOOK_IMBALANCE_IDENTITY, { id: 'order-book-imbalance', displayName: 'Order Book Imbalance', version: '0.1.0', author: '0xViz' }, 'identity uses the OBI ID, version and author')
equal(orderBookImbalanceIndicator.placement, 'pane', 'OBI renders in a separate pane')
same(ORDER_BOOK_IMBALANCE_INPUTS, [{ key: 'orderBook', source: 'data', dataType: 'orderBook', fields: ['bids', 'asks'] }], 'input declares Order Book bids and asks')
same(orderBookImbalanceIndicator.inputs, ORDER_BOOK_IMBALANCE_INPUTS, 'indicator exposes the declared Order Book input')
same(ORDER_BOOK_IMBALANCE_PARAMETERS, [
  { key: 'depth', label: 'Depth Levels', type: 'number', defaultValue: 10, min: 1, max: 100 },
  { key: 'upper', label: 'Upper threshold', type: 'number', defaultValue: 0.2, min: -1, max: 1 },
  { key: 'lower', label: 'Lower threshold', type: 'number', defaultValue: -0.2, min: -1, max: 1 },
], 'parameters declare depth and upper/lower thresholds with defaults and domains')
same(ORDER_BOOK_IMBALANCE_OUTPUTS, [{ key: 'value', label: 'Order Book Imbalance', kind: 'line' }], 'output declares one imbalance line series')

// Reference validation over the fixed snapshots at depth 2 (6 points, first valid index 0).
const seeded = orderBookImbalanceIndicator.createCalculation({ depth: 2 })
const seededPoints = seeded.initialize(history()).series[0].points
const maxAbsoluteError = comparePoints(seededPoints, expected, 'reference fixture')
const record: ValidationRecord = {
  moduleId: orderBookImbalanceIndicator.identity.id, version: orderBookImbalanceIndicator.identity.version, parameters: { depth: 2 },
  dataset: { id: 'obi-issue-34-fixture-6-snapshots-depth-2', reference: 'Issue #34 hand-computed bid-vs-ask ratio over fixed full order book snapshots', field: 'value', sampleCount: expected.length },
  tolerance, firstValidIndex: 0, comparedCount: seededPoints.length, maxAbsoluteError,
  passed: maxAbsoluteError <= tolerance.absolute + tolerance.relative * Math.max(...expected.map((point) => Math.abs(point.value))),
}
check(record.passed, 'reference validation record passes within the documented tolerance')
equal(record.comparedCount, record.dataset.sampleCount, 'every reference output point is compared')

// Aggregation window depth 2 excludes deeper levels; depth 3 includes one more and excludes the fourth.
const depthThree = orderBookImbalanceIndicator.createCalculation({ depth: 3 }).initialize(history()).series[0].points
check(within(depthThree[0].value, 1 / 15), 'depth 3 includes the third level on both sides (8 bid vs 7 ask)')
same(depthThree.slice(1), expected.slice(1), 'depth 3 leaves snapshots with fewer levels unchanged')
const defaultPoints = orderBookImbalanceIndicator.createCalculation({}).initialize(history()).series[0].points
const explicitDefault = orderBookImbalanceIndicator.createCalculation({
  depth: ORDER_BOOK_IMBALANCE_DEFAULT_DEPTH, upper: ORDER_BOOK_IMBALANCE_DEFAULT_UPPER, lower: ORDER_BOOK_IMBALANCE_DEFAULT_LOWER,
}).initialize(history()).series[0].points
comparePoints(defaultPoints, deepExpected, 'default parameters aggregate the top 10 levels')
comparePoints(explicitDefault, deepExpected, 'explicit defaults equal omitted parameters')

// Empty history, empty/one-sided books, out-of-order snapshots and same-timestamp replacement.
const live = orderBookImbalanceIndicator.createCalculation({ depth: 2 })
same(live.initialize(history([])).series[0].points, [], 'empty history initializes to zero points')
let liveOutput = live.update('orderBook', indicatorValue(fixture[1]))
liveOutput = live.update('orderBook', indicatorValue(fixture[0]))
same(liveOutput.series[0].points, expected.slice(0, 2), 'out-of-order snapshots sort ascending by timestamp')
liveOutput = live.update('orderBook', indicatorValue(book(T0 + 1_000, [level(42010, 1)], [level(42011, 3)])))
same(liveOutput.series[0].points, [{ time: T0, value: 0 }, { time: T0 + 1_000, value: -0.5 }], 'same timestamp replaces the earlier point')
const edges = orderBookImbalanceIndicator.createCalculation({ depth: 2 })
same(edges.update('orderBook', indicatorValue(book(T0, [], []))).series[0].points, [{ time: T0, value: 0 }], 'empty book emits neutral 0 safely')
same(edges.update('orderBook', indicatorValue(book(T0 + 1, [level(42000, 2)], []))).series[0].points.at(-1), { time: T0 + 1, value: 1 }, 'bid-only book emits +1 safely')
same(edges.update('orderBook', indicatorValue(book(T0 + 2, [], [level(42001, 3)]))).series[0].points.at(-1), { time: T0 + 2, value: -1 }, 'ask-only book emits -1 safely')

// Invalid inputs and parameters are rejected.
throws(() => live.update('trades', indicatorValue(fixture[0])), 'unknown input key is rejected')
throws(() => live.update('orderBook', {} as IndicatorValue), 'malformed snapshot without timestamp or sides is rejected')
throws(() => live.update('orderBook', { timestamp: -1, bids: [], asks: [] } as unknown as IndicatorValue), 'negative snapshot timestamp is rejected')
const invalidParameters: readonly IndicatorParameters[] = [
  { depth: 0 }, { depth: 101 }, { depth: 1.5 }, { depth: '10' as unknown as number },
  { upper: -0.2, lower: 0.2 }, { upper: 1.1 }, { lower: -1.1 }, { upper: Number.NaN },
]
for (const parameters of invalidParameters) throws(() => orderBookImbalanceIndicator.createCalculation(parameters), 'invalid depth or thresholds are rejected')

// Shared Order Book stream composition: equivalent requests share calculation/result, distinct parameters share one stream.
class FakeOrderBookConnector implements Connector {
  readonly identity: ModuleIdentity = { id: 'fake-obi', displayName: 'Fake OBI', version: '1.0.0', author: 'test' }
  readonly availableData: readonly DataCapability[] = [{ dataType: 'trades', instruments: ['BTCUSDT'] }]
  readonly orderBookAvailableData: readonly OrderBookCapability[] = [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }]
  readonly subscriptions: Array<{ listener: OrderBookListener; unsubscribes: number }> = []
  subscribeTrades(_instrument: string, _listener: TradesListener): TradesSubscription { return { unsubscribe() {} } }
  subscribeOrderBook(_instrument: string, listener: OrderBookListener): OrderBookSubscription {
    const record = { listener, unsubscribes: 0 }; this.subscriptions.push(record)
    return { unsubscribe: () => { record.unsubscribes += 1 } }
  }
  emit(item: OrderBook): void { this.subscriptions[0].listener.onOrderBook(item) }
}
interface Consumer { outputs: IndicatorOutput[]; errors: unknown[]; listener: OrderBookImbalanceListener }
const consumer = (): Consumer => {
  const outputs: IndicatorOutput[] = [], errors: unknown[] = []
  return { outputs, errors, listener: { onOutput: (output) => { outputs.push(output) }, onError: (error) => { errors.push(error) } } }
}
const connector = new FakeOrderBookConnector()
const stream = createOrderBookImbalanceStream(createOrderBookEngine([connector]))
const request = (parameters?: IndicatorParameters): OrderBookImbalanceRequest => ({
  connectorId: 'fake-obi', instrument: 'BTCUSDT', ...(parameters ? { parameters } : {}),
})
const first = consumer(), second = consumer(), shallow = consumer(), late = consumer()
const firstSub = stream.subscribe(request(), first.listener)
const secondSub = stream.subscribe(request({ depth: 10, upper: 0.2, lower: -0.2 }), second.listener)
const shallowSub = stream.subscribe(request({ depth: 2 }), shallow.listener)
equal(connector.subscriptions.length, 1, 'equivalent and differing OBI requests open one shared Order Book stream')
connector.emit(fixture[0])
equal(first.outputs.length, 1, 'first snapshot publishes one output to each subscriber')
check(first.outputs[0] === second.outputs[0], 'equivalent requests share one calculation result object')
check(first.outputs[0] !== shallow.outputs[0], 'differing depth gets a distinct calculation result')
const lateSub = stream.subscribe(request({ depth: 10 }), late.listener)
equal(`${connector.subscriptions.length}/${late.outputs.length}/${late.outputs[0] === first.outputs[0]}`, '1/1/true', 'late equivalent subscriber reuses the calculation and current result')
for (const item of fixture.slice(1)) connector.emit(item)
comparePoints(first.outputs.at(-1)!.series[0].points, deepExpected, 'shared default-depth output matches the reference')
check(first.outputs.at(-1) === second.outputs.at(-1) && first.outputs.at(-1) === late.outputs.at(-1), 'equivalent subscribers receive the same updated result object')
comparePoints(shallow.outputs.at(-1)!.series[0].points, expected, 'shared depth-2 output matches the reference fixture')
firstSub.unsubscribe(); secondSub.unsubscribe(); lateSub.unsubscribe()
equal(connector.subscriptions[0].unsubscribes, 0, 'remaining shallow calculation keeps the shared Order Book stream open')
const firstCount = first.outputs.length, shallowCount = shallow.outputs.length
connector.emit(fixture[5])
equal(`${first.outputs.length}/${shallow.outputs.length}`, `${firstCount}/${shallowCount + 1}`, 'released subscribers stop receiving while the remaining calculation updates')
shallowSub.unsubscribe()
equal(connector.subscriptions[0].unsubscribes, 1, 'releasing the last calculation stops the Order Book stream once')
const invalid = consumer(), invalidSub = stream.subscribe(request({ depth: 0 }), invalid.listener)
equal(`${invalid.outputs.length}/${invalid.errors.length}/${connector.subscriptions.length}`, '0/1/1', 'invalid parameters report an error without opening another stream')
invalidSub.unsubscribe()
check(first.errors.length + second.errors.length + shallow.errors.length + late.errors.length === 0, 'valid shared submissions reported no errors')

console.log(`PASS: Order Book Imbalance indicator checks (${checks} assertions)`)
