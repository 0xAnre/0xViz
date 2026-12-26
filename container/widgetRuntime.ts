/**
 * Container-level runtime bridge for persisted WidgetConfig seeds and runtime updates.
 * Tools read the current seed and submit selection/settings patches through `useWidgetRuntime()`.
 * The context is optional: outside a provider (previews/tests), the seed is undefined and update
 * is a safe no-op. Tool-specific selection/settings/requirements stay in the Tool patch; this
 * module only merges generic fields and creates a minimal valid WidgetConfig for a manually
 * created Container whose first update has no persisted WidgetConfig yet.
 */
import { createContext, useContext } from 'react'
import type { Tool } from '@/contracts/index.ts'
import type { JsonObject, ModuleRequirement, WidgetConfig } from '@/workspace/core'

/** Selection/settings patch merged into the Container's persisted WidgetConfig; `null` clears an optional selection field while `undefined` preserves it. */
export interface WidgetRuntimePatch {
  readonly connectorId?: string | null
  readonly dataType?: string | null
  readonly instrument?: string | null
  /** Shallow-merged into `WidgetConfig.settings` so unrelated saved settings are preserved. */
  readonly settings?: JsonObject
  /** Replaces the required module list when supplied; otherwise existing/default requirements stay. */
  readonly requiredModules?: readonly ModuleRequirement[]
}

/** Minimal identity a Container resolves from its hosted Tool for creation-on-first-update. */
export interface WidgetRuntimeIdentity {
  readonly containerId: string
  readonly toolId: string
  readonly requiredModules: readonly ModuleRequirement[]
}

export type WidgetRuntimeUpdate = (patch: WidgetRuntimePatch, identity?: WidgetRuntimeIdentity) => void

export interface WidgetRuntimeValue {
  /** Current persisted WidgetConfig seed, or undefined for a manually created Container. */
  readonly widget?: WidgetConfig
  /** Merges and persists a patch into this Container's WidgetConfig; safe no-op without a host. */
  readonly update: WidgetRuntimeUpdate
}

const noopUpdate: WidgetRuntimeUpdate = () => {}
export const WidgetRuntimeContext = createContext<WidgetRuntimeValue>({ update: noopUpdate })

/** Reads the current Container's persisted WidgetConfig seed and updater; safe outside a Container. */
export function useWidgetRuntime(): WidgetRuntimeValue {
  return useContext(WidgetRuntimeContext)
}

/** Builds creation metadata from the Tool identity Container resolved for a manual Container. */
export function widgetRuntimeIdentity(containerId: string, tool: Tool | undefined): WidgetRuntimeIdentity | undefined {
  if (!tool) return undefined
  return {
    containerId,
    toolId: tool.identity.id,
    requiredModules: [{ id: tool.identity.id, version: `^${tool.identity.version}` }],
  }
}

/**
 * Pure merge used by the host persistence callback. Omitted selection fields, unrelated settings
 * and modules are preserved unless a patch explicitly replaces them; `null` (or an empty string)
 * deletes an optional selection field so cleared choices stay cleared and serialized storage omits
 * them. Without a current config, supplied identity metadata creates a valid minimal WidgetConfig.
 * Returns undefined when neither a current config nor identity exists.
 */
export function applyWidgetRuntimePatch(
  current: WidgetConfig | undefined,
  patch: WidgetRuntimePatch,
  identity?: WidgetRuntimeIdentity,
): WidgetConfig | undefined {
  if (!current && !identity) return undefined
  const base = current ?? {
    containerId: identity!.containerId,
    toolId: identity!.toolId,
    settings: {},
    requiredModules: identity!.requiredModules,
  }
  const mergeOptional = (value: string | null | undefined, existing: string | undefined): string | undefined =>
    value === undefined ? existing : value === null || value.trim() === '' ? undefined : value
  const connectorId = mergeOptional(patch.connectorId, base.connectorId)
  const dataType = mergeOptional(patch.dataType, base.dataType)
  const instrument = mergeOptional(patch.instrument, base.instrument)
  return {
    containerId: base.containerId,
    toolId: base.toolId,
    ...(connectorId !== undefined ? { connectorId } : {}),
    ...(dataType !== undefined ? { dataType } : {}),
    ...(instrument !== undefined ? { instrument } : {}),
    settings: patch.settings ? { ...base.settings, ...patch.settings } : base.settings,
    requiredModules: patch.requiredModules ?? base.requiredModules,
  }
}
