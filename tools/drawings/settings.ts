import type { AnalysisSettings } from '../../contracts/index.ts'
import { DRAWING_LINE_STYLES, sanitizeDrawingLineStyle, type DrawingLineStyle } from './render.ts'

/** Theme token palette offered by generic drawing setting controls. */
export const DRAWING_COLOR_TOKENS = [
  'var(--chart-drawing)', 'var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)',
  'var(--chart-accent)', 'var(--up)', 'var(--down)', 'var(--foreground)', 'var(--muted-foreground)',
] as const

export type DrawingSettingValue = string | number | boolean
export interface DrawingSettingOption { readonly label: string; readonly value: DrawingSettingValue }
export interface DrawingSettingControl {
  readonly key: string
  readonly label: string
  readonly kind: 'color' | 'select' | 'number' | 'boolean'
  readonly value: DrawingSettingValue
  readonly options?: readonly DrawingSettingOption[]
  readonly min?: number
  readonly max?: number
  readonly step?: number
}

const TOOL_KEYS: Readonly<Record<string, readonly string[]>> = {
  line: ['color', 'width', 'lineStyle', 'opacity'],
  rectangle: ['color', 'opacity'],
  'anchored-vwap': ['color', 'width', 'opacity', 'bandColor', 'bandOpacity', 'bandMultiplier', 'showBands'],
  'fixed-range-volume-profile': ['color', 'valueAreaColor', 'pocColor', 'levelColor', 'width', 'opacity', 'buckets', 'valueAreaPercent'],
}
const LABELS: Readonly<Record<string, string>> = {
  color: 'Color', width: 'Width', lineStyle: 'Line style', opacity: 'Opacity', bandColor: 'Band color', bandOpacity: 'Band opacity', bandMultiplier: 'Band multiplier',
  showBands: 'Show bands', valueAreaColor: 'Value area color', pocColor: 'POC color', levelColor: 'Level color', buckets: 'Buckets', valueAreaPercent: 'Value area %',
}
const LINE_STYLE_LABELS: Readonly<Record<DrawingLineStyle, string>> = { solid: 'Solid', dotted: 'Dotted' }
const FINITE = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)
const tokenLabel = (token: string): string => token.replace(/^var\(/, '').replace(/\)$/, '').replace(/^--/, '')

function colorOptions(current: unknown): readonly DrawingSettingOption[] {
  const options = DRAWING_COLOR_TOKENS.map((token) => ({ label: tokenLabel(token), value: token }))
  const raw = typeof current === 'string' ? current.trim() : ''
  return raw && !DRAWING_COLOR_TOKENS.includes(raw as (typeof DRAWING_COLOR_TOKENS)[number]) ? [...options, { label: raw, value: raw }] : options
}
function widthValue(value: unknown): number {
  const width = Math.round(FINITE(value, 2))
  return width >= 1 && width <= 4 ? width : 2
}
function selectOptions(values: readonly number[], current: number): readonly DrawingSettingOption[] {
  const options = values.map((value) => ({ label: `${value} px`, value }))
  return values.includes(current) ? options : [...options, { label: `${current} px`, value: current }]
}

/** Builds generic UI controls for the supported drawing settings keys; unknown tools/keys are omitted. */
export function drawingSettingControls(toolId: string, settings: AnalysisSettings): readonly DrawingSettingControl[] {
  const keys = TOOL_KEYS[toolId] ?? Object.keys(settings)
  const controls: DrawingSettingControl[] = []
  for (const key of keys) {
    const label = LABELS[key]
    if (!label) continue
    const raw = settings[key]
    if (key === 'color' || key === 'bandColor' || key === 'valueAreaColor' || key === 'pocColor' || key === 'levelColor') {
      const current = typeof raw === 'string' && raw.trim() ? raw.trim() : DRAWING_COLOR_TOKENS[0]
      controls.push({ key, label, kind: 'color', value: current, options: colorOptions(current) })
    } else if (key === 'width') {
      const value = widthValue(raw)
      controls.push({ key, label, kind: 'select', value, options: selectOptions([1, 2, 3, 4], value) })
    } else if (key === 'lineStyle') {
      const value = sanitizeDrawingLineStyle(raw)
      controls.push({ key, label, kind: 'select', value, options: DRAWING_LINE_STYLES.map((style) => ({ label: LINE_STYLE_LABELS[style], value: style })) })
    } else if (key === 'opacity') {
      const value = FINITE(raw, 1)
      controls.push({ key, label, kind: 'number', value, min: 0, max: 1, step: 0.05 })
    } else if (key === 'bandOpacity') {
      const value = FINITE(raw, 0.25)
      controls.push({ key, label, kind: 'number', value, min: 0, max: 1, step: 0.05 })
    } else if (key === 'bandMultiplier') {
      const value = FINITE(raw, 1)
      controls.push({ key, label, kind: 'number', value, min: 0, step: 0.5 })
    } else if (key === 'showBands') {
      controls.push({ key, label, kind: 'boolean', value: raw !== false })
    } else if (key === 'buckets') {
      const value = FINITE(raw, 24)
      controls.push({ key, label, kind: 'number', value, min: 1, max: 200, step: 1 })
    } else if (key === 'valueAreaPercent') {
      const value = FINITE(raw, 70)
      controls.push({ key, label, kind: 'number', value, min: 1, max: 100, step: 1 })
    }
  }
  return controls
}
