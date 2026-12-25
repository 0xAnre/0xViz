import { useSyncExternalStore } from 'react'
import {
  DEFAULT_APPEARANCE, normalizeOverrides, resolveAppearance, setAppearanceTheme,
  type AppearanceOverrides, type AppearanceState, type AppearanceTarget, type ResolvedAppearance, type ThemeId,
} from '../../workspace/appearance/index.ts'

export interface AppearanceControllerOptions { readonly initial?: AppearanceState; readonly onChange?: (state: AppearanceState) => void; readonly root?: HTMLElement | null }
export interface AppearanceController {
  getState(): AppearanceState
  subscribe(listener: () => void): () => void
  resolve(target?: AppearanceTarget): ResolvedAppearance
  setState(state: AppearanceState): void
  setTheme(theme: ThemeId): void
  setGlobal(overrides: AppearanceOverrides): void
  setTool(toolId: string, overrides: AppearanceOverrides): void
  setWidget(widgetId: string, overrides: AppearanceOverrides): void
}

/** Applies the global theme to the document root; Cream is the only light palette. */
export function applyThemeToDocument(theme: ThemeId, root: HTMLElement | null = typeof document === 'undefined' ? null : document.documentElement): void {
  if (!root) return
  root.dataset.theme = theme
  root.classList.toggle('dark', theme !== 'cream')
  root.style.colorScheme = theme === 'cream' ? 'light' : 'dark'
}

/** Subscribable appearance store for #78 shell integration; theme changes update the document tokens. */
export function createAppearanceController(options: AppearanceControllerOptions = {}): AppearanceController {
  let state = options.initial ?? DEFAULT_APPEARANCE
  const listeners = new Set<() => void>()
  const root = options.root === undefined ? (typeof document === 'undefined' ? null : document.documentElement) : options.root
  const update = (next: AppearanceState) => {
    state = next
    applyThemeToDocument(state.theme, root)
    options.onChange?.(state)
    for (const listener of [...listeners]) listener()
  }
  const setScope = (kind: 'tools' | 'widgets', id: string, overrides: AppearanceOverrides) => {
    const clean = normalizeOverrides(overrides), map = { ...state[kind] }
    if (Object.keys(clean).length === 0) delete map[id]; else map[id] = clean
    update({ ...state, [kind]: map })
  }
  applyThemeToDocument(state.theme, root)
  return {
    getState: () => state,
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    resolve: (target = {}) => resolveAppearance(state, target),
    setState: (next) => update(next),
    setTheme: (theme) => update(setAppearanceTheme(state, theme)),
    setGlobal: (overrides) => update({ ...state, global: normalizeOverrides(overrides) }),
    setTool: (toolId, overrides) => setScope('tools', toolId, overrides),
    setWidget: (widgetId, overrides) => setScope('widgets', widgetId, overrides),
  }
}

/** Shared application controller; #78 can load persisted state via setState and subscribe to changes. */
export const appearanceController = createAppearanceController()
export const useAppearanceState = (controller: AppearanceController = appearanceController): AppearanceState =>
  useSyncExternalStore(controller.subscribe, controller.getState, () => DEFAULT_APPEARANCE)
export const useResolvedAppearance = (target: AppearanceTarget = {}, controller: AppearanceController = appearanceController): ResolvedAppearance =>
  resolveAppearance(useAppearanceState(controller), target)
