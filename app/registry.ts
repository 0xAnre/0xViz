import type {
  ConnectorMetadata,
  ModuleMetadata,
  ModuleType,
  ToolMetadata,
} from '../contracts/index.ts'

/** Result of a metadata-only compatibility check. */
export interface CompatibilityResult {
  compatible: boolean
  /** Explicit explanation of the decision. */
  reason: string
}

/** Metadata-only operations exposed by the static module registry. */
export interface ModuleRegistry {
  /** Lists metadata records, optionally filtered by module type. */
  list(type?: ModuleType): readonly ModuleMetadata[]
  /** Looks up one metadata record by unique ID. */
  get(id: string): ModuleMetadata | undefined
  /** Checks a Tool's supported data against a Connector's available data. */
  checkCompatibility(toolId: string, connectorId: string): CompatibilityResult
}

function checkToolConnector(tool: ToolMetadata, connector: ConnectorMetadata): CompatibilityResult {
  if (tool.capabilities.length === 0) {
    return { compatible: false, reason: `Tool "${tool.id}" declares no supported data.` }
  }
  if (connector.capabilities.length === 0) {
    return { compatible: false, reason: `Connector "${connector.id}" declares no available data.` }
  }
  let sharedDataType = false
  const matches: string[] = []
  for (const supported of tool.capabilities) {
    for (const available of connector.capabilities) {
      if (available.dataType !== supported.dataType) continue
      sharedDataType = true
      for (const instrument of supported.instruments) {
        const match = `${supported.dataType}:${instrument}`
        if (available.instruments.includes(instrument) && !matches.includes(match)) {
          matches.push(match)
        }
      }
    }
  }
  if (!sharedDataType) {
    return {
      compatible: false,
      reason: `Tool "${tool.id}" supports no data type connector "${connector.id}" provides.`,
    }
  }
  if (matches.length === 0) {
    return {
      compatible: false,
      reason: `No common instrument for the shared data type between "${tool.id}" and "${connector.id}".`,
    }
  }
  return {
    compatible: true,
    reason: `Tool "${tool.id}" can display ${matches.join(', ')} from connector "${connector.id}".`,
  }
}

/**
 * Creates a metadata-only registry from an explicit static metadata table.
 * Throws when two records share an ID; no module implementation is loaded.
 */
export function createModuleRegistry(metadata: readonly ModuleMetadata[]): ModuleRegistry {
  const byId = new Map<string, ModuleMetadata>()
  for (const record of metadata) {
    if (byId.has(record.id)) {
      throw new Error(`Duplicate module ID "${record.id}" in static module registry.`)
    }
    byId.set(record.id, record)
  }
  const records = [...byId.values()]

  return {
    list: (type) => (type ? records.filter((record) => record.type === type) : records),
    get: (id) => byId.get(id),
    checkCompatibility: (toolId, connectorId) => {
      const tool = byId.get(toolId)
      if (!tool) return { compatible: false, reason: `Tool "${toolId}" is not registered.` }
      if (tool.type !== 'tool') {
        return { compatible: false, reason: `Module "${toolId}" is not a tool (${tool.type}).` }
      }
      const connector = byId.get(connectorId)
      if (!connector) {
        return { compatible: false, reason: `Connector "${connectorId}" is not registered.` }
      }
      if (connector.type !== 'connector') {
        return { compatible: false, reason: `Module "${connectorId}" is not a connector (${connector.type}).` }
      }
      return checkToolConnector(tool, connector)
    },
  }
}
