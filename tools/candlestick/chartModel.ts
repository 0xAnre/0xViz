import type { Candle, CandleSeriesRequest, ConnectorMetadata, DataCapability, Indicator, ModuleMetadata, Timeframe } from '../../contracts/index.ts'
import { chartMenuAvailability, indicatorDefaultSettings, type ChartLayerSeries } from '../chart/chartHost.ts'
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
