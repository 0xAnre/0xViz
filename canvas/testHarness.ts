export interface ContainerTestHarness {
  createContainer: (title?: string) => string
  removeContainer: (id: string) => void
  listContainers: () => { id: string; title: string }[]
  layout: () => { id: string; x: number; y: number; w: number; h: number }[]
  stackOrder: () => string[]
}

declare global {
  interface Window {
    __vizTestHarness?: ContainerTestHarness
  }
}

/**
 * Development/test-only hook used to demonstrate Container creation before any
 * toolbar exists. Never installed in a production build and renders no product UI.
 */
export function installContainerTestHarness(harness: ContainerTestHarness): () => void {
  if (!import.meta.env.DEV) return () => {}
  window.__vizTestHarness = harness
  return () => {
    if (window.__vizTestHarness === harness) {
      delete window.__vizTestHarness
    }
  }
}
