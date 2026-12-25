import type { Drawing, DrawingHandle, DrawingSelection } from '../../contracts/index.ts'
import type { DrawingToolRegistry } from './registry.ts'

/** Theme-resolved structure consumed by drawing renderers; ChartColors satisfies it structurally. */
export interface DrawingThemeColors {
  readonly text: string; readonly labelText: string; readonly up: string; readonly down: string
  readonly series: readonly string[]; readonly lineWidth: number; readonly background?: string
}
export type DrawingLineWidth = 1 | 2 | 3 | 4
export interface DrawingRenderStyle { readonly color: string; readonly lineWidth: DrawingLineWidth; readonly opacity: number }
export interface DrawingRenderItem { readonly drawing: Drawing; readonly style: DrawingRenderStyle; readonly handles: readonly DrawingHandle[] }
const clampWidth = (value: number): DrawingLineWidth => { const width = Math.round(value); return (width >= 1 && width <= 4 ? width : 2) as DrawingLineWidth }
const clampOpacity = (value: number): number => Math.min(1, Math.max(0, value))

/** Resolves a drawing color setting (raw CSS color or theme token) against the active theme palette. */
export function resolveDrawingColor(value: unknown, colors: DrawingThemeColors): string {
  const raw = typeof value === 'string' ? value.trim() : '', fallback = colors.series[0] ?? colors.text
  const token = /^var\((--[a-z0-9-]+)\)$/.exec(raw)?.[1]
  if (!token) return raw && !raw.startsWith('var(') ? raw : fallback
  const tokens: Record<string, string | undefined> = { '--chart-drawing': fallback, '--chart-accent': colors.series[1] ?? colors.text,
    '--foreground': colors.text, '--muted-foreground': colors.labelText, '--up': colors.up, '--down': colors.down, '--chart-background': colors.background }
  for (let index = 1; index <= 5; index += 1) tokens[`--chart-${index}`] = colors.series[index - 1] ?? fallback
  return tokens[token] ?? fallback
}

/** Theme-aware rendering hook: resolves generic color, width and opacity settings for one drawing. */
export function resolveDrawingStyle(drawing: Drawing, colors: DrawingThemeColors): DrawingRenderStyle {
  const width = typeof drawing.settings.width === 'number' && Number.isFinite(drawing.settings.width) ? drawing.settings.width : colors.lineWidth
  const opacity = typeof drawing.settings.opacity === 'number' && Number.isFinite(drawing.settings.opacity) ? drawing.settings.opacity : 1
  return { color: resolveDrawingColor(drawing.settings.color, colors), lineWidth: clampWidth(width), opacity: clampOpacity(opacity) }
}

/** Drawings paint in array order (last on top); hidden drawings are skipped and handles show only for the selected unlocked drawing. */
export function drawingRenderPlan(drawings: readonly Drawing[], selection: DrawingSelection | undefined, registry: DrawingToolRegistry, colors: DrawingThemeColors): readonly DrawingRenderItem[] {
  return drawings.filter((drawing) => drawing.visible).map((drawing) => {
    const selected = selection?.drawingId === drawing.id
    const handles = selected && !drawing.locked ? registry.forDrawing(drawing)?.handles(drawing) ?? [] : []
    return { drawing, style: resolveDrawingStyle(drawing, colors), handles }
  })
}
