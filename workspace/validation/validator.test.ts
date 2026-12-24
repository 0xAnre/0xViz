/**
 * Deterministic canonical Compatibility Validator checks: Node 24 TypeScript type
 * stripping, no test dependency: `node workspace/validation/validator.test.ts`.
 */
import { createModuleRegistry } from '../../app/registry.ts'
import type { ConnectorMetadata, IndicatorMetadata, ToolMetadata } from '../../contracts/index.ts'
import {
  checkVersionConstraint, validateCompatibility,
  type CompatibilityOptions, type CompatibilityReport, type ModuleRequirement,
} from './validator.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
function equal(actual: unknown, expected: unknown, message: string): void {
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
}
function statuses(report: CompatibilityReport): string {
  return report.results.map((result) => result.status).join(',')
}
const tool: ToolMetadata = { id: 'tool-a', displayName: 'Tool A', type: 'tool', version: '1.2.3', author: 'test', capabilities: [{ dataType: 'trades', instruments: ['BTCUSDT'] }] }
const connector: ConnectorMetadata = { id: 'conn-a', displayName: 'Connector A', type: 'connector', version: '0.1.0', author: 'test', capabilities: [{ dataType: 'trades', instruments: ['BTCUSDT'] }] }
const indicator: IndicatorMetadata = { id: 'ind-a', displayName: 'Indicator A', type: 'indicator', version: '2.0.0', author: 'test', capabilities: ['rsi'] }
const badVersionTool: ToolMetadata = { ...tool, id: 'tool-bad', version: 'not-semver' }
const registry = createModuleRegistry([tool, connector, indicator, badVersionTool])
const validate = (modules: readonly ModuleRequirement[], options?: CompatibilityOptions) =>
  validateCompatibility({ modules }, registry, options)
for (const constraint of ['1.2.3', '=1.2.3', '^1.2.0', '~1.2.0', '>=1.2.3 <2.0.0', '1.2.4 || 1.2.3', '*']) {
  equal(checkVersionConstraint('1.2.3', constraint), 'satisfied', `1.2.3 satisfies ${constraint}`)
}
for (const constraint of ['1.2.4', '^2.0.0', '^1.2.4', '~1.2.4', '<1.2.3', '>1.2.3']) {
  equal(checkVersionConstraint('1.2.3', constraint), 'not-satisfied', `1.2.3 rejects ${constraint}`)
}
equal(checkVersionConstraint('0.1.5', '^0.1.0'), 'satisfied', 'caret 0.x accepts same minor')
equal(checkVersionConstraint('0.2.0', '^0.1.0'), 'not-satisfied', 'caret 0.x rejects next minor')
equal(checkVersionConstraint('1.2.3', '1.2'), 'invalid-constraint', 'partial versions are invalid')
equal(checkVersionConstraint('not-semver', '^1.0.0'), 'invalid-version', 'invalid installed version')
const compatible = validate([
  { id: 'tool-a', version: '^1.2.0', capabilities: ['trades', 'trades:BTCUSDT'] },
  { id: 'conn-a', capabilities: ['trades:BTCUSDT'] },
  { id: 'ind-a', capabilities: ['rsi'] },
])
equal(compatible.compatible, true, 'compatible requirements pass')
equal(compatible.results.length, 3, 'one result per requirement')
equal(compatible.issues.length, 0, 'compatible report has no issues')
equal(compatible.results[0]?.status, 'compatible', 'compatible status')
check(compatible.results[0]?.reason.includes('satisfies ^1.2.0'), 'compatible reason names constraint')
const appDefault = validateCompatibility({
  modules: [{ id: 'kpi-card', version: '^0.1.0', capabilities: ['trades:BTCUSDT'] }, { id: 'binance-usdm' }],
})
equal(appDefault.compatible, true, 'default static registry validates registered modules')
const missing = validate(
  [{ id: 'ghost', name: 'Ghost Tool', acquisitionUrl: 'https://example.com/ghost' }, { id: 'other-ghost' }],
  { acquisitionLinks: { 'other-ghost': 'https://example.com/other-ghost' } },
)
equal(missing.compatible, false, 'missing module is incompatible')
equal(missing.issues.length, 2, 'both missing modules reported')
equal(missing.issues[0]?.status, 'missing-module', 'missing status')
equal(missing.issues[0]?.moduleName, 'Ghost Tool', 'missing module keeps requirement name')
equal(missing.issues[0]?.acquisitionUrl, 'https://example.com/ghost', 'missing module keeps acquisition link')
check(missing.issues[0]?.reason.includes('Ghost Tool'), 'missing reason names module')
equal(missing.issues[1]?.moduleName, 'other-ghost', 'missing module falls back to ID')
equal(missing.issues[1]?.acquisitionUrl, 'https://example.com/other-ghost', 'options acquisition link applies')
const conflict = validate([{ id: 'tool-a', version: '^2.0.0', acquisitionUrl: 'https://example.com/update' }])
equal(conflict.compatible, false, 'version conflict is incompatible')
equal(conflict.issues[0]?.status, 'version-conflict', 'version conflict status')
equal(conflict.issues[0]?.installedVersion, '1.2.3', 'conflict reports installed version')
equal(conflict.issues[0]?.requiredVersion, '^2.0.0', 'conflict reports required constraint')
check(
  conflict.issues[0]?.reason.includes('installed 1.2.3') && conflict.issues[0]?.reason.includes('^2.0.0'),
  'conflict reason shows installed vs required',
)
equal(conflict.issues[0]?.acquisitionUrl, 'https://example.com/update', 'conflict carries acquisition link')
const capability = validate([{ id: 'tool-a', capabilities: ['trades:ETHUSDT'] }])
equal(capability.issues[0]?.status, 'missing-capability', 'missing capability status')
check(capability.issues[0]?.reason.includes('trades:ETHUSDT'), 'capability reason names missing key')
const mixed = validate([
  { id: 'tool-a', version: '^1.2.0' },
  { id: 'absent', name: 'Absent Module' },
  { id: 'conn-a', version: '0.2.0' },
  { id: 'ind-a', capabilities: ['rsi'] },
])
equal(mixed.results.length, 4, 'multiple requirements keep all results')
equal(statuses(mixed), 'compatible,missing-module,version-conflict,compatible', 'mixed statuses keep input order')
equal(mixed.issues.length, 2, 'mixed report issues exclude compatible results')
equal(mixed.compatible, false, 'mixed report is incompatible')
const invalidInput = validateCompatibility(null as never, registry)
equal(invalidInput.compatible, false, 'null input is safely incompatible')
equal(invalidInput.issues[0]?.status, 'invalid-requirement', 'malformed input is an invalid requirement')
const invalid = validate([
  { name: 'No ID' } as unknown as ModuleRequirement,
  { id: 'tool-a', version: 'nope' },
  { id: 'tool-a', capabilities: [''] },
  { id: 'tool-bad', version: '^1.0.0' },
])
equal(statuses(invalid), 'invalid-requirement,invalid-requirement,invalid-requirement,version-conflict', 'invalid fields handled safely')
equal(invalid.results[3]?.installedVersion, 'not-semver', 'invalid installed version is a conflict')
const unsafeLink = validate([{ id: 'ghost', acquisitionUrl: 'javascript:alert(1)' }])
equal(unsafeLink.issues[0]?.acquisitionUrl, undefined, 'unsafe acquisition link scheme is dropped')
const snapshot = JSON.stringify(registry.list())
validate([{ id: 'tool-a', version: '^2.0.0' }, { id: 'ghost' }])
equal(JSON.stringify(registry.list()), snapshot, 'validation does not mutate registry metadata')
equal(validate([]).compatible, true, 'no requirements is compatible')
console.log(`PASS: compatibility validator checks (${checks} assertions)`)
