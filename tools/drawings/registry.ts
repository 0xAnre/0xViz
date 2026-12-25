import type { Drawing, DrawingTool } from '../../contracts/index.ts'

/** Registry of installed DrawingTool contract implementations keyed by unique identity ID. */
export interface DrawingToolRegistry {
  readonly tools: readonly DrawingTool[]
  get(toolId: string): DrawingTool | undefined
  forDrawing(drawing: Pick<Drawing, 'toolId'>): DrawingTool | undefined
}
/** Builds a contract-driven registry; duplicate IDs and invalid anchor counts are rejected. */
export function createDrawingToolRegistry(tools: readonly DrawingTool[]): DrawingToolRegistry {
  const byId = new Map<string, DrawingTool>()
  for (const tool of tools) {
    const id = tool.identity?.id
    if (!id || !id.trim() || byId.has(id)) throw new Error(`Invalid or duplicate drawing tool ID "${String(id)}".`)
    if (!Number.isInteger(tool.anchorCount) || tool.anchorCount < 1) throw new Error(`Drawing tool "${id}" declares an invalid anchor count.`)
    byId.set(id, tool)
  }
  const list = [...byId.values()]
  return { tools: list, get: (toolId) => byId.get(toolId), forDrawing: (drawing) => byId.get(drawing.toolId) }
}
