/**
 * Preset- and catalog-facing compatibility integration on the canonical
 * Compatibility Validator (#76). This module adapts preset widget requirements
 * and installed catalog entries to the existing validator inputs and maps its
 * reports per Widget; version, capability and status rules stay in validator.ts.
 */
import { moduleRegistry } from '../../app/modules.ts'
import type { DataCapability, ModuleMetadata, ModuleType } from '../../contracts/index.ts'
import {
  validateCompatibility,
  type CompatibilityOptions,
  type CompatibilityReport,
  type MetadataLookup,
  type ModuleRequirement,
} from './validator.ts'

/** Minimal preset Widget shape; Workspace WidgetConfig satisfies it structurally. */
export interface PresetWidgetInput {
  readonly containerId?: string
  readonly requiredModules: readonly ModuleRequirement[]
}

/** Catalog entry fields needed to validate preset requirements against installed modules. */
export interface CatalogModuleInput {
  readonly id: string
  readonly displayName: string
  readonly type: ModuleType
  readonly version: string
  readonly author: string
  readonly capabilities: readonly (DataCapability | string)[]
}

export interface PresetWidgetCompatibility<T extends PresetWidgetInput = PresetWidgetInput> {
  readonly widget: T
  readonly report: CompatibilityReport
}

export interface PresetCompatibilityReport<T extends PresetWidgetInput = PresetWidgetInput> {
  /** True only when every Widget's own requirements are compatible. */
  readonly compatible: boolean
  readonly widgets: readonly PresetWidgetCompatibility<T>[]
  /** Only dependent Widgets whose own requirements are incompatible. */
  readonly dependentWidgets: readonly PresetWidgetCompatibility<T>[]
  /** Container IDs of dependent Widgets, in preset order. */
  readonly affectedContainerIds: readonly string[]
}

function fieldOf(widget: unknown, key: string): unknown {
  return typeof widget === 'object' && widget !== null ? (widget as Record<string, unknown>)[key] : undefined
}

/** Reads preset requirements without throwing on malformed input; validator reports invalids. */
function requiredModulesOf(widget: unknown): readonly ModuleRequirement[] | undefined {
  return fieldOf(widget, 'requiredModules') as readonly ModuleRequirement[] | undefined
}

function metadataFromCatalog(entry: CatalogModuleInput): ModuleMetadata {
  const identity = { id: entry.id, displayName: entry.displayName, version: entry.version, author: entry.author }
  if (entry.type === 'tool' || entry.type === 'connector') {
    const capabilities = entry.capabilities.filter((value): value is DataCapability => typeof value !== 'string')
    return entry.type === 'tool'
      ? { ...identity, type: 'tool', capabilities }
      : { ...identity, type: 'connector', capabilities }
  }
  const capabilities = entry.capabilities.filter((value): value is string => typeof value === 'string')
  return entry.type === 'indicator'
    ? { ...identity, type: 'indicator', capabilities }
    : { ...identity, type: 'drawing-tool', capabilities }
}

/**
 * Exposes installed catalog entries as a validator metadata lookup so preset
 * requirements can be checked through the canonical validator. Duplicate IDs are
 * rejected, matching the static registry; no module implementation is loaded.
 */
export function createCatalogLookup(entries: readonly CatalogModuleInput[]): MetadataLookup {
  const byId = new Map<string, ModuleMetadata>()
  for (const entry of entries) {
    if (byId.has(entry.id)) throw new Error(`Duplicate module ID "${entry.id}" in compatibility catalog.`)
    byId.set(entry.id, metadataFromCatalog(entry))
  }
  return { get: (id) => byId.get(id) }
}

/** Validates one preset/Workspace Widget's required modules through the canonical validator. */
export function validateWidgetRequirements(
  widget: PresetWidgetInput,
  registry: MetadataLookup = moduleRegistry,
  options: CompatibilityOptions = {},
): CompatibilityReport {
  return validateCompatibility({ modules: requiredModulesOf(widget) as readonly ModuleRequirement[] }, registry, options)
}

/**
 * Validates every Widget read-only through the canonical validator. Compatible
 * Widgets never warn; dependent Widgets keep their original configuration intact.
 */
export function validatePresetCompatibility<T extends PresetWidgetInput>(
  widgets: readonly T[],
  registry: MetadataLookup = moduleRegistry,
  options: CompatibilityOptions = {},
): PresetCompatibilityReport<T> {
  if (!Array.isArray(widgets)) {
    return { compatible: false, widgets: [], dependentWidgets: [], affectedContainerIds: [] }
  }
  const results = widgets.map((widget) => ({
    widget,
    report: validateWidgetRequirements(widget, registry, options),
  }))
  const dependentWidgets = results.filter((result) => !result.report.compatible)
  const affectedContainerIds: string[] = []
  for (const result of dependentWidgets) {
    const id = fieldOf(result.widget, 'containerId')
    if (typeof id === 'string' && id && !affectedContainerIds.includes(id)) affectedContainerIds.push(id)
  }
  return { compatible: dependentWidgets.length === 0, widgets: results, dependentWidgets, affectedContainerIds }
}

/** Catalog-facing preset validation against installed catalog entries. */
export function validatePresetAgainstCatalog<T extends PresetWidgetInput>(
  widgets: readonly T[],
  entries: readonly CatalogModuleInput[],
  options: CompatibilityOptions = {},
): PresetCompatibilityReport<T> {
  return validatePresetCompatibility(widgets, createCatalogLookup(entries), options)
}
