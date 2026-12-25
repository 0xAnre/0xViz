/**
 * Workspace appearance: seven #7 themes, Global → Tool → Widget override
 * resolution and versioned persistence inside Workspace settings.
 */
import type { JsonObject, JsonValue, Workspace } from '../core/model.ts'

export const APPEARANCE_VERSION = 1
export const THEME_IDS = ['neutral', 'stone', 'mauve', 'taupe', 'olive', 'black', 'cream'] as const
export type ThemeId = (typeof THEME_IDS)[number]
export const THEMES: readonly { readonly id: ThemeId; readonly label: string }[] = [
  { id: 'neutral', label: 'Neutral Dark' }, { id: 'stone', label: 'Stone Dark' }, { id: 'mauve', label: 'Mauve Dark' }, { id: 'taupe', label: 'Taupe Dark' },
  { id: 'olive', label: 'Olive Dark' }, { id: 'black', label: 'Black' }, { id: 'cream', label: 'Cream Light' },
]
export const DEFAULT_THEME: ThemeId = 'neutral'
export const LINE_WIDTHS = [1, 2, 3, 4] as const
export type LineWidth = (typeof LINE_WIDTHS)[number]

/** Explicit appearance choices; an absent field inherits from the next less specific scope. */
export interface AppearanceOverrides { readonly candleUpColor?: string; readonly candleDownColor?: string; readonly indicatorColor?: string; readonly indicatorLineWidth?: LineWidth }
export interface AppearanceState { readonly theme: ThemeId; readonly global: AppearanceOverrides; readonly tools: Readonly<Record<string, AppearanceOverrides>>; readonly widgets: Readonly<Record<string, AppearanceOverrides>> }
export const DEFAULT_APPEARANCE: AppearanceState = Object.freeze({ theme: DEFAULT_THEME, global: {}, tools: {}, widgets: {} })
export interface AppearanceTarget { readonly toolId?: string; readonly widgetId?: string }
export interface ResolvedAppearance extends AppearanceOverrides { readonly theme: ThemeId }

const COLOR_KEYS = ['candleUpColor', 'candleDownColor', 'indicatorColor'] as const
const OVERRIDE_KEYS = [...COLOR_KEYS, 'indicatorLineWidth'] as const
const COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const THEME_SET = new Set<string>(THEME_IDS)
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Accepts hex colours (#rgb / #rrggbb) and normalizes them; invalid values are dropped. */
export function normalizeColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const value = raw.trim(); if (!COLOR_PATTERN.test(value)) return undefined
  const hex = value.slice(1).toLowerCase()
  return hex.length === 3 ? `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}` : `#${hex}`
}
const normalizeLineWidth = (raw: unknown): LineWidth | undefined => typeof raw === 'number' && (LINE_WIDTHS as readonly number[]).includes(raw) ? raw as LineWidth : undefined
/** Keeps only explicit, valid override fields; invalid/absent fields are not explicit choices. */
export function normalizeOverrides(value: unknown): AppearanceOverrides {
  const out: { -readonly [K in keyof AppearanceOverrides]: AppearanceOverrides[K] } = {}
  if (!isRecord(value)) return out
  for (const key of COLOR_KEYS) { const color = normalizeColor(value[key]); if (color) out[key] = color }
  const lineWidth = normalizeLineWidth(value.indicatorLineWidth); if (lineWidth) out.indicatorLineWidth = lineWidth
  return out
}
/** Global → Tool → Widget: each field comes from the most specific scope that sets it explicitly. */
export function resolveAppearance(state: AppearanceState, target: AppearanceTarget = {}): ResolvedAppearance {
  const tool = target.toolId === undefined ? undefined : state.tools[target.toolId]
  const widget = target.widgetId === undefined ? undefined : state.widgets[target.widgetId]
  return { theme: state.theme, ...normalizeOverrides(state.global), ...normalizeOverrides(tool), ...normalizeOverrides(widget) }
}
/** Switching themes updates only the theme; every explicit override is preserved. */
export const setAppearanceTheme = (state: AppearanceState, theme: ThemeId): AppearanceState => ({ ...state, theme })

function parseOverridesMap(value: unknown): Readonly<Record<string, AppearanceOverrides>> {
  if (!isRecord(value)) return {}
  const out: Record<string, AppearanceOverrides> = {}
  for (const [id, overrides] of Object.entries(value)) {
    const key = id.trim(), normalized = normalizeOverrides(overrides)
    if (key && Object.keys(normalized).length > 0) out[key] = normalized
  }
  return out
}
/** Parses `workspace.settings.appearance`; malformed or unknown-version payloads fall back to defaults. */
export function parseAppearanceSettings(raw: unknown): AppearanceState {
  if (!isRecord(raw) || raw.version !== APPEARANCE_VERSION) return DEFAULT_APPEARANCE
  const theme = typeof raw.theme === 'string' && THEME_SET.has(raw.theme) ? raw.theme as ThemeId : DEFAULT_THEME
  return { theme, global: normalizeOverrides(raw.global), tools: parseOverridesMap(raw.tools), widgets: parseOverridesMap(raw.widgets) }
}
function overridesJson(overrides: AppearanceOverrides): JsonObject {
  const out: Record<string, JsonValue> = {}
  for (const key of OVERRIDE_KEYS) { const value = overrides[key]; if (value !== undefined) out[key] = value }
  return out
}
function mapJson(map: Readonly<Record<string, AppearanceOverrides>>): JsonObject {
  const out: Record<string, JsonValue> = {}
  for (const [id, overrides] of Object.entries(map)) { const json = overridesJson(overrides); if (Object.keys(json).length > 0) out[id] = json }
  return out
}
export function serializeAppearanceSettings(state: AppearanceState): JsonObject {
  return { version: APPEARANCE_VERSION, theme: state.theme, global: overridesJson(state.global), tools: mapJson(state.tools), widgets: mapJson(state.widgets) }
}
/** Reads persisted appearance from a Workspace's settings; absent or invalid data returns defaults. */
export const readWorkspaceAppearance = (workspace: Pick<Workspace, 'settings'>): AppearanceState => parseAppearanceSettings(workspace.settings.appearance)
/** Returns a Workspace copy with appearance stored in `settings.appearance`, preserving other settings. */
export const applyWorkspaceAppearance = (workspace: Workspace, state: AppearanceState): Workspace => ({ ...workspace, settings: { ...workspace.settings, appearance: serializeAppearanceSettings(state) } })
