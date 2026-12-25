/** One dist artifact measured by the bundle helper. */
export interface BundleFileInput { readonly path: string; readonly content: Uint8Array }
/** Raw/gzip sizes and initial-entry flag for one artifact. */
export interface BundleChunk { readonly path: string; readonly rawBytes: number; readonly gzipBytes: number; readonly initial: boolean }
/** Deterministic build report; initial chunks are referenced directly by index.html. */
export interface BundleReport {
  readonly chunks: readonly BundleChunk[]
  readonly initialRawBytes: number; readonly initialGzipBytes: number
  readonly totalRawBytes: number; readonly totalGzipBytes: number
}
/** Baseline comparison: initial byte deltas plus added/removed/changed chunk paths. */
export interface BundleDelta {
  readonly initialRawBytes: number; readonly initialGzipBytes: number; readonly initialIdentical: boolean
  readonly added: readonly string[]; readonly removed: readonly string[]; readonly changed: readonly string[]
}

const normalizePath = (path: string): string => path.replace(/^\.?\//, '')
const arrayBufferOf = (content: Uint8Array): ArrayBuffer => {
  const buffer = new ArrayBuffer(content.byteLength); new Uint8Array(buffer).set(content); return buffer
}

async function gzipBytes(content: Uint8Array): Promise<number> {
  const stream = new Blob([arrayBufferOf(content)]).stream().pipeThrough(new CompressionStream('gzip'))
  return (await new Response(stream).arrayBuffer()).byteLength
}

/** Measures raw and gzip bytes for every artifact, flagging index.html JS/CSS entry assets. */
export async function measureBundle(entryHtml: string, files: readonly BundleFileInput[]): Promise<BundleReport> {
  const initial = new Set([...entryHtml.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((match) => normalizePath(match[1])))
  const chunks: BundleChunk[] = []
  let initialRawBytes = 0, initialGzipBytes = 0, totalRawBytes = 0, totalGzipBytes = 0
  for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
    const path = normalizePath(file.path), rawBytes = file.content.byteLength, gzip = await gzipBytes(file.content)
    const isInitial = initial.has(path)
    chunks.push(Object.freeze({ path, rawBytes, gzipBytes: gzip, initial: isInitial }))
    totalRawBytes += rawBytes; totalGzipBytes += gzip
    if (isInitial) { initialRawBytes += rawBytes; initialGzipBytes += gzip }
  }
  return Object.freeze({ chunks: Object.freeze(chunks), initialRawBytes, initialGzipBytes, totalRawBytes, totalGzipBytes })
}

/** Compares a current report against a baseline: initial deltas and chunk path changes. */
export function compareBundleReports(baseline: BundleReport, current: BundleReport): BundleDelta {
  const previous = new Map(baseline.chunks.map((chunk) => [chunk.path, chunk]))
  const latest = new Map(current.chunks.map((chunk) => [chunk.path, chunk]))
  const entrySignature = (report: BundleReport): string =>
    report.chunks.filter((chunk) => chunk.initial).map((chunk) => `${chunk.path}:${chunk.rawBytes}:${chunk.gzipBytes}`).sort().join('|')
  return Object.freeze({
    initialRawBytes: current.initialRawBytes - baseline.initialRawBytes,
    initialGzipBytes: current.initialGzipBytes - baseline.initialGzipBytes,
    initialIdentical: entrySignature(baseline) === entrySignature(current),
    added: Object.freeze(current.chunks.filter((chunk) => !previous.has(chunk.path)).map((chunk) => chunk.path)),
    removed: Object.freeze(baseline.chunks.filter((chunk) => !latest.has(chunk.path)).map((chunk) => chunk.path)),
    changed: Object.freeze(current.chunks.filter((chunk) => {
      const prior = previous.get(chunk.path)
      return prior !== undefined && (prior.rawBytes !== chunk.rawBytes || prior.gzipBytes !== chunk.gzipBytes)
    }).map((chunk) => chunk.path)),
  })
}
