import type { Candle, CandleSeriesEngine, DataSelection, Indicator, IndicatorCalculation, IndicatorInput, IndicatorOutput, IndicatorParameters, IndicatorValue, Timeframe } from '../contracts/index.ts'
import {
  failSharedStream, publishToConsumers, releaseConsumer, reportListenerError, stopUpstream,
  type SharedStreamState, type StreamConsumer, type StreamListener, type StreamSettings, type StreamUpstream,
} from './sharedStream.ts'
import type { TradesEngine } from './tradesEngine.ts'

/** Raw-data input binding; stream settings and candle timeframe participate in calculation identity. */
export interface IndicatorDataBinding { readonly source: 'data'; readonly selection: DataSelection; readonly settings?: StreamSettings; readonly timeframe?: Timeframe }
/** Upstream indicator binding; the module ID comes from the declared input. */
export interface IndicatorUpstreamBinding { readonly source: 'indicator'; readonly parameters?: IndicatorParameters; readonly inputs?: Readonly<Record<string, IndicatorInputBinding>> }
export type IndicatorInputBinding = IndicatorDataBinding | IndicatorUpstreamBinding
/** Request identifying one indicator calculation by module identity, inputs and parameters. */
export interface IndicatorRequest { readonly moduleId: string; readonly parameters?: IndicatorParameters; readonly inputs?: Readonly<Record<string, IndicatorInputBinding>> }
/** Subscriber callbacks for one shared indicator calculation. */
export interface IndicatorListener extends StreamListener { onOutput(output: IndicatorOutput): void }
export interface IndicatorSubscription { unsubscribe(): void }
/** Shared calculation engine: register generic indicators and subscribe on demand. */
export interface IndicatorEngine { subscribeIndicator(request: IndicatorRequest, listener: IndicatorListener): IndicatorSubscription }
/** Shared stream engines used for raw-data inputs. */
export interface IndicatorDataEngines { readonly trades: Pick<TradesEngine, 'subscribeTrades'>; readonly candles: CandleSeriesEngine }

type DataInput = Extract<IndicatorInput, { source: 'data' }>
type UpstreamInput = Extract<IndicatorInput, { source: 'indicator' }>
interface ResolvedDataInput { input: DataInput; source: 'data'; selection: DataSelection; settings?: StreamSettings; timeframe?: Timeframe }
interface ResolvedUpstreamInput { input: UpstreamInput; source: 'indicator'; field: string; calculation: ResolvedCalculation }
type ResolvedInput = ResolvedDataInput | ResolvedUpstreamInput
interface ResolvedCalculation { key: string; indicator: Indicator; parameters: IndicatorParameters; inputs: readonly ResolvedInput[] }
interface InputState { ready: boolean; history?: readonly IndicatorValue[]; candles?: Map<number, Candle>; upstreamValues?: Map<number, number> }
interface CalculationNode extends SharedStreamState<IndicatorListener> {
  resolved: ResolvedCalculation; calculation?: IndicatorCalculation; inputStates: Map<string, InputState>
  pending: Array<{ inputKey: string; value: IndicatorValue }>; initialized: boolean; output?: IndicatorOutput; subscriptions: StreamUpstream[]
}

const INERT_SUBSCRIPTION: IndicatorSubscription = { unsubscribe() {} }
function stableKey(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableKey).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).filter((key) => record[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${stableKey(record[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}
function normalizeParameters(indicator: Indicator, requested: IndicatorParameters | undefined): IndicatorParameters {
  const normalized: Record<string, string | number | boolean> = {}
  for (const key of Object.keys(requested ?? {})) if (!indicator.parameters.some((d) => d.key === key)) throw new Error(`Indicator "${indicator.identity.id}" has no parameter "${key}".`)
  for (const d of indicator.parameters) {
    const value = requested?.[d.key] ?? d.defaultValue
    if (d.type === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`Parameter "${d.key}" must be a number.`)
      if ((d.min !== undefined && value < d.min) || (d.max !== undefined && value > d.max)) throw new Error(`Parameter "${d.key}" is out of range.`)
    } else if (d.type === 'boolean') { if (typeof value !== 'boolean') throw new Error(`Parameter "${d.key}" must be a boolean.`) }
    else if (typeof value !== 'string' || !d.options.includes(value)) throw new Error(`Parameter "${d.key}" must be a declared option.`)
    normalized[d.key] = value
  }
  return normalized
}
function calculationKey(indicator: Indicator, parameters: IndicatorParameters, inputs: readonly ResolvedInput[]): string {
  const entries = inputs.map((item) => item.source === 'data'
    ? { key: item.input.key, source: item.source, dataType: item.input.dataType, fields: item.input.fields, selection: item.selection, settings: item.settings, timeframe: item.timeframe }
    : { key: item.input.key, source: item.source, moduleId: item.input.moduleId, fields: item.input.fields, calculation: item.calculation.key })
    .sort((left, right) => left.key < right.key ? -1 : left.key > right.key ? 1 : 0)
  return stableKey({ module: [indicator.identity.id, indicator.identity.version], parameters, inputs: entries })
}
function resolveCalculation(registry: ReadonlyMap<string, Indicator>, request: IndicatorRequest): ResolvedCalculation {
  const indicator = registry.get(request.moduleId)
  if (!indicator) throw new Error(`Unknown indicator "${request.moduleId}".`)
  const parameters = normalizeParameters(indicator, request.parameters), bindings = request.inputs ?? {}
  for (const key of Object.keys(bindings)) if (!indicator.inputs.some((input) => input.key === key)) throw new Error(`Indicator "${indicator.identity.id}" has no input "${key}".`)
  const inputs = indicator.inputs.map((input): ResolvedInput => {
    const binding = bindings[input.key]
    if (!binding) throw new Error(`Missing input binding "${input.key}" for indicator "${indicator.identity.id}".`)
    if (input.source === 'data') {
      if (binding.source !== 'data') throw new Error(`Input "${input.key}" of indicator "${indicator.identity.id}" requires a data binding.`)
      if (binding.selection.dataType !== input.dataType) throw new Error(`Input "${input.key}" of indicator "${indicator.identity.id}" requires ${input.dataType} data.`)
      if (input.dataType === 'candles' && !binding.timeframe) throw new Error(`Candle input "${input.key}" requires a timeframe binding.`)
      return { input, source: 'data', selection: { connectorId: binding.selection.connectorId, dataType: binding.selection.dataType, instrument: binding.selection.instrument }, settings: binding.settings, timeframe: binding.timeframe }
    }
    if (binding.source !== 'indicator') throw new Error(`Input "${input.key}" of indicator "${indicator.identity.id}" requires an indicator binding.`)
    if (input.fields.length !== 1) throw new Error(`Indicator input "${input.key}" must consume exactly one upstream output field.`)
    return { input, source: 'indicator', field: input.fields[0], calculation: resolveCalculation(registry, { moduleId: input.moduleId, parameters: binding.parameters, inputs: binding.inputs }) }
  })
  return { key: calculationKey(indicator, parameters, inputs), indicator, parameters, inputs }
}
function sameCandle(left: Candle, right: Candle): boolean {
  return left.openTime === right.openTime && left.closeTime === right.closeTime && left.venue === right.venue && left.symbol === right.symbol
    && left.timeframe === right.timeframe && left.open === right.open && left.high === right.high && left.low === right.low
    && left.close === right.close && left.volume === right.volume
}

/** Creates an indicator engine holding one shared calculation per distinct request. */
export function createIndicatorEngine(indicators: readonly Indicator[], dataEngines: IndicatorDataEngines): IndicatorEngine {
  const registry = new Map<string, Indicator>()
  for (const indicator of indicators) {
    if (registry.has(indicator.identity.id)) throw new Error(`Duplicate indicator ID "${indicator.identity.id}" for Indicator engine.`)
    registry.set(indicator.identity.id, indicator)
  }
  const calcs = new Map<string, CalculationNode>()
  const isActive = (node: CalculationNode): boolean => calcs.get(node.key) === node
  const dispose = (node: CalculationNode): void => { node.pending.length = 0; node.inputStates.clear(); node.calculation = undefined; node.output = undefined }
  const fail = (node: CalculationNode, error: unknown): void => failSharedStream(calcs, node, error, dispose)
  function publish(node: CalculationNode, output: IndicatorOutput): void { node.output = output; publishToConsumers(node.consumers, (listener) => listener.onOutput(output)) }
  function applyUpdate(node: CalculationNode, inputKey: string, value: IndicatorValue): void {
    const calculation = node.calculation
    if (!isActive(node) || !node.initialized || !calculation) return
    let output: IndicatorOutput
    try { output = calculation.update(inputKey, value) } catch (error) { fail(node, error); return }
    publish(node, output)
  }
  function receiveValue(node: CalculationNode, inputKey: string, value: IndicatorValue): void {
    if (!isActive(node)) return
    if (!node.initialized) node.pending.push({ inputKey, value })
    else applyUpdate(node, inputKey, value)
  }
  function initialize(node: CalculationNode): void {
    const calculation = node.calculation
    if (!isActive(node) || node.initialized || !calculation) return
    for (const state of node.inputStates.values()) if (!state.ready) return
    const history: Record<string, readonly IndicatorValue[]> = {}
    for (const [key, state] of node.inputStates) history[key] = state.history ?? []
    let output: IndicatorOutput
    try { output = calculation.initialize(history) } catch (error) { fail(node, error); return }
    node.initialized = true
    publish(node, output)
    for (const update of node.pending.splice(0)) { if (!isActive(node)) return; applyUpdate(node, update.inputKey, update.value) }
  }
  function receiveHistory(node: CalculationNode, inputKey: string, history: readonly IndicatorValue[]): void {
    if (!isActive(node)) return
    const state = node.inputStates.get(inputKey)
    if (!state || state.ready) return
    state.ready = true; state.history = history; initialize(node)
  }
  function receiveCandles(node: CalculationNode, inputKey: string, state: InputState, candles: readonly Candle[]): void {
    if (!isActive(node)) return
    if (!state.ready) {
      state.history = candles; state.candles = new Map(candles.map((candle) => [candle.openTime, candle])); state.ready = true; initialize(node); return
    }
    const known = state.candles ?? new Map<number, Candle>()
    for (const candle of candles) {
      const previous = known.get(candle.openTime)
      if (previous && sameCandle(previous, candle)) continue
      known.set(candle.openTime, candle); receiveValue(node, inputKey, candle)
      if (!isActive(node)) return
    }
    state.candles = known
  }
  function receiveUpstream(node: CalculationNode, input: ResolvedUpstreamInput, state: InputState, output: IndicatorOutput): void {
    if (!isActive(node)) return
    const points = output.series.find((series) => series.key === input.field)?.points ?? []
    if (!state.ready) {
      state.history = [...points]; state.upstreamValues = new Map(points.map((point) => [point.time, point.value])); state.ready = true; initialize(node); return
    }
    const known = state.upstreamValues ?? new Map<number, number>()
    for (const point of points) {
      if (known.get(point.time) === point.value) continue
      known.set(point.time, point.value); receiveValue(node, input.input.key, point)
      if (!isActive(node)) return
    }
    state.upstreamValues = known
  }
  function subscribeData(node: CalculationNode, input: ResolvedDataInput, state: InputState): IndicatorSubscription {
    const key = input.input.key
    if (input.input.dataType === 'trades') {
      const subscription = dataEngines.trades.subscribeTrades({
        connectorId: input.selection.connectorId, dataType: 'trades', instrument: input.selection.instrument,
        ...(input.settings ? { settings: input.settings } : {}),
      }, { onTrade: (trade) => receiveValue(node, key, trade), onError: (error) => fail(node, error) })
      if (isActive(node)) receiveHistory(node, key, [])
      return subscription
    }
    return dataEngines.candles.subscribeCandles({
      connectorId: input.selection.connectorId, dataType: 'candles', instrument: input.selection.instrument, timeframe: input.timeframe as Timeframe,
    }, { onCandles: (candles) => receiveCandles(node, key, state, candles), onError: (error) => fail(node, error) })
  }
  function setup(node: CalculationNode): void {
    for (const input of node.resolved.inputs) {
      if (!isActive(node)) return
      const state = node.inputStates.get(input.input.key)!
      let subscription: IndicatorSubscription
      try {
        subscription = input.source === 'data' ? subscribeData(node, input, state)
          : subscribeResolved(input.calculation, { onOutput: (output) => receiveUpstream(node, input, state, output), onError: (error) => fail(node, error) })
      } catch (error) { fail(node, error); return }
      if (!isActive(node)) { stopUpstream(subscription); return }
      node.subscriptions.push(subscription)
    }
  }
  function subscribeResolved(resolved: ResolvedCalculation, listener: IndicatorListener): IndicatorSubscription {
    const existing = calcs.get(resolved.key)
    if (existing) {
      const consumer: StreamConsumer<IndicatorListener> = { listener, active: true }
      existing.consumers.add(consumer)
      if (existing.output) { try { listener.onOutput(existing.output) } catch (error) { reportListenerError(listener, error) } }
      return { unsubscribe: () => releaseConsumer(calcs, existing, consumer, dispose) }
    }
    let calculation: IndicatorCalculation
    try { calculation = resolved.indicator.createCalculation(resolved.parameters) } catch (error) { reportListenerError(listener, error); return INERT_SUBSCRIPTION }
    const node: CalculationNode = {
      key: resolved.key, consumers: new Set<StreamConsumer<IndicatorListener>>(), resolved, calculation,
      inputStates: new Map(resolved.inputs.map((input): [string, InputState] => [input.input.key, { ready: false }])),
      pending: [], initialized: false, subscriptions: [],
    }
    const consumer: StreamConsumer<IndicatorListener> = { listener, active: true }
    node.consumers.add(consumer)
    node.upstream = { unsubscribe() { for (const subscription of node.subscriptions.splice(0)) stopUpstream(subscription) } }
    calcs.set(resolved.key, node); setup(node)
    if (!isActive(node)) return INERT_SUBSCRIPTION
    return { unsubscribe: () => releaseConsumer(calcs, node, consumer, dispose) }
  }
  return {
    subscribeIndicator: (request, listener) => {
      let resolved: ResolvedCalculation
      try { resolved = resolveCalculation(registry, request) } catch (error) { reportListenerError(listener, error); return INERT_SUBSCRIPTION }
      return subscribeResolved(resolved, listener)
    },
  }
}
