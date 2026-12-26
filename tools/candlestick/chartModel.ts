import { TIMEFRAMES, type AnalysisSettings, type Candle, type CandleSeriesRequest, type ChartPlacement, type ConnectorMetadata, type DataCapability, type DataSelection, type Indicator, type ModuleMetadata, type Timeframe } from '../../contracts/index.ts'
import type { JsonObject } from '../../workspace/core/model.ts'
import { chartMenuAvailability, indicatorDefaultSettings, type ChartLayerModule, type ChartLayerSeries } from '../chart/chartHost.ts'
export const CANDLESTICK_CHART_ID = 'candlestick-chart'
export const CHART_LABEL_OPACITY = 0.5
export const CANDLESTICK_CHART_SUPPORTED_DATA: readonly DataCapability[] = [{ dataType: 'candles', instruments: ['BTCUSDT'] }]
export const INSTRUMENT_LABELS: Readonly<Record<string, string>> = { BTCUSDT: 'BTCUSDT USD-M perpetual' }
export const CONNECTOR_INSTRUMENT_LABELS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'binance-usdm': { BTCUSDT: 'BTCUSDT USD-M perpetual' },
  hyperliquid: { BTCUSDT: 'BTCUSDT USDC perpetual' },
  lighter: { BTCUSDT: 'BTCUSDT USDC perpetual' },
}
export interface ChartSelection { connectorId: string; instrument: string; timeframe: Timeframe | '' }
export const EMPTY_SELECTION: ChartSelection = Object.freeze({ connectorId: '', instrument: '', timeframe: '' })
/** 0xDeck BTC Perp defaults: Binance USD-M, BTCUSDT, 1m; validated against registry metadata at runtime. */
export const DEFAULT_CHART_SELECTION: ChartSelection = Object.freeze({ connectorId: 'binance-usdm', instrument: 'BTCUSDT', timeframe: '1m' })
export type SelectionField = 'connectorId' | 'instrument' | 'timeframe'
export interface MetadataRegistry { list(type?: 'connector'): readonly ModuleMetadata[]; checkCompatibility(toolId: string, connectorId: string): { compatible: boolean; reason?: string } }

export function applySelection(current: ChartSelection, field: SelectionField, value: string): ChartSelection {
  if (field === 'connectorId') return { connectorId: value, instrument: '', timeframe: '' }
  if (field === 'instrument') return { ...current, instrument: value, timeframe: '' }
  return { ...current, timeframe: value as Timeframe | '' }
}
/** Plan §7.2.1 order: Exchange → Symbol → Timeframe enables Indicators/Tools when data selection completes. */
export function menuAvailability(selection: ChartSelection) {
  return chartMenuAvailability({ connector: selection.connectorId !== '', instrument: selection.instrument !== '', timeframe: selection.timeframe !== '' })
}
const connectorRecords = (registry: MetadataRegistry): ConnectorMetadata[] =>
  registry.list('connector').filter((record): record is ConnectorMetadata => record.type === 'connector')
const connectorRecord = (registry: MetadataRegistry, connectorId: string): ConnectorMetadata | undefined =>
  connectorRecords(registry).find((record) => record.id === connectorId)
/** Connector options read from registry metadata only, filtered by compatibility. */
export const compatibleConnectors = (registry: MetadataRegistry): ConnectorMetadata[] =>
  connectorRecords(registry).filter((record) => registry.checkCompatibility(CANDLESTICK_CHART_ID, record.id).compatible)
export const instrumentsFor = (connector: ConnectorMetadata | undefined): readonly string[] =>
  connector?.capabilities.find((capability) => capability.dataType === 'candles')?.instruments ?? []
export const instrumentLabel = (instrument: string, connectorId?: string): string =>
  connectorId === undefined ? (INSTRUMENT_LABELS[instrument] ?? instrument) : (CONNECTOR_INSTRUMENT_LABELS[connectorId]?.[instrument] ?? instrument)
export interface ChartOption { readonly value: string; readonly label: string; readonly disabled: boolean; readonly reason?: string }
/** Metadata-derived Connector options; incompatible Connectors stay visible, disabled with the registry reason. */
export function chartConnectorOptions(registry: MetadataRegistry): ChartOption[] {
  return connectorRecords(registry).map((record) => {
    const compatibility = registry.checkCompatibility(CANDLESTICK_CHART_ID, record.id)
    return { value: record.id, label: record.displayName, disabled: !compatibility.compatible, reason: compatibility.compatible ? undefined : compatibility.reason }
  })
}
/** Metadata-derived Symbol options; unsupported instruments or missing Candles capability stay disabled with a reason. */
export function chartInstrumentOptions(registry: MetadataRegistry, connectorId: string): ChartOption[] {
  const connector = connectorRecord(registry, connectorId)
  if (!connector) return []
  const instruments: string[] = []
  for (const capability of connector.capabilities) for (const instrument of capability.instruments) if (!instruments.includes(instrument)) instruments.push(instrument)
  return instruments.map((instrument) => {
    const label = instrumentLabel(instrument, connector.id)
    const toolSupported = CANDLESTICK_CHART_SUPPORTED_DATA.some((capability) => capability.dataType === 'candles' && capability.instruments.includes(instrument))
    if (!toolSupported) return { value: instrument, label, disabled: true, reason: `Candlestick Chart does not support ${label}.` }
    const supplied = connector.capabilities.some((capability) => capability.dataType === 'candles' && capability.instruments.includes(instrument))
    return supplied ? { value: instrument, label, disabled: false } : { value: instrument, label, disabled: true, reason: `Connector "${connector.displayName}" does not supply Candles for ${instrument}.` }
  })
}
/** Builds one indicator layer with parameter defaults, a unique id and the next pane order. */
export function createIndicatorLayer(layers: readonly ChartLayerSeries[], indicator: Indicator): ChartLayerSeries {
  const moduleId = indicator.identity.id, paneOrder = layers.reduce((max, layer) => layer.attachment.placement === 'pane' ? Math.max(max, layer.attachment.paneOrder ?? 0) : max, 0) + 1
  let index = layers.filter((layer) => layer.attachment.moduleId === moduleId).length + 1
  while (layers.some((layer) => layer.attachment.id === `${moduleId}-${index}`)) index += 1
  return {
    attachment: { id: `${moduleId}-${index}`, moduleId, placement: indicator.placement, settings: indicatorDefaultSettings(indicator), visible: true, ...(indicator.placement === 'pane' ? { paneOrder } : {}) },
    descriptors: indicator.outputs, series: [],
  }
}
/** Complete candle-series request, or undefined until all three menu choices are made. */
export function selectionRequest(selection: ChartSelection): CandleSeriesRequest | undefined {
  if (!selection.connectorId || !selection.instrument || !selection.timeframe) return undefined
  return { connectorId: selection.connectorId, dataType: 'candles', instrument: selection.instrument, timeframe: selection.timeframe }
}
export interface ChartWidgetConfig { readonly containerId?: string; readonly toolId?: string; readonly dataType?: string; readonly connectorId?: string; readonly instrument?: string; readonly settings?: JsonObject }
export interface ChartSelectionPatch { readonly connectorId?: string; readonly dataType: 'candles'; readonly instrument?: string; readonly settings: JsonObject }
export interface ChartConfigSelection { readonly connectorId: string; readonly instrument: string; readonly timeframe: string }
function chartConfigSelection(widget: ChartWidgetConfig | undefined): ChartConfigSelection {
  const timeframe = widget?.settings?.timeframe
  return { connectorId: typeof widget?.connectorId === 'string' ? widget.connectorId : '', instrument: typeof widget?.instrument === 'string' ? widget.instrument : '', timeframe: typeof timeframe === 'string' ? timeframe : '' }
}
/** Stable signature of the chart-relevant WidgetConfig fields; drives same-ID config reconciliation. */
export function chartWidgetSignature(widget: ChartWidgetConfig | undefined): string {
  const selection = chartConfigSelection(widget), layersKey = JSON.stringify(widget?.settings?.layers ?? null)
  return JSON.stringify([widget?.containerId ?? '', widget?.toolId ?? '', widget?.dataType ?? '', selection.connectorId, selection.instrument, selection.timeframe, layersKey])
}
function isValidSelection(selection: ChartSelection, registry: MetadataRegistry): selection is ChartSelection & { timeframe: Timeframe } {
  const connector = connectorRecord(registry, selection.connectorId)
  if (!connector || !registry.checkCompatibility(CANDLESTICK_CHART_ID, connector.id).compatible) return false
  const supplied = connector.capabilities.some((capability) => capability.dataType === 'candles' && capability.instruments.includes(selection.instrument))
  const supported = CANDLESTICK_CHART_SUPPORTED_DATA.some((capability) => capability.dataType === 'candles' && capability.instruments.includes(selection.instrument))
  return supplied && supported && (TIMEFRAMES as readonly string[]).includes(selection.timeframe)
}
/** Registry-validated default selection, falling back to EMPTY_SELECTION when the default is unavailable. */
export function defaultChartSelection(registry: MetadataRegistry): ChartSelection {
  return isValidSelection(DEFAULT_CHART_SELECTION, registry) ? DEFAULT_CHART_SELECTION : EMPTY_SELECTION
}
/** Restores a complete persisted selection when valid and compatible; otherwise falls back to the BTC Perp default. */
export function chartSelectionFromConfig(config: ChartWidgetConfig | undefined, registry: MetadataRegistry): ChartSelection {
  const raw = chartConfigSelection(config)
  const candidate: ChartSelection = { connectorId: raw.connectorId, instrument: raw.instrument, timeframe: raw.timeframe as Timeframe | '' }
  return isValidSelection(candidate, registry) ? candidate : defaultChartSelection(registry)
}
/** WidgetConfig patch for a selection change; empty fields are omitted so storage stays parseable. */
export function chartSelectionPatch(selection: ChartSelection): ChartSelectionPatch {
  return {
    ...(selection.connectorId ? { connectorId: selection.connectorId } : {}),
    dataType: 'candles',
    ...(selection.instrument ? { instrument: selection.instrument } : {}),
    settings: { timeframe: selection.timeframe },
  }
}
/** Persists only complete selections so mid-selection Exchange/Symbol/Timeframe states stay in memory instead of writing an inconsistent WidgetConfig. */
export const persistableSelectionPatch = (selection: ChartSelection): ChartSelectionPatch | undefined =>
  selectionRequest(selection) === undefined ? undefined : chartSelectionPatch(selection)
export interface ChartLayerSourceConfig { readonly connectorId: string; readonly dataType: string; readonly instrument: string }
export interface ChartLayerSpec {
  readonly id?: string; readonly moduleId: string; readonly placement: ChartPlacement; readonly settings: AnalysisSettings
  readonly visible: boolean; readonly paneOrder?: number; readonly source?: ChartLayerSourceConfig
}
export interface ChartLayerRestoreOptions {
  readonly registry: MetadataRegistry; readonly indicators: readonly Indicator[]; readonly layerModules: readonly ChartLayerModule[]
  readonly createLayerAttachment: (layers: readonly ChartLayerSeries[], moduleId: string) => ChartLayerSeries | undefined
}
const isPlainRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isPrimitiveSetting = (value: unknown): value is string | number | boolean => typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))
function indicatorLayerSettings(indicator: Indicator, raw: unknown): AnalysisSettings {
  const defaults = indicatorDefaultSettings(indicator), source = isPlainRecord(raw) ? raw : {}, settings: Record<string, string | number | boolean> = { ...defaults }
  for (const parameter of indicator.parameters) {
    const value = source[parameter.key]
    if (parameter.type === 'number' && typeof value === 'number' && Number.isFinite(value) && (parameter.min === undefined || value >= parameter.min) && (parameter.max === undefined || value <= parameter.max)) settings[parameter.key] = value
    else if (parameter.type === 'boolean' && typeof value === 'boolean') settings[parameter.key] = value
    else if (parameter.type === 'select' && typeof value === 'string' && parameter.options.includes(value)) settings[parameter.key] = value
  }
  try { indicator.createCalculation(settings) } catch { return { ...defaults } }
  return settings
}
function genericLayerSettings(raw: unknown): AnalysisSettings {
  if (!isPlainRecord(raw)) return {}
  const settings: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(raw)) if (isPrimitiveSetting(value)) settings[key] = value
  return settings
}
const LAYER_SOURCE_DATA_TYPES: readonly string[] = ['liquidations', 'priceLevels', 'accountFills']
/** Layer metadata capabilities name the data family each layer module consumes; sources must match it. */
const layerSourceDataType = (registry: MetadataRegistry, moduleId: string): string | undefined => {
  const metadata = registry.list().find((record) => record.id === moduleId && record.type === 'layer')
  return metadata?.type === 'layer' ? metadata.capabilities.find((capability) => LAYER_SOURCE_DATA_TYPES.includes(capability)) : undefined
}
function layerSource(raw: unknown, registry: MetadataRegistry, moduleId: string): ChartLayerSourceConfig | undefined {
  if (!isPlainRecord(raw)) return undefined
  const { connectorId, dataType, instrument } = raw
  if (typeof connectorId !== 'string' || typeof dataType !== 'string' || typeof instrument !== 'string' || !connectorId.trim() || !dataType.trim() || !instrument.trim()) return undefined
  if (dataType !== layerSourceDataType(registry, moduleId)) return undefined
  const connector = connectorRecord(registry, connectorId)
  if (!connector) return undefined
  const supplied = connector.capabilities.some((capability) => capability.dataType === dataType && capability.instruments.includes(instrument))
    || (connector.extendedCapabilities ?? []).some((capability) => capability.dataType === dataType && capability.instruments.includes(instrument))
  return supplied ? { connectorId, dataType, instrument } : undefined
}
/** Sanitizes persisted preset layers into validated specs; unknown modules, bad placements and malformed entries are dropped. */
export function parseChartLayerConfigs(raw: unknown, options: Pick<ChartLayerRestoreOptions, 'registry' | 'indicators' | 'layerModules'>): ChartLayerSpec[] {
  if (!Array.isArray(raw)) return []
  const specs: ChartLayerSpec[] = []
  for (const item of raw) {
    if (!isPlainRecord(item) || typeof item.moduleId !== 'string') continue
    const moduleId = item.moduleId, indicator = options.indicators.find((candidate) => candidate.identity.id === moduleId)
    const layerModule = indicator ? undefined : options.layerModules.find((candidate) => candidate.identity.id === moduleId)
    if (!indicator && !layerModule) continue
    const placement = indicator ? indicator.placement : layerModule!.placement
    if (item.placement !== undefined && item.placement !== placement) continue
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : undefined
    const visible = typeof item.visible === 'boolean' ? item.visible : true
    const paneOrder = typeof item.paneOrder === 'number' && Number.isFinite(item.paneOrder) ? item.paneOrder : undefined
    const settings = indicator ? indicatorLayerSettings(indicator, item.settings) : genericLayerSettings(item.settings)
    const source = layerSource(item.source, options.registry, moduleId)
    specs.push({ ...(id === undefined ? {} : { id }), moduleId, placement, settings, visible, ...(placement === 'pane' && paneOrder !== undefined ? { paneOrder } : {}), ...(source === undefined ? {} : { source }) })
  }
  return specs
}
/** Builds runtime layers from sanitized configs through existing indicator/chart-layer attachment defaults without duplicate IDs. */
export function restoreChartLayers(raw: unknown, options: ChartLayerRestoreOptions): ChartLayerSeries[] {
  const layers: ChartLayerSeries[] = []
  for (const spec of parseChartLayerConfigs(raw, options)) {
    const indicator = options.indicators.find((candidate) => candidate.identity.id === spec.moduleId)
    if (indicator) {
      const created = createIndicatorLayer(layers, indicator)
      const id = spec.id && !layers.some((layer) => layer.attachment.id === spec.id) ? spec.id : created.attachment.id
      layers.push({
        ...created,
        attachment: {
          ...created.attachment, id, settings: spec.settings, visible: spec.visible,
          ...(indicator.placement === 'pane' && spec.paneOrder !== undefined ? { paneOrder: spec.paneOrder } : {}),
          ...(spec.source === undefined ? {} : { source: spec.source as unknown as DataSelection }),
        },
      })
    } else {
      const created = options.createLayerAttachment(layers, spec.moduleId)
      if (!created) continue
      layers.push({
        ...created,
        attachment: {
          ...created.attachment, settings: spec.settings, visible: spec.visible,
          ...(created.attachment.placement === 'pane' && spec.paneOrder !== undefined ? { paneOrder: spec.paneOrder } : {}),
          ...(spec.source === undefined ? {} : { source: spec.source as unknown as DataSelection }),
        },
      })
    }
  }
  return layers
}
/** Serializes runtime layer attachments for WidgetConfig.settings.layers persistence. */
export function serializeChartLayers(layers: readonly ChartLayerSeries[]): JsonObject[] {
  return layers.map(({ attachment }) => ({
    id: attachment.id, moduleId: attachment.moduleId, placement: attachment.placement, settings: { ...attachment.settings }, visible: attachment.visible,
    ...(attachment.paneOrder === undefined ? {} : { paneOrder: attachment.paneOrder }),
    ...(attachment.source === undefined ? {} : { source: { connectorId: attachment.source.connectorId, dataType: attachment.source.dataType, instrument: attachment.source.instrument } }),
  }))
}
export interface ChartLayerSourceSet { readonly liquidations?: ChartLayerSourceConfig; readonly priceLevels?: ChartLayerSourceConfig }
/** First validated per-family source from hydrated layers, used to restore layer sessions on mount and StrictMode replay. */
export function chartLayerSources(layers: readonly ChartLayerSeries[]): ChartLayerSourceSet {
  const sources: { liquidations?: ChartLayerSourceConfig; priceLevels?: ChartLayerSourceConfig } = {}
  for (const layer of layers) {
    const source = layer.attachment.source as unknown as ChartLayerSourceConfig | undefined
    if (source?.dataType === 'liquidations' && sources.liquidations === undefined) sources.liquidations = source
    else if (source?.dataType === 'priceLevels' && sources.priceLevels === undefined) sources.priceLevels = source
  }
  return sources
}
export const restorableChartLayerSources = (raw: unknown, options: ChartLayerRestoreOptions): ChartLayerSourceSet => chartLayerSources(restoreChartLayers(raw, options))
export interface ChartInstanceState { selection: ChartSelection; configSelection: ChartConfigSelection; configLayersKey: string; configSignature: string; hydrated: boolean; refs: number }
export interface ChartInstanceChange { readonly selectionChanged: boolean; readonly rehydrateLayers: boolean }
export interface ChartInstanceStore {
  get(instanceId: string): ChartInstanceState | undefined; ensure(instanceId: string, widget?: ChartWidgetConfig): ChartInstanceState
  acquire(instanceId: string, widget?: ChartWidgetConfig): ChartInstanceState; release(instanceId: string, state: ChartInstanceState): void
  reconcile(instanceId: string, widget: ChartWidgetConfig | undefined, currentLayers: readonly JsonObject[]): ChartInstanceChange
}
const sameConfigSelection = (left: ChartConfigSelection, right: ChartConfigSelection): boolean => left.connectorId === right.connectorId && left.instrument === right.instrument && left.timeframe === right.timeframe
const selectionConfig = (selection: ChartSelection): ChartConfigSelection => ({ connectorId: selection.connectorId, instrument: selection.instrument, timeframe: selection.timeframe })
/** Logical-mount-scoped chart cache: Header and Body share one entry, released on last unmount, reconciled against WidgetConfig changes. */
export function createChartInstanceStore(registry: MetadataRegistry): ChartInstanceStore {
  const states = new Map<string, ChartInstanceState>()
  const create = (widget: ChartWidgetConfig | undefined): ChartInstanceState => ({
    selection: chartSelectionFromConfig(widget, registry), configSelection: chartConfigSelection(widget), configLayersKey: JSON.stringify(widget?.settings?.layers ?? null),
    configSignature: chartWidgetSignature(widget), hydrated: false, refs: 0,
  })
  return {
    get: (instanceId) => states.get(instanceId),
    ensure(instanceId, widget) {
      const state = states.get(instanceId) ?? create(widget)
      states.set(instanceId, state)
      return state
    },
    acquire(instanceId, widget) {
      const current = states.get(instanceId), state = current && (current.refs > 0 || current.configSignature === chartWidgetSignature(widget)) ? current : create(widget)
      states.set(instanceId, state); state.refs += 1
      return state
    },
    release(instanceId, state) {
      if (state.refs > 0) state.refs -= 1
      if (state.refs === 0 && states.get(instanceId) === state) states.delete(instanceId)
    },
    reconcile(instanceId, widget, currentLayers) {
      const state = states.get(instanceId)
      if (!state) return { selectionChanged: false, rehydrateLayers: false }
      const selection = chartConfigSelection(widget), layersKey = JSON.stringify(widget?.settings?.layers ?? null)
      const selectionUnchanged = sameConfigSelection(selection, state.configSelection), layersUnchanged = layersKey === state.configLayersKey
      let selectionChanged = false
      if (!selectionUnchanged && !sameConfigSelection(selection, selectionConfig(state.selection))) {
        const next = chartSelectionFromConfig(widget, registry)
        selectionChanged = !sameConfigSelection(selectionConfig(next), selectionConfig(state.selection))
        state.selection = next
      }
      const rehydrateLayers = !layersUnchanged && layersKey !== JSON.stringify(currentLayers)
      state.configSelection = selection; state.configLayersKey = layersKey; state.configSignature = chartWidgetSignature(widget)
      return { selectionChanged, rehydrateLayers }
    },
  }
}

function oklchToRgb(lightness: number, chroma: number, hue: number): string {
  const rad = (hue * Math.PI) / 180, a = chroma * Math.cos(rad), b = chroma * Math.sin(rad)
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  const linear = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  const bytes = linear.map((value) => {
    const abs = Math.abs(value)
    const srgb = abs > 0.0031308 ? Math.sign(value) * (1.055 * abs ** (1 / 2.4) - 0.055) : 12.92 * value
    return Math.round(Math.min(1, Math.max(0, srgb)) * 255)
  })
  return `rgb(${bytes.join(', ')})`
}
/** Resolves the CSS colour forms used by the seven theme token blocks (oklch, hex, transparent). */
export function cssColorToRgb(raw: string): string | null {
  const value = raw.trim()
  if (!value) return null
  if (/^transparent$/i.test(value)) return 'transparent'
  const hex = /^#([0-9a-f]{6})$/i.exec(value)
  if (hex) {
    const n = Number.parseInt(hex[1], 16)
    return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
  }
  const oklch = /^oklch\(\s*([0-9.]+)(%?)\s+([0-9.]+)(%?)\s+([0-9.]+)(?:deg)?\s*\)$/i.exec(value)
  return oklch ? oklchToRgb(Number(oklch[1]) / (oklch[2] ? 100 : 1), Number(oklch[3]) / (oklch[4] ? 100 : 1), Number(oklch[5])) : /^rgba?\(/i.test(value) ? value : null
}
export function alphaColor(color: string, opacity: number): string {
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(color.trim())
  return rgb ? `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${opacity})` : color
}
export interface ChartColorInput { background: string; foreground: string; mutedForeground: string; up: string; down: string; long?: string; short?: string; series?: readonly string[]; overrides?: ChartAppearanceOverrides }
export type ChartLineWidth = 1 | 2 | 3 | 4
/** Explicit appearance overrides resolved by Global → Tool → Widget; absent fields use theme tokens. */
export interface ChartAppearanceOverrides { readonly candleUpColor?: string; readonly candleDownColor?: string; readonly indicatorColor?: string; readonly indicatorLineWidth?: number }
export interface ChartColors { background: string; text: string; labelText: string; crosshair: string; up: string; down: string; long: string; short: string; series: readonly string[]; paneSeparator: string; paneSeparatorHover: string; lineWidth: ChartLineWidth }
export interface ChartPaneChrome { readonly separatorColor: string; readonly separatorHoverColor: string }
export const CHART_PANE_SEPARATOR_HOVER_OPACITY = 0.24
/** 0xDeck chartPaneChrome: native pane separators rest on the chart background and brighten to 24 % ink on hover. */
export function chartPaneChrome(colors: Pick<ChartColors, 'background' | 'text'>): ChartPaneChrome {
  return { separatorColor: colors.background, separatorHoverColor: alphaColor(colors.text, CHART_PANE_SEPARATOR_HOVER_OPACITY) }
}
/** 0xDeck chart chrome: --chart-background, muted axes at 50 %, foreground crosshair at 50 %, --up/--down candles. */
export function chartColors(input: ChartColorInput): ChartColors {
  const overrides = input.overrides ?? {}
  const background = cssColorToRgb(input.background) ?? 'transparent'
  const text = cssColorToRgb(input.foreground) ?? '#d4d4d8'
  const label = cssColorToRgb(input.mutedForeground) ?? '#a1a1aa'
  const up = cssColorToRgb(overrides.candleUpColor ?? '') ?? cssColorToRgb(input.up) ?? '#dbdbdb'
  const down = cssColorToRgb(overrides.candleDownColor ?? '') ?? cssColorToRgb(input.down) ?? '#808080'
  const long = cssColorToRgb(input.long ?? '') ?? up
  const short = cssColorToRgb(input.short ?? '') ?? down
  const indicator = cssColorToRgb(overrides.indicatorColor ?? '')
  const fallbackSeries = [label, text, up, down, label]
  const series = Array.from({ length: 5 }, (_, index) =>
    indicator ?? cssColorToRgb(input.series?.[index] ?? '') ?? fallbackSeries[index % fallbackSeries.length])
  const requestedWidth = Math.round(overrides.indicatorLineWidth ?? 2)
  const lineWidth = (requestedWidth >= 1 && requestedWidth <= 4 ? requestedWidth : 2) as ChartLineWidth
  return {
    background, text, labelText: alphaColor(label, CHART_LABEL_OPACITY), crosshair: alphaColor(text, CHART_LABEL_OPACITY),
    up, down, long, short, series, paneSeparator: alphaColor(label, 0.35), paneSeparatorHover: alphaColor(text, 0.2), lineWidth,
  }
}
export interface ChartCandlePoint { time: number; open: number; high: number; low: number; close: number }
/** Maps Candle open times from UTC milliseconds to Lightweight Charts UTC seconds. */
export function toChartCandles(candles: readonly Candle[]): ChartCandlePoint[] {
  return candles.map(({ openTime, open, high, low, close }) => ({ time: Math.floor(openTime / 1000), open, high, low, close }))
}
