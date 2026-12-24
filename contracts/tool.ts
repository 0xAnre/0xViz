import type { ComponentType } from 'react'
import type { DataCapability, DataSelection, ModuleIdentity } from './module.ts'

/** Default Container size in canonical `lg` (36-column) grid units. */
export interface ToolSize {
  /** Width in grid columns. */
  w: number
  /** Height in grid rows. */
  h: number
}

/** Props passed by the Container host to a Tool's hooks. */
export interface ToolViewProps {
  /** Stable Container/Tool instance ID. */
  instanceId: string
  /** Completed data selection; undefined until Tool × Connector × Data is complete. */
  selection?: DataSelection
}

/**
 * Tool/Widget contract: declares how a Tool is placed, offered and rendered.
 * Tools display results and never open exchange connections or repeat shared calculations.
 */
export interface Tool {
  /** Stable identity shared with the Tool's registry metadata record. */
  readonly identity: ModuleIdentity
  /** Default Container size at creation. */
  readonly defaultSize: ToolSize
  /** Compatible-data declaration: data types and instruments this Tool can display. */
  readonly supportedData: readonly DataCapability[]
  /** Optional Tool-specific settings panel hook. */
  readonly settings?: ComponentType<ToolViewProps>
  /** Optional Tool-specific controls rendered in the Container Header. */
  readonly header?: ComponentType<ToolViewProps>
  /** Renders the Tool result in the Container Body. */
  readonly body: ComponentType<ToolViewProps>
}
