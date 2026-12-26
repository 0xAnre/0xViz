/** Deterministic multi-connector runtime checks: shared engine set, KPI/Trades Table sharing, Candles, Order Book, capability errors and boundaries. */
// @ts-ignore project test harness lacks @types/node declarations
import { readFileSync } from 'node:fs'
import type {
  Candle, CandlesListener, CandlesSubscription, Connector, DataCapability, ModuleIdentity, OrderBook, OrderBookCapability,
  OrderBookListener, OrderBookSubscription, Timeframe, Trade, TradesListener, TradesSubscription,
} from '../../contracts/index.ts'
import { applyKpiSelection, EMPTY_KPI_CARD_SELECTION, kpiRequestKey, kpiSelectionRequest, LAST_PRICE_VALUE } from '../kpi-card/kpiCardModel.ts'
import { applyTradesTableSelection, EMPTY_TRADES_TABLE_SELECTION, TRADES_TABLE_VALUE, tradesTableRequestKey, tradesTableSelectionRequest } from '../trades-table/tradesTableModel.ts'
import { chartIndicatorRuntime, createChartIndicatorRuntime } from './indicatorRuntime.ts'
import { connectorEngines, createConnectorEngines, DEFAULT_CONNECTORS } from './connectorRuntime.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const eq = (actual: unknown, expected: unknown, message: string) => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string) => eq(JSON.stringify(actual), JSON.stringify(expected), message)
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
const T0 = 1_700_000_000_000, MIN = 60_000

interface SubscriptionRecord<TListener> { listener: TListener; active: boolean; stops: number }
const activeCount = (records: readonly SubscriptionRecord<unknown>[]): number => records.filter((record) => record.active).length

class FixtureConnector implements Connector {
  readonly identity: ModuleIdentity
  readonly availableData: readonly DataCapability[]
  readonly orderBookAvailableData: readonly OrderBookCapability[] = [{ dataType: 'orderBook', instruments: ['BTCUSDT'] }]
  readonly tradeSubs: SubscriptionRecord<TradesListener>[] = []
  readonly candleSubs: SubscriptionRecord<CandlesListener>[] = []
  readonly bookSubs: SubscriptionRecord<OrderBookListener>[] = []
  constructor(id: string, options: { candles?: boolean } = {}) {
    this.identity = { id, displayName: id, version: '0.1.0', author: 'test' }
    this.availableData = options.candles
      ? [{ dataType: 'trades', instruments: ['BTCUSDT'] }, { dataType: 'candles', instruments: ['BTCUSDT'] }]
      : [{ dataType: 'trades', instruments: ['BTCUSDT'] }]
  }
  private record<TListener>(list: SubscriptionRecord<TListener>[], listener: TListener): SubscriptionRecord<TListener> {
    const record = { listener, active: true, stops: 0 }
    list.push(record)
    return record
  }
  subscribeTrades(_instrument: string, listener: TradesListener): TradesSubscription {
    const record = this.record(this.tradeSubs, listener)
    return { unsubscribe: () => { if (!record.active) return; record.active = false; record.stops += 1 } }
  }
  fetchCandleHistory(_instrument: string): Promise<readonly Candle[]> { return Promise.resolve([]) }
  subscribeCandles(_instrument: string, _timeframe: Timeframe, listener: CandlesListener): CandlesSubscription {
    const record = this.record(this.candleSubs, listener)
    return { unsubscribe: () => { if (!record.active) return; record.active = false; record.stops += 1 } }
  }
  subscribeOrderBook(_instrument: string, listener: OrderBookListener): OrderBookSubscription {
    const record = this.record(this.bookSubs, listener)
    return { unsubscribe: () => { if (!record.active) return; record.active = false; record.stops += 1 } }
  }
  emitTrade(trade: Trade): void { for (const record of this.tradeSubs) if (record.active) record.listener.onTrade(trade) }
  emitCandle(candle: Candle): void { for (const record of this.candleSubs) if (record.active) record.listener.onCandle(candle) }
  emitBook(orderBook: OrderBook): void { for (const record of this.bookSubs) if (record.active) record.listener.onOrderBook(orderBook) }
}
const trade = (connectorId: string, index: number): Trade => ({ timestamp: T0 + index, venue: connectorId, symbol: 'BTCUSDT', price: 67_000 + index, quantity: 0.5, side: 'buy', tradeId: `${connectorId}-${index}` })
const candle = (venue: string, index: number): Candle => ({ openTime: T0 + index * MIN, closeTime: T0 + index * MIN + MIN - 1, venue, symbol: 'BTCUSDT', timeframe: '1m', open: 100, high: 101, low: 99, close: 100.5, volume: 2 })

const selectKpi = (connectorId: string) => kpiSelectionRequest(applyKpiSelection(applyKpiSelection(applyKpiSelection(applyKpiSelection(EMPTY_KPI_CARD_SELECTION, 'connectorId', connectorId), 'instrument', 'BTCUSDT'), 'dataType', 'trades'), 'value', LAST_PRICE_VALUE))
const selectTradesTable = (connectorId: string) => tradesTableSelectionRequest(applyTradesTableSelection(applyTradesTableSelection(applyTradesTableSelection(applyTradesTableSelection(EMPTY_TRADES_TABLE_SELECTION, 'connectorId', connectorId), 'instrument', 'BTCUSDT'), 'dataType', 'trades'), 'value', TRADES_TABLE_VALUE))

// Default connector set and shared singleton engines.
same(DEFAULT_CONNECTORS.map((connector) => connector.identity.id), ['binance-usdm', 'hyperliquid', 'lighter'], 'default runtime bundles Binance USD-M, Hyperliquid and Lighter connectors')
check(DEFAULT_CONNECTORS[0].availableData.some((capability) => capability.dataType === 'candles' && capability.instruments.includes('BTCUSDT')) && DEFAULT_CONNECTORS[1].availableData.some((capability) => capability.dataType === 'candles' && capability.instruments.includes('BTCUSDT')), 'default connector set supplies Candles from Binance USD-M and Hyperliquid')
check(!DEFAULT_CONNECTORS[2].availableData.some((capability) => capability.dataType === 'candles'), 'Lighter stays without a Candles capability in the default set')
check(DEFAULT_CONNECTORS.every((connector) => connector.orderBookAvailableData?.some((capability) => capability.instruments.includes('BTCUSDT')) === true), 'every default connector declares BTCUSDT Order Book data')
check(!DEFAULT_CONNECTORS.some((connector) => connector.identity.id === 'mdv' || connector.identity.id === 'polymarket'), 'MDV and Polymarket stay excluded from the browser runtime engine set')
check(chartIndicatorRuntime.candles === connectorEngines.candles && chartIndicatorRuntime.trades === connectorEngines.trades && chartIndicatorRuntime.orderBook === connectorEngines.orderBook, 'chart indicator runtime reuses the shared multi-connector engine instances')

// KPI Card and Trades Table share one multi-connector Trades engine upstream per connector/instrument key.
{
  const binance = new FixtureConnector('binance-usdm', { candles: true }), hyperliquid = new FixtureConnector('hyperliquid', { candles: true }), lighter = new FixtureConnector('lighter')
  const engines = createConnectorEngines([binance, hyperliquid, lighter])
  const kpiHyper = selectKpi('hyperliquid'), tableHyper = selectTradesTable('hyperliquid')
  same(kpiHyper, tableHyper, 'KPI Card and Trades Table build the same Hyperliquid Trades request')
  check(kpiRequestKey(kpiHyper) === tradesTableRequestKey(tableHyper), 'KPI Card and Trades Table derive the same Hyperliquid stream key')
  const kpiReceived: Trade[] = [], tableReceived: Trade[] = []
  const kpiSub = engines.trades.subscribeTrades(kpiHyper!, { onTrade: (received) => kpiReceived.push(received) })
  const tableSub = engines.trades.subscribeTrades(tableHyper!, { onTrade: (received) => tableReceived.push(received) })
  same([hyperliquid.tradeSubs.length, binance.tradeSubs.length, lighter.tradeSubs.length], [1, 0, 0], 'KPI Card and Trades Table share one Hyperliquid upstream')
  hyperliquid.emitTrade(trade('hyperliquid', 1))
  check(kpiReceived.length === 1 && tableReceived.length === 1 && kpiReceived[0] === tableReceived[0], 'one normalised Hyperliquid trade reaches both Tools')
  kpiSub.unsubscribe()
  same(activeCount(hyperliquid.tradeSubs), 1, 'closing KPI Card keeps the shared Hyperliquid upstream for Trades Table')
  hyperliquid.emitTrade(trade('hyperliquid', 2))
  same([kpiReceived.length, tableReceived.length], [1, 2], 'remaining Tool keeps receiving trades after KPI Card closes')
  tableSub.unsubscribe()
  same([activeCount(hyperliquid.tradeSubs), hyperliquid.tradeSubs[0].stops], [0, 1], 'closing the last consumer releases the Hyperliquid upstream once')

  const kpiLighter = selectKpi('lighter'), kpiBinance = selectKpi('binance-usdm')
  check(kpiRequestKey(kpiLighter) !== kpiRequestKey(kpiHyper) && kpiRequestKey(kpiLighter) !== kpiRequestKey(kpiBinance), 'each Connector has a distinct shared Trades key')
  const lighterReceived: Trade[] = [], binanceReceived: Trade[] = []
  const lighterSub = engines.trades.subscribeTrades(kpiLighter!, { onTrade: (received) => lighterReceived.push(received) })
  const binanceSub = engines.trades.subscribeTrades(kpiBinance!, { onTrade: (received) => binanceReceived.push(received) })
  same([binance.tradeSubs.length, hyperliquid.tradeSubs.length, lighter.tradeSubs.length], [1, 1, 1], 'Binance, Hyperliquid and Lighter selections open independent Trades upstreams')
  lighter.emitTrade(trade('lighter', 3)); binance.emitTrade(trade('binance-usdm', 4))
  check(lighterReceived.length === 1 && lighterReceived[0].venue === 'lighter' && binanceReceived.length === 1 && binanceReceived[0].venue === 'binance-usdm', 'each Connector delivers only its own normalised trades')
  lighterSub.unsubscribe(); binanceSub.unsubscribe()
  same([activeCount(binance.tradeSubs), activeCount(lighter.tradeSubs)], [0, 0], 'releasing Binance and Lighter selections stops their upstreams')
  const unsupportedErrors: unknown[] = []
  const unsupportedSub = engines.trades.subscribeTrades({ connectorId: 'binance-usdm', dataType: 'trades', instrument: 'ETHUSDT' }, { onTrade: () => {}, onError: (error) => unsupportedErrors.push(error) })
  check(unsupportedErrors.length === 1 && unsupportedErrors[0] instanceof Error && unsupportedErrors[0].message.includes('does not supply trades for ETHUSDT'), 'unsupported instrument/connector failures report gracefully without starting upstreams')
  unsupportedSub.unsubscribe()
  same([binance.tradeSubs.length, hyperliquid.tradeSubs.length, lighter.tradeSubs.length], [1, 1, 1], 'unsupported Trades requests open no connector upstream')

  // Candles support Binance and Hyperliquid per selected connector; Lighter stays gracefully unavailable.
  let binanceCandles = 0, hyperliquidCandles = 0
  const binanceSubCandles = engines.candles.subscribeCandles({ connectorId: 'binance-usdm', dataType: 'candles', instrument: 'BTCUSDT', timeframe: '1m' }, { onCandles: () => { binanceCandles += 1 } })
  const hyperliquidSubCandles = engines.candles.subscribeCandles({ connectorId: 'hyperliquid', dataType: 'candles', instrument: 'BTCUSDT', timeframe: '1m' }, { onCandles: () => { hyperliquidCandles += 1 } })
  same([binance.candleSubs.length, hyperliquid.candleSubs.length, lighter.candleSubs.length], [1, 1, 0], 'candles engine opens Binance USD-M and Hyperliquid streams for the selected Connector')
  hyperliquid.emitCandle(candle('hyperliquid', 0))
  await flush()
  check(binanceCandles > 0 && hyperliquidCandles > 0, 'resolved candle history publishes one initial series per selected Connector')
  const lighterCandleErrors: unknown[] = []
  const lighterCandleSub = engines.candles.subscribeCandles({ connectorId: 'lighter', dataType: 'candles', instrument: 'BTCUSDT', timeframe: '1m' }, { onCandles: () => {}, onError: (error) => lighterCandleErrors.push(error) })
  check(lighterCandleErrors.length === 1 && lighterCandleErrors[0] instanceof Error && lighterCandleErrors[0].message.includes('does not supply candles for BTCUSDT'), 'Lighter candle requests fail gracefully with an explicit capability reason')
  lighterCandleSub.unsubscribe()
  same(lighter.candleSubs.length, 0, 'Lighter candle requests open no upstream subscription')
  binanceSubCandles.unsubscribe(); hyperliquidSubCandles.unsubscribe()
  same([binance.candleSubs[0].stops, hyperliquid.candleSubs[0].stops], [1, 1], 'releasing candle consumers stops each selected connector upstream once')

  // Order Book engine supports all three shipped connectors and keeps excluded connectors unavailable.
  const book = (connectorId: string, received: OrderBook[] = []) => engines.orderBook.subscribeOrderBook({ connectorId, dataType: 'orderBook', instrument: 'BTCUSDT' }, { onOrderBook: (snapshot) => received.push(snapshot) })
  const lighterBooks: OrderBook[] = []
  const binanceBook = book('binance-usdm'), hyperliquidBook = book('hyperliquid'), lighterBook = book('lighter', lighterBooks)
  same([binance.bookSubs.length, hyperliquid.bookSubs.length, lighter.bookSubs.length], [1, 1, 1], 'Order Book engine opens Binance, Hyperliquid and Lighter streams')
  lighter.emitBook({ timestamp: T0, venue: 'lighter', symbol: 'BTCUSDT', bids: [{ price: 100, quantity: 2 }], asks: [{ price: 101, quantity: 1 }] })
  check(lighterBooks.length === 1 && lighterBooks[0].venue === 'lighter', 'Lighter Order Book snapshots reach consumers')
  binanceBook.unsubscribe(); hyperliquidBook.unsubscribe(); lighterBook.unsubscribe()
  same([binance.bookSubs[0].stops, hyperliquid.bookSubs[0].stops, lighter.bookSubs[0].stops], [1, 1, 1], 'Order Book upstreams release once per last consumer')
  const mdvErrors: unknown[] = []
  const mdvSub = engines.orderBook.subscribeOrderBook({ connectorId: 'mdv', dataType: 'orderBook', instrument: 'BTCUSDT' }, { onOrderBook: () => {}, onError: (error) => mdvErrors.push(error) })
  check(mdvErrors.length === 1 && mdvErrors[0] instanceof Error && mdvErrors[0].message.includes('Unknown connector "mdv"'), 'MDV stays outside the default browser runtime and reports gracefully')
  mdvSub.unsubscribe()

  // Chart indicator runtime injection reuses the same engine instances.
  const injectedRuntime = createChartIndicatorRuntime([binance, hyperliquid, lighter], { engines })
  check(injectedRuntime.candles === engines.candles && injectedRuntime.trades === engines.trades && injectedRuntime.orderBook === engines.orderBook, 'chart indicator runtime accepts and reuses an injected shared engine set')
}

// Source boundaries: shared runtime factories, widget wiring and lazy transport boundaries.
const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const runtimeSource = read('./connectorRuntime.ts'), indicatorSource = read('./indicatorRuntime.ts')
const kpiSource = read('../kpi-card/KpiCardTool.tsx'), tradesTableSource = read('../trades-table/TradesTableTool.tsx'), chartSource = read('../candlestick/CandlestickChartTool.tsx')
check(!/(?:from|import\()\s*['"]ccxt/i.test(runtimeSource) && !/(?:from|import\()\s*['"](?:ccxt|lightweight-charts)/.test(indicatorSource), 'shared runtime modules have no static CCXT or chart-library import')
check(!/new WebSocket|EventSource|fetch\(|Math\.random|demo/.test(runtimeSource), 'shared runtime opens no direct connection and ships no synthetic data')
check(runtimeSource.includes('createBinanceUsdmConnector(') && runtimeSource.includes('createHyperliquidConnector(') && runtimeSource.includes('createLighterConnector(') && runtimeSource.includes('createTradesEngine(') && runtimeSource.includes('createCandlesEngine(') && runtimeSource.includes('createOrderBookEngine('), 'shared runtime constructs one multi-connector engine set from the three shipped connectors')
check(runtimeSource.includes('export const connectorEngines') && runtimeSource.includes('export const DEFAULT_CONNECTORS'), 'shared runtime exports the singleton engine set and connector set')
check(kpiSource.includes("import { connectorEngines } from '../chart/connectorRuntime.ts'") && kpiSource.includes('export const tradesEngine = connectorEngines.trades') && !kpiSource.includes('createTradesEngine('), 'KPI Card Tool exports the shared Trades engine without creating another engine')
check(tradesTableSource.includes("import { tradesEngine } from '../kpi-card/KpiCardTool.tsx'") && tradesTableSource.includes('subscribeTrades('), 'Trades Table Tool reuses the shared Trades engine')
check(indicatorSource.includes("from './connectorRuntime.ts'") && indicatorSource.includes('DEFAULT_CONNECTORS') && indicatorSource.includes('connectorEngines'), 'chart indicator runtime consumes the shared multi-connector runtime')
check(chartSource.includes('chartConnectorOptions(') && chartSource.includes('chartInstrumentOptions(') && chartSource.includes('chartIndicatorRuntime.candles'), 'Candlestick Chart Tool uses metadata Connector/Symbol options and the shared candle engine')

console.log(`PASS: multi-connector runtime checks (${checks} assertions)`)
