// Bundle measurement CLI: `node connectors/shared/bundleMeasure.mjs <distDir> [baselineReport.json]`.
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compareBundleReports, measureBundle } from './bundleMeasure.ts'

function collectFiles(distDir) {
  const files = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name !== 'index.html') files.push({ path: relative(distDir, full).split(sep).join('/'), content: new Uint8Array(readFileSync(full)) })
    }
  }
  return walk(distDir), files
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [distDir = 'dist', baselinePath] = process.argv.slice(2), html = readFileSync(join(distDir, 'index.html'), 'utf8')
  const report = await measureBundle(html, collectFiles(distDir)), baseline = baselinePath ? JSON.parse(readFileSync(baselinePath, 'utf8')) : undefined
  process.stdout.write(`${JSON.stringify(baseline ? { report, delta: compareBundleReports(baseline, report) } : report, null, 2)}\n`)
}
