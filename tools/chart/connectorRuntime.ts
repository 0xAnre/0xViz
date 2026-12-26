/** Shared multi-connector runtime: one connector set and one engine set per browser page for chart indicators and shared tools. */
import type { CandleSeriesEngine, Connector } from '../../contracts/index.ts'
import type { OrderBookEngine, TradesEngine } from '../../engine/index.ts'
import { createCandlesEngine, createOrderBookEngine, createTradesEngine } from '../../engine/index.ts'
import { createBinanceUsdmConnector } from '../../connectors/binance/connector.ts'
import { createHyperliquidConnector } from '../../connectors/hyperliquid/connector.ts'
import { createLighterConnector } from '../../connectors/lighter/connector.ts'

/** Shipped connector set: Binance USD-M, Hyperliquid and Lighter. CCXT Pro imports stay lazy until a stream or fetch starts. */
export const DEFAULT_CONNECTORS: readonly Connector[] = [
  createBinanceUsdmConnector(),
  createHyperliquidConnector(),
  createLighterConnector(),
]

/** Shared Candle series, Trades and Order Book engines over one connector set; matching requests share one upstream per key. */
export interface ConnectorEngineSet {
  readonly candles: CandleSeriesEngine
  readonly trades: TradesEngine
  readonly orderBook: OrderBookEngine
}

/** Creates one engine set over the given connectors; engines reject unsupported capabilities or instruments per request. */
export function createConnectorEngines(connectors: readonly Connector[] = DEFAULT_CONNECTORS): ConnectorEngineSet {
  return {
    candles: createCandlesEngine(connectors),
    trades: createTradesEngine(connectors),
    orderBook: createOrderBookEngine(connectors),
  }
}

/** One shared engine set per browser page; KPI Card/Trades Table and chart indicator consumers reuse these engines. */
export const connectorEngines: ConnectorEngineSet = createConnectorEngines()
