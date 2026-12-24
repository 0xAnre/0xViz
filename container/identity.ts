let sequence = 0

export interface ContainerIdentity {
  /** Stable unique identifier for one Container instance. */
  id: string
  /** Default Header title derived from the same sequence. */
  title: string
  /** Monotonic creation index (1-based) used for default placement. */
  sequence: number
}

export function createContainerIdentity(): ContainerIdentity {
  sequence += 1
  return {
    id: `container-${sequence}`,
    title: `Container ${sequence}`,
    sequence,
  }
}
