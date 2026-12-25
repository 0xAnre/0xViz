/**
 * Minimal capabilities catalog over the existing static registry metadata.
 * Reads only `ModuleRegistry.list()`; no module implementation is imported.
 */
import type { DataCapability, DataType, ExtendedConnectorCapability, ModuleMetadata, ModuleType } from '../../contracts/index.ts'
import type { ModuleRegistry } from '../../app/registry.ts'

/** Declared capability exposed by the catalog: a base data capability, typed extended connector capability or capability name. */
export type CatalogCapability = DataCapability | ExtendedConnectorCapability | string

/** One installed module exposed to humans and coding agents. */
export interface CatalogEntry {
  id: string
  displayName: string
  type: ModuleType
  version: string
  author: string
  /** Declared capabilities in registry declaration order. */
  capabilities: readonly CatalogCapability[]
  /** Distinct supported/available data types in declaration order. */
  dataTypes: readonly DataType[]
}

/** Optional catalog filters; omitted fields match every entry. */
export interface CatalogFilter {
  type?: ModuleType
  dataType?: DataType
}

export const MODULE_TYPE_LABELS: Record<ModuleType, string> = {
  tool: 'Tool', connector: 'Connector', indicator: 'Indicator', 'drawing-tool': 'Drawing Tool', layer: 'Layer',
}
const MODULE_TYPE_ORDER: readonly ModuleType[] = ['tool', 'connector', 'indicator', 'drawing-tool', 'layer']

function isBaseDataCapability(capability: CatalogCapability): capability is DataCapability {
  return typeof capability !== 'string' && (capability.dataType === 'trades' || capability.dataType === 'candles')
}

function cloneCapability(capability: CatalogCapability): CatalogCapability {
  if (typeof capability === 'string') return capability
  return 'profiles' in capability
    ? { ...capability, instruments: [...capability.instruments], profiles: [...capability.profiles] }
    : { ...capability, instruments: [...capability.instruments] }
}

function declaredDataTypes(capabilities: readonly CatalogCapability[]): DataType[] {
  const dataTypes: DataType[] = []
  for (const capability of capabilities) {
    if (isBaseDataCapability(capability) && !dataTypes.includes(capability.dataType)) dataTypes.push(capability.dataType)
  }
  return dataTypes
}

function toEntry(record: ModuleMetadata): CatalogEntry {
  const raw: readonly CatalogCapability[] = record.type === 'connector'
    ? [...record.capabilities, ...(record.extendedCapabilities ?? [])]
    : record.capabilities
  const capabilities = raw.map(cloneCapability)
  return {
    id: record.id, displayName: record.displayName, type: record.type,
    version: record.version, author: record.author, capabilities,
    dataTypes: declaredDataTypes(capabilities),
  }
}

function compareEntries(a: CatalogEntry, b: CatalogEntry): number {
  const typeOrder = MODULE_TYPE_ORDER.indexOf(a.type) - MODULE_TYPE_ORDER.indexOf(b.type)
  if (typeOrder !== 0) return typeOrder
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** Lists installed modules from registry metadata only in deterministic type-then-ID order. */
export function listCatalog(registry: Pick<ModuleRegistry, 'list'>, filter: CatalogFilter = {}): CatalogEntry[] {
  return filterCatalog(registry.list().map(toEntry).sort(compareEntries), filter)
}

/** Filters catalog entries by module type and/or declared data type. */
export function filterCatalog(entries: readonly CatalogEntry[], filter: CatalogFilter = {}): CatalogEntry[] {
  return entries.filter((entry) =>
    (filter.type === undefined || entry.type === filter.type) &&
    (filter.dataType === undefined || entry.dataTypes.includes(filter.dataType)),
  )
}

/** Looks up one catalog entry by unique module ID; unknown IDs return undefined. */
export function getCatalogEntry(entries: readonly CatalogEntry[], id: string): CatalogEntry | undefined {
  return entries.find((entry) => entry.id === id)
}

/** Human-readable capability label; data capabilities include their instruments and profiles when declared. */
export function formatCapability(capability: CatalogCapability): string {
  if (typeof capability === 'string') return capability
  const base = capability.instruments.length > 0 ? `${capability.dataType}: ${capability.instruments.join(', ')}` : capability.dataType
  return 'profiles' in capability && capability.profiles.length > 0 ? `${base} (${capability.profiles.join(', ')})` : base
}

/** Serializes entries as stable JSON matching registry field shapes, for agents and tooling. */
export function serializeCatalog(entries: readonly CatalogEntry[]): string {
  const sorted = [...entries].sort(compareEntries)
  return JSON.stringify(sorted.map((entry) => ({
    id: entry.id,
    displayName: entry.displayName,
    type: entry.type,
    version: entry.version,
    author: entry.author,
    capabilities: entry.capabilities.map((capability) =>
      typeof capability === 'string'
        ? capability
        : 'profiles' in capability
          ? { dataType: capability.dataType, instruments: [...capability.instruments], profiles: [...capability.profiles] }
          : { dataType: capability.dataType, instruments: [...capability.instruments] },
    ),
    dataTypes: [...entry.dataTypes],
  })), null, 2)
}
