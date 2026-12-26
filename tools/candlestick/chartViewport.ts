/**
 * Pure chart viewport schema and WidgetConfig helpers for the Candlestick Chart.
 * Versioned, selection-scoped and storage-free: chart capture/application lives in IH-2B;
 * this module only validates, sanitizes, key-scopes and serializes viewport settings.
 */
import type { JsonObject } from '../../workspace/core/model.ts'

export const CHART_VIEWPORT_VERSION = 1
/** `WidgetConfig.settings` key holding the selection-keyed viewport map. */
export const CHART_VIEWPORT_SETTINGS_KEY = 'chartViewport'
export const CHART_VIEWPORT_DEFAULT_SCALE_MARGINS = { top: 0.1, bottom: 0.1 } as const
export const CHART_VIEWPORT_DEFAULT_RIGHT_OFFSET = 8

export type ChartViewportRange = { readonly from: number; readonly to: number }
export type ChartScaleMargins = { readonly top: number; readonly bottom: number }
export type ChartViewportSelection = { readonly connectorId: string; readonly instrument: string; readonly timeframe: string }
export interface ChartViewportPresentation {
  readonly autoScale: boolean
  readonly scaleMargins: ChartScaleMargins
  readonly rightOffset: number
}
/** Fallback presentation IH-2B applies when no valid saved viewport exists for the selection. */
export const CHART_VIEWPORT_DEFAULT_PRESENTATION: ChartViewportPresentation = Object.freeze({
  autoScale: true,
  scaleMargins: CHART_VIEWPORT_DEFAULT_SCALE_MARGINS,
  rightOffset: CHART_VIEWPORT_DEFAULT_RIGHT_OFFSET,
})

export type ChartViewport = {
  readonly version: typeof CHART_VIEWPORT_VERSION
  readonly visibleLogicalRange: ChartViewportRange
  /** Chart time coordinates are UTC seconds; values are truncated to whole seconds. */
  readonly visibleTimeRange: ChartViewportRange
  /** Logical `from` minus the candle index at `visibleTimeRange.from` at capture time. */
  readonly logicalFromOffsetFromTimeAnchor?: number
  readonly autoScale: boolean
  readonly priceRange: ChartViewportRange | null
  readonly scaleMargins: ChartScaleMargins
  readonly rightOffset: number
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isValidChartTimeSeconds = (value: number): boolean => Number.isInteger(value) && value > 0

export function sanitizeChartLogicalRange(value: unknown): ChartViewportRange | null {
  if (!isRecord(value)) return null
  const { from, to } = value
  if (!isFiniteNumber(from) || !isFiniteNumber(to) || from >= to) return null
  return { from, to }
}

export function sanitizeChartTimeRange(value: unknown): ChartViewportRange | null {
  if (!isRecord(value)) return null
  const { from, to } = value
  if (!isFiniteNumber(from) || !isFiniteNumber(to)) return null
  const truncatedFrom = Math.trunc(from), truncatedTo = Math.trunc(to)
  if (!isValidChartTimeSeconds(truncatedFrom) || !isValidChartTimeSeconds(truncatedTo)) return null
  if (truncatedFrom >= truncatedTo) return null
  return { from: truncatedFrom, to: truncatedTo }
}

export function sanitizeChartPriceRange(value: unknown): ChartViewportRange | null {
  if (!isRecord(value)) return null
  const { from, to } = value
  if (!isFiniteNumber(from) || !isFiniteNumber(to) || from >= to) return null
  return { from, to }
}

export function sanitizeChartScaleMargins(value: unknown): ChartScaleMargins | null {
  if (!isRecord(value)) return null
  const { top, bottom } = value
  if (!isFiniteNumber(top) || !isFiniteNumber(bottom)) return null
  if (top < 0 || bottom < 0 || top >= 1 || bottom >= 1 || top + bottom >= 1) return null
  return { top, bottom }
}

export function sanitizeChartAutoScale(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

export function sanitizeChartRightOffset(value: unknown): number | null {
  return isFiniteNumber(value) ? value : null
}

/** Parses one viewport; malformed, non-finite, wrong-version or inconsistent payloads return null. */
export function parseChartViewport(value: unknown): ChartViewport | null {
  if (!isRecord(value) || value.version !== CHART_VIEWPORT_VERSION) return null
  const visibleLogicalRange = sanitizeChartLogicalRange(value.visibleLogicalRange)
  if (!visibleLogicalRange) return null
  const visibleTimeRange = sanitizeChartTimeRange(value.visibleTimeRange)
  if (!visibleTimeRange) return null
  const autoScale = sanitizeChartAutoScale(value.autoScale)
  if (autoScale === null) return null
  let priceRange: ChartViewportRange | null = null
  if (value.priceRange !== null && value.priceRange !== undefined) {
    priceRange = sanitizeChartPriceRange(value.priceRange)
    if (!priceRange) return null
  }
  const scaleMargins = sanitizeChartScaleMargins(value.scaleMargins)
  if (!scaleMargins) return null
  const rightOffset = sanitizeChartRightOffset(value.rightOffset)
  if (rightOffset === null) return null
  if (!autoScale && priceRange === null) return null
  const anchor = value.logicalFromOffsetFromTimeAnchor
  if (anchor !== undefined && !isFiniteNumber(anchor)) return null
  return {
    version: CHART_VIEWPORT_VERSION,
    visibleLogicalRange,
    visibleTimeRange,
    ...(anchor !== undefined ? { logicalFromOffsetFromTimeAnchor: anchor } : {}),
    autoScale,
    priceRange,
    scaleMargins,
    rightOffset,
  }
}

/** Stable selection key scoping one viewport to exchange/connector, instrument and timeframe. */
export function chartViewportSelectionKey(selection: ChartViewportSelection): string | null {
  const parts = [selection.connectorId, selection.instrument, selection.timeframe]
  if (!parts.every((part) => typeof part === 'string' && part.trim() !== '')) return null
  return JSON.stringify(parts)
}

const isChartViewportSelectionKey = (key: string): boolean => {
  try {
    const parts: unknown = JSON.parse(key)
    return Array.isArray(parts) && parts.length === 3 && parts.every((part) => typeof part === 'string' && part.trim() !== '')
  } catch {
    return false
  }
}

/** Sanitizes the selection-keyed viewport map, dropping malformed entries and unrelated keys. */
export function parseChartViewportSettings(value: unknown): Readonly<Record<string, ChartViewport>> {
  if (!isRecord(value)) return {}
  const entries: [string, ChartViewport][] = []
  for (const [key, raw] of Object.entries(value)) {
    if (!isChartViewportSelectionKey(key)) continue
    const viewport = parseChartViewport(raw)
    if (viewport) entries.push([key, viewport])
  }
  return Object.fromEntries(entries)
}

/** Restores the saved viewport for the current selection, or null so IH-2B uses the default presentation. */
export function chartViewportFromSettings(settings: JsonObject | undefined, selection: ChartViewportSelection): ChartViewport | null {
  const key = chartViewportSelectionKey(selection)
  if (key === null) return null
  return parseChartViewportSettings(settings?.[CHART_VIEWPORT_SETTINGS_KEY])[key] ?? null
}

function chartViewportToJson(viewport: ChartViewport): JsonObject {
  return {
    version: viewport.version,
    visibleLogicalRange: { from: viewport.visibleLogicalRange.from, to: viewport.visibleLogicalRange.to },
    visibleTimeRange: { from: viewport.visibleTimeRange.from, to: viewport.visibleTimeRange.to },
    ...(viewport.logicalFromOffsetFromTimeAnchor !== undefined ? { logicalFromOffsetFromTimeAnchor: viewport.logicalFromOffsetFromTimeAnchor } : {}),
    autoScale: viewport.autoScale,
    priceRange: viewport.priceRange ? { from: viewport.priceRange.from, to: viewport.priceRange.to } : null,
    scaleMargins: { top: viewport.scaleMargins.top, bottom: viewport.scaleMargins.bottom },
    rightOffset: viewport.rightOffset,
  }
}

/** Serializable `WidgetConfig.settings` patch for one selection; other selections stay intact. */
export function chartViewportSettingsPatch(
  settings: JsonObject | undefined,
  selection: ChartViewportSelection,
  viewport: ChartViewport,
): JsonObject | null {
  const key = chartViewportSelectionKey(selection)
  if (key === null) return null
  const parsed = parseChartViewport(viewport)
  if (!parsed) return null
  const entries: Record<string, JsonObject> = {}
  for (const [existingKey, existing] of Object.entries(parseChartViewportSettings(settings?.[CHART_VIEWPORT_SETTINGS_KEY]))) {
    entries[existingKey] = chartViewportToJson(existing)
  }
  entries[key] = chartViewportToJson(parsed)
  return { [CHART_VIEWPORT_SETTINGS_KEY]: entries }
}
