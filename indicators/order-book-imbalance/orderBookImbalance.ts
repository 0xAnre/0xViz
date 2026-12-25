import type {
  Indicator, IndicatorCalculation, IndicatorInput, IndicatorOutput, IndicatorParameterDefinition,
  IndicatorParameters, IndicatorValue, ModuleIdentity, OrderBook, OrderBookLevel,
} from '../../contracts/index.ts'
import {
  failSharedStream, publishToConsumers, releaseConsumer, reportListenerError, stopUpstream,
  type OrderBookEngine, type SharedStreamState, type StreamConsumer, type StreamSettings, type StreamUpstream,
} from '../../engine/index.ts'

/** Stable identity for the Order Book Imbalance indicator module. */
export const ORDER_BOOK_IMBALANCE_IDENTITY: ModuleIdentity = {
  id: 'order-book-imbalance', displayName: 'Order Book Imbalance', version: '0.1.0', author: '0xViz',
}
export const ORDER_BOOK_IMBALANCE_DEFAULT_DEPTH = 10
export const ORDER_BOOK_IMBALANCE_DEFAULT_UPPER = 0.2
export const ORDER_BOOK_IMBALANCE_DEFAULT_LOWER = -0.2
const MIN_DEPTH = 1, MAX_DEPTH = 100
const ORDER_BOOK_INPUT_KEY = 'orderBook', SERIES_KEY = 'value'

/** Order Book is an extended data capability outside contracts/module.ts DataType; declared accurately for the contract. */
export const ORDER_BOOK_IMBALANCE_INPUTS: readonly {
  readonly key: string; readonly source: 'data'; readonly dataType: 'orderBook'; readonly fields: readonly string[]
}[] = [
  { key: ORDER_BOOK_INPUT_KEY, source: 'data', dataType: 'orderBook', fields: ['bids', 'asks'] },
]
export const ORDER_BOOK_IMBALANCE_PARAMETERS: readonly IndicatorParameterDefinition[] = [
  { key: 'depth', label: 'Depth Levels', type: 'number', defaultValue: ORDER_BOOK_IMBALANCE_DEFAULT_DEPTH, min: MIN_DEPTH, max: MAX_DEPTH },
  { key: 'upper', label: 'Upper threshold', type: 'number', defaultValue: ORDER_BOOK_IMBALANCE_DEFAULT_UPPER, min: -1, max: 1 },
  { key: 'lower', label: 'Lower threshold', type: 'number', defaultValue: ORDER_BOOK_IMBALANCE_DEFAULT_LOWER, min: -1, max: 1 },
]
export const ORDER_BOOK_IMBALANCE_OUTPUTS = [{ key: SERIES_KEY, label: 'Order Book Imbalance', kind: 'line' }] as const

interface ResolvedParameters { readonly depth: number; readonly lower: number; readonly upper: number }

function resolveParameters(parameters: IndicatorParameters): ResolvedParameters {
  const depth = parameters.depth ?? ORDER_BOOK_IMBALANCE_DEFAULT_DEPTH
  if (typeof depth !== 'number' || !Number.isInteger(depth) || depth < MIN_DEPTH || depth > MAX_DEPTH) {
    throw new Error(`Order Book Imbalance depth must be an integer between ${MIN_DEPTH} and ${MAX_DEPTH}.`)
  }
  const upper = parameters.upper ?? ORDER_BOOK_IMBALANCE_DEFAULT_UPPER
  const lower = parameters.lower ?? ORDER_BOOK_IMBALANCE_DEFAULT_LOWER
  if (typeof upper !== 'number' || typeof lower !== 'number' || !Number.isFinite(upper) || !Number.isFinite(lower)
    || lower < -1 || upper > 1 || lower >= upper) {
    throw new Error('Order Book Imbalance thresholds must satisfy -1 <= lower < upper <= 1.')
  }
  return { depth, lower, upper }
}

function expectOrderBook(value: IndicatorValue): OrderBook {
  if (typeof value !== 'object' || value === null) throw new Error('Order Book Imbalance consumes Order Book snapshots.')
  const candidate = value as unknown as Partial<OrderBook>
  if (typeof candidate.timestamp !== 'number' || !Number.isSafeInteger(candidate.timestamp) || candidate.timestamp < 0
    || !Array.isArray(candidate.bids) || !Array.isArray(candidate.asks)) {
    throw new Error('Order Book Imbalance consumes Order Book snapshots with timestamp, bids and asks.')
  }
  return candidate as OrderBook
}

function sideVolume(levels: readonly OrderBookLevel[], depth: number): number {
  let total = 0
  for (const level of levels.slice(0, depth)) {
    if (level && typeof level.quantity === 'number' && Number.isFinite(level.quantity) && level.quantity > 0) total += level.quantity
  }
  return total
}

/** Dimensionless bid-vs-ask quantity imbalance over the top `depth` levels; empty book is neutral 0. */
function imbalance(orderBook: OrderBook, depth: number): number {
  const bidVolume = sideVolume(orderBook.bids, depth), askVolume = sideVolume(orderBook.asks, depth)
  const total = bidVolume + askVolume
  return total === 0 ? 0 : (bidVolume - askVolume) / total
}

function createCalculation(parameters: IndicatorParameters): IndicatorCalculation {
  const { depth } = resolveParameters(parameters)
  const values = new Map<number, number>()
  const output = (): IndicatorOutput => ({
    series: [{
      key: SERIES_KEY,
      points: [...values.entries()].sort(([left], [right]) => left - right).map(([time, value]) => ({ time, value })),
    }],
  })
  function apply(value: IndicatorValue): void {
    const orderBook = expectOrderBook(value)
    values.set(orderBook.timestamp, imbalance(orderBook, depth))
  }
  return {
    initialize(history) {
      values.clear()
      for (const value of history[ORDER_BOOK_INPUT_KEY] ?? []) apply(value)
      return output()
    },
    update(inputKey, value) {
      if (inputKey !== ORDER_BOOK_INPUT_KEY) throw new Error(`Order Book Imbalance consumes only the "${ORDER_BOOK_INPUT_KEY}" input.`)
      apply(value)
      return output()
    },
  }
}

/** Order Book Imbalance pane indicator implementing the Indicator Contract. */
export const orderBookImbalanceIndicator: Indicator = {
  identity: ORDER_BOOK_IMBALANCE_IDENTITY,
  inputs: ORDER_BOOK_IMBALANCE_INPUTS as unknown as readonly IndicatorInput[],
  parameters: ORDER_BOOK_IMBALANCE_PARAMETERS,
  outputs: ORDER_BOOK_IMBALANCE_OUTPUTS,
  placement: 'pane',
  createCalculation,
}

export interface OrderBookImbalanceRequest {
  readonly connectorId: string
  readonly instrument: string
  readonly settings?: StreamSettings
  readonly parameters?: IndicatorParameters
}
export interface OrderBookImbalanceListener {
  onOutput(output: IndicatorOutput): void
  onError?(error: unknown): void
}
export interface OrderBookImbalanceSubscription { unsubscribe(): void }
export interface OrderBookImbalanceStream {
  subscribe(request: OrderBookImbalanceRequest, listener: OrderBookImbalanceListener): OrderBookImbalanceSubscription
}

interface CalculationNode extends SharedStreamState<OrderBookImbalanceListener> {
  readonly calculation: IndicatorCalculation
  output?: IndicatorOutput
}
const INERT_SUBSCRIPTION: OrderBookImbalanceSubscription = { unsubscribe() {} }
function disposeNode(node: CalculationNode): void { node.output = undefined }
function calculationKey(request: OrderBookImbalanceRequest, resolved: ResolvedParameters): string {
  const settings = request.settings
  const entries = settings ? Object.keys(settings).sort().map((key) => [key, settings[key]]) : []
  return JSON.stringify([ORDER_BOOK_IMBALANCE_IDENTITY.id, ORDER_BOOK_IMBALANCE_IDENTITY.version, request.connectorId, request.instrument, entries, resolved])
}

/**
 * Composes the shared Order Book engine stream with shared OBI calculations (same parameters, selection
 * and stream settings share one calculation/result; differing parameters share the raw stream).
 */
export function createOrderBookImbalanceStream(engine: Pick<OrderBookEngine, 'subscribeOrderBook'>): OrderBookImbalanceStream {
  const nodes = new Map<string, CalculationNode>()
  function subscribe(request: OrderBookImbalanceRequest, listener: OrderBookImbalanceListener): OrderBookImbalanceSubscription {
    let resolved: ResolvedParameters, calculation: IndicatorCalculation
    try {
      resolved = resolveParameters(request.parameters ?? {})
      calculation = orderBookImbalanceIndicator.createCalculation({ depth: resolved.depth, lower: resolved.lower, upper: resolved.upper })
    } catch (error) { reportListenerError(listener, error); return INERT_SUBSCRIPTION }
    const key = calculationKey(request, resolved), existing = nodes.get(key)
    if (existing) {
      const consumer: StreamConsumer<OrderBookImbalanceListener> = { listener, active: true }
      existing.consumers.add(consumer)
      if (existing.output) { try { listener.onOutput(existing.output) } catch (error) { reportListenerError(listener, error) } }
      return { unsubscribe: () => releaseConsumer(nodes, existing, consumer, disposeNode) }
    }
    const node: CalculationNode = { key, consumers: new Set(), calculation }
    const consumer: StreamConsumer<OrderBookImbalanceListener> = { listener, active: true }
    node.consumers.add(consumer)
    nodes.set(key, node)
    let upstream: StreamUpstream
    try {
      upstream = engine.subscribeOrderBook({
        connectorId: request.connectorId, dataType: 'orderBook', instrument: request.instrument,
        ...(request.settings ? { settings: request.settings } : {}),
      }, {
        onOrderBook(orderBook: OrderBook) {
          if (nodes.get(key) !== node) return
          let output: IndicatorOutput
          try { output = node.calculation.update(ORDER_BOOK_INPUT_KEY, orderBook as unknown as IndicatorValue) }
          catch (error) { failSharedStream(nodes, node, error, disposeNode); return }
          node.output = output
          publishToConsumers(node.consumers, (current) => current.onOutput(output))
        },
        onError(error) { if (nodes.get(key) === node) failSharedStream(nodes, node, error, disposeNode) },
      })
    } catch (error) { failSharedStream(nodes, node, error, disposeNode); return INERT_SUBSCRIPTION }
    if (nodes.get(key) !== node) { stopUpstream(upstream); return INERT_SUBSCRIPTION }
    node.upstream = upstream
    return { unsubscribe: () => releaseConsumer(nodes, node, consumer, disposeNode) }
  }
  return { subscribe }
}
