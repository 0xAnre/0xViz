/** Widget Library preset model: official Predefined Widgets and the five-chart BTC VWAP Workspace preset with ownership/credit metadata, non-executable settings, required module IDs/versions, deterministic builders and #76 wrappers. */
import { moduleRegistry } from '../../app/modules.ts'
import { createWorkspace, type JsonObject, type JsonValue, type WidgetConfig, type Workspace } from '../core/model.ts'
import type { StoredContainer } from '../layoutStorage.ts'
import { validatePresetAgainstCatalog, validatePresetCompatibility, type CatalogModuleInput, type PresetCompatibilityReport, type PresetWidgetInput } from '../validation/preset.ts'
import type { CompatibilityOptions, MetadataLookup, ModuleRequirement as ValidatorRequirement } from '../validation/validator.ts'

export type PresetOwnershipKind = 'official' | 'personal'
export interface PresetOwnership { readonly kind: PresetOwnershipKind; readonly maintainer: string; readonly credit: string }
export const OFFICIAL_OWNERSHIP: PresetOwnership = Object.freeze({ kind: 'official', maintainer: '0xViz', credit: 'Created by 0xViz maintainers' })
export const PERSONAL_OWNERSHIP: PresetOwnership = Object.freeze({ kind: 'personal', maintainer: 'You', credit: 'Created by you' })
export interface WidgetPresetDefinition { readonly kind: 'widget'; readonly id: string; readonly name: string; readonly description: string; readonly ownership: PresetOwnership; readonly container: StoredContainer; readonly widget: WidgetConfig }
export interface WorkspacePresetDefinition { readonly kind: 'workspace'; readonly id: string; readonly name: string; readonly description: string; readonly ownership: PresetOwnership; readonly containers: readonly StoredContainer[]; readonly widgets: readonly WidgetConfig[] }
export type PresetDefinition = WidgetPresetDefinition | WorkspacePresetDefinition
/** Non-executable configuration handed to #78 when the user explicitly adds a preset. */
export type PresetAddition =
  | { readonly kind: 'widget'; readonly preset: WidgetPresetDefinition; readonly container: StoredContainer; readonly widget: WidgetConfig }
  | { readonly kind: 'workspace'; readonly preset: WorkspacePresetDefinition; readonly workspace: Workspace }
const MODULE_VERSION = '^0.1.0'
const presetContainer = (id: string, title: string, x: number, y: number, w: number, h: number): StoredContainer => ({ id, title, x, y, w, h })
const presetWidget = (containerId: string, toolId: string, connectorId: string, dataType: string, instrument: string, settings: JsonObject, modules: readonly string[]): WidgetConfig => ({ containerId, toolId, connectorId, dataType, instrument, settings, requiredModules: modules.map((id) => ({ id, version: MODULE_VERSION })) })
const LIQUIDATIONS_SOURCE = { connectorId: 'binance-usdm', dataType: 'liquidations', instrument: 'BTCUSDT' } as const
const layer = (id: string, moduleId: string, placement: 'overlay' | 'pane', settings: JsonObject, paneOrder?: number, source?: { readonly connectorId: string; readonly dataType: string; readonly instrument: string }): JsonObject => ({ id, moduleId, placement, settings, visible: true, ...(paneOrder === undefined ? {} : { paneOrder }), ...(source === undefined ? {} : { source: { ...source } }) })
export const BTC_PRICE_CARD_PRESET: WidgetPresetDefinition = { kind: 'widget', id: 'btc-price-card', name: 'BTC Price Card', description: 'BTCUSDT Last Price with a Line Sparkline from Binance USD-M Trades.', ownership: OFFICIAL_OWNERSHIP, container: presetContainer('preset-btc-price-card', 'BTC Price Card · KPI Card', 0, 0, 12, 10),
  widget: presetWidget('preset-btc-price-card', 'kpi-card', 'binance-usdm', 'trades', 'BTCUSDT', { value: 'last-price', sparklineVariant: 'line' }, ['kpi-card', 'binance-usdm']) }
export const BTC_LIQUIDATIONS_TABLE_PRESET: WidgetPresetDefinition = { kind: 'widget', id: 'btc-liquidations-table', name: 'BTC Liquidations Table', description: 'BTCUSDT Liquidations Table from Binance USD-M using the Liquidations Table Tool.', ownership: OFFICIAL_OWNERSHIP, container: presetContainer('preset-btc-liquidations-table', 'BTC Liquidations Table', 12, 0, 12, 18),
  widget: presetWidget('preset-btc-liquidations-table', 'liquidations-table', 'binance-usdm', 'liquidations', 'BTCUSDT', { value: 'latest-liquidations' }, ['liquidations-table', 'binance-usdm']) }
export const BTC_CANDLESTICK_CHART_PRESET: WidgetPresetDefinition = { kind: 'widget', id: 'btc-candlestick-chart', name: 'BTC Candlestick Chart', description: 'BTCUSDT 1h Candlestick Chart from Binance USD-M.', ownership: OFFICIAL_OWNERSHIP, container: presetContainer('preset-btc-candlestick-chart', 'BTC Candlestick Chart', 0, 0, 12, 18),
  widget: presetWidget('preset-btc-candlestick-chart', 'candlestick-chart', 'binance-usdm', 'candles', 'BTCUSDT', { timeframe: '1h' }, ['candlestick-chart', 'binance-usdm']) }
const chart = (n: number, title: string, x: number, y: number, timeframe: string, layers: JsonObject[], indicators: readonly string[]): readonly [StoredContainer, WidgetConfig] => {
  const id = `preset-btc-vwap-${n}`
  return [presetContainer(id, title, x, y, 12, 18), presetWidget(id, 'candlestick-chart', 'binance-usdm', 'candles', 'BTCUSDT', { timeframe, layers }, ['candlestick-chart', 'binance-usdm', ...indicators])]
}
const VWAP_CHARTS: readonly (readonly [StoredContainer, WidgetConfig])[] = [
  chart(1, 'BTC VWAP 15m · Candlestick Chart', 0, 0, '15m', [layer('time-based-vwap-1', 'time-based-vwap', 'overlay', { anchor: 'D', bandMultiplier: 1 }), layer('ema-1', 'ema', 'overlay', { period: 20 })], ['time-based-vwap', 'ema']),
  chart(2, 'BTC VWAP 1h · Candlestick Chart', 12, 0, '1h', [layer('time-based-vwap-2', 'time-based-vwap', 'overlay', { anchor: 'W', bandMultiplier: 1 }), layer('rolling-vwap-2', 'rolling-vwap', 'overlay', { period: 20 })], ['time-based-vwap', 'rolling-vwap']),
  chart(3, 'BTC VWAP 1h Panes · Candlestick Chart', 24, 0, '1h', [layer('rolling-vwap-3', 'rolling-vwap', 'overlay', { period: 50 }), layer('rolling-vwap-distance-3', 'rolling-vwap-distance', 'pane', {}, 1)], ['rolling-vwap', 'rolling-vwap-distance']),
  chart(4, 'BTC VWAP 4h · Candlestick Chart', 0, 18, '4h', [layer('time-based-vwap-4', 'time-based-vwap', 'overlay', { anchor: 'M', bandMultiplier: 2 }), layer('rsi-4', 'rsi', 'pane', { period: 14, upper: 70, lower: 30 }, 1)], ['time-based-vwap', 'rsi']),
  chart(5, 'BTC VWAP Daily · Candlestick Chart', 12, 18, '1d', [layer('rolling-vwap-5', 'rolling-vwap', 'overlay', { period: 100 }), layer('rolling-vwap-distance-5', 'rolling-vwap-distance', 'pane', {}, 1), layer('aggregated-liquidations-5', 'aggregated-liquidations', 'pane', { intervalMs: 86400000 }, 2, LIQUIDATIONS_SOURCE), layer('liquidation-event-marks-5', 'liquidation-event-marks', 'overlay', { intervalMs: 86400000 }, undefined, LIQUIDATIONS_SOURCE)], ['rolling-vwap', 'rolling-vwap-distance', 'aggregated-liquidations', 'liquidation-event-marks']),
]
export const BTC_VWAP_WORKSPACE_PRESET: WorkspacePresetDefinition = { kind: 'workspace', id: 'btc-vwap-workspace', name: 'BTC VWAP Workspace', description: 'Five BTCUSDT charts with Time-Based and Rolling VWAP overlays, distance panes and reference indicators.', ownership: OFFICIAL_OWNERSHIP, containers: VWAP_CHARTS.map(([container]) => container), widgets: VWAP_CHARTS.map(([, widget]) => widget) }
export const PREDEFINED_WIDGETS: readonly WidgetPresetDefinition[] = [BTC_PRICE_CARD_PRESET, BTC_LIQUIDATIONS_TABLE_PRESET, BTC_CANDLESTICK_CHART_PRESET]
export const PREDEFINED_WORKSPACES: readonly WorkspacePresetDefinition[] = [BTC_VWAP_WORKSPACE_PRESET]
export const listPredefinedWidgets = (): readonly WidgetPresetDefinition[] => PREDEFINED_WIDGETS
export const listPredefinedWorkspaces = (): readonly WorkspacePresetDefinition[] => PREDEFINED_WORKSPACES
export const listPresetDefinitions = (): readonly PresetDefinition[] => [...PREDEFINED_WIDGETS, ...PREDEFINED_WORKSPACES]
export const getPredefinedWidget = (id: string): WidgetPresetDefinition | undefined => PREDEFINED_WIDGETS.find((preset) => preset.id === id)
export const getPredefinedWorkspace = (id: string): WorkspacePresetDefinition | undefined => PREDEFINED_WORKSPACES.find((preset) => preset.id === id)
/** Builds a core Workspace/WidgetConfig-compatible addition for a Widget preset. */
export const widgetPresetAddition = (preset: WidgetPresetDefinition, containerId: string = preset.container.id): { readonly container: StoredContainer; readonly widget: WidgetConfig } => ({ container: { ...preset.container, id: containerId }, widget: { ...preset.widget, containerId } })
/** Builds a nine-Screen Workspace with the preset layout and Widgets on Screen 1. */
export function buildWorkspaceFromPreset(preset: WorkspacePresetDefinition, workspaceId: string = `workspace-${preset.id}`): Workspace {
  const base = createWorkspace(workspaceId, preset.name), first = base.screens[0]
  return { ...base, screens: [{ ...first, layout: { containers: preset.containers.map((container) => ({ ...container })), stackOrder: preset.containers.map((container) => container.id) }, widgets: preset.widgets.map((widget) => ({ ...widget })) }, ...base.screens.slice(1)] }
}
/** Returns the non-executable addition config emitted by the Add action. */
export const presetAddition = (preset: PresetDefinition): PresetAddition => preset.kind === 'widget' ? { kind: 'widget', preset, ...widgetPresetAddition(preset) } : { kind: 'workspace', preset, workspace: buildWorkspaceFromPreset(preset) }
const isRecord = (value: unknown): value is Record<string, JsonValue> => typeof value === 'object' && value !== null && !Array.isArray(value)
const layerSources = (widget: WidgetConfig): readonly (readonly [string, string])[] => (Array.isArray(widget.settings.layers) ? widget.settings.layers : []).flatMap((layer) => { const source = isRecord(layer) && isRecord(layer.source) ? layer.source : null; return source && typeof source.connectorId === 'string' && typeof source.dataType === 'string' ? [[source.connectorId, typeof source.instrument === 'string' && source.instrument ? `${source.dataType}:${source.instrument}` : source.dataType] as const] : [] })
/** Maps a WidgetConfig to #76 validator input, aggregating selection and layer-source capabilities into Tool/Connector requirements. */
export function validationWidget(widget: WidgetConfig): PresetWidgetInput {
  const keys = widget.dataType ? [widget.instrument ? `${widget.dataType}:${widget.instrument}` : widget.dataType] : [], modules: ValidatorRequirement[] = widget.requiredModules.map(({ id, version }) => ({ id, version }))
  const add = (id: string, capabilities: readonly string[]) => {
    const index = modules.findIndex((module) => module.id === id), merged = [...new Set([...(index < 0 ? [] : modules[index].capabilities ?? []), ...capabilities])]
    if (index < 0) modules.push(merged.length > 0 ? { id, capabilities: merged } : { id })
    else if (merged.length > 0) modules[index] = { ...modules[index], capabilities: merged }
  }
  for (const id of widget.connectorId ? [widget.toolId, widget.connectorId] : [widget.toolId]) add(id, keys)
  for (const [id, capability] of layerSources(widget)) add(id, [capability])
  return { containerId: widget.containerId, requiredModules: modules }
}
export const presetValidationWidgets = (preset: PresetDefinition): readonly PresetWidgetInput[] => (preset.kind === 'widget' ? [preset.widget] : preset.widgets).map(validationWidget)
/** Validates preset requirements via the canonical #76 validator; never executes module code. */
export const validatePreset = (preset: PresetDefinition, registry: MetadataLookup = moduleRegistry, options: CompatibilityOptions = {}): PresetCompatibilityReport<PresetWidgetInput> => validatePresetCompatibility(presetValidationWidgets(preset), registry, options)
export const validatePresetAgainstCatalogEntries = (preset: PresetDefinition, entries: readonly CatalogModuleInput[], options: CompatibilityOptions = {}): PresetCompatibilityReport<PresetWidgetInput> => validatePresetAgainstCatalog(presetValidationWidgets(preset), entries, options)
