import type { ModuleMetadata } from '../../contracts/index.ts'
import { moduleRegistry } from '../../app/modules.ts'
/** Minimal metadata lookup so any static registry or test fixture can be validated. */
export interface MetadataLookup { get(id: string): ModuleMetadata | undefined }
/** One module required by a widget, preset or workspace; independent of workspace schemas. */
export interface ModuleRequirement {
  id: string
  name?: string
  version?: string
  /** `dataType` or `dataType:instrument` for data modules, or an exact declared capability name. */
  capabilities?: readonly string[]
  acquisitionUrl?: string
}
/** Generic compatibility input accepted from presets, imports and workspaces. */
export interface CompatibilityRequirements { modules: readonly ModuleRequirement[] }
export type RequirementStatus =
  | 'compatible' | 'missing-module' | 'version-conflict' | 'missing-capability' | 'invalid-requirement'
export interface ModuleCheckResult {
  moduleId: string
  moduleName: string
  status: RequirementStatus
  reason: string
  installedVersion?: string
  requiredVersion?: string
  acquisitionUrl?: string
}
export interface CompatibilityReport {
  /** True only when every requirement is compatible. */
  compatible: boolean
  results: readonly ModuleCheckResult[]
  /** Non-compatible results only, in input order, for warnings. */
  issues: readonly ModuleCheckResult[]
}
export interface CompatibilityOptions {
  /** Optional acquisition links keyed by module ID; requirement-level links win. */
  acquisitionLinks?: Readonly<Record<string, string>>
}
interface ParsedVersion { major: number; minor: number; patch: number; prerelease: readonly string[] }
interface Comparator { op: '<' | '<=' | '>' | '>=' | '='; version: ParsedVersion }
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/
const COMPARATOR_PATTERN = /^(>=|<=|>|<|=|\^|~)?(.+)$/
function parseVersion(raw: string): ParsedVersion | null {
  const match = VERSION_PATTERN.exec(raw)
  if (!match) return null
  return {
    major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.') : [],
  }
}
function compareVersions(a: ParsedVersion, b: ParsedVersion): number {
  for (const key of ['major', 'minor', 'patch'] as const) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1
  }
  if (!a.prerelease.length || !b.prerelease.length) {
    return a.prerelease.length === b.prerelease.length ? 0 : a.prerelease.length ? -1 : 1
  }
  for (let i = 0; i < Math.max(a.prerelease.length, b.prerelease.length); i++) {
    const left = a.prerelease[i], right = b.prerelease[i]
    if (left === undefined) return -1
    if (right === undefined) return 1
    if (left === right) continue
    const ln = /^\d+$/.test(left), rn = /^\d+$/.test(right)
    if (ln && rn) return Number(left) < Number(right) ? -1 : 1
    if (ln !== rn) return ln ? -1 : 1
    return left < right ? -1 : 1
  }
  return 0
}
function upperBound(v: ParsedVersion, caret: boolean): ParsedVersion {
  if (!caret) return { major: v.major, minor: v.minor + 1, patch: 0, prerelease: [] }
  if (v.major > 0) return { major: v.major + 1, minor: 0, patch: 0, prerelease: [] }
  if (v.minor > 0) return { major: 0, minor: v.minor + 1, patch: 0, prerelease: [] }
  return { major: 0, minor: 0, patch: v.patch + 1, prerelease: [] }
}
function parseComparators(segment: string): Comparator[] | null {
  const source = segment.trim()
  if (!source) return null
  if (source === '*') return []
  const comparators: Comparator[] = []
  for (const token of source.replace(/(>=|<=|>|<|=|\^|~)\s+/g, '$1').split(/\s+/)) {
    if (token === '*') continue
    const match = COMPARATOR_PATTERN.exec(token)
    const version = match ? parseVersion(match[2]) : null
    if (!match || !version) return null
    const operator = (match[1] ?? '=') as '>=' | '<=' | '>' | '<' | '=' | '^' | '~'
    if (operator === '^' || operator === '~') {
      comparators.push({ op: '>=', version }, { op: '<', version: upperBound(version, operator === '^') })
    } else {
      comparators.push({ op: operator, version })
    }
  }
  return comparators
}
function matchesComparator(version: ParsedVersion, comparator: Comparator): boolean {
  const diff = compareVersions(version, comparator.version)
  return comparator.op === '<' ? diff < 0
    : comparator.op === '<=' ? diff <= 0
    : comparator.op === '>' ? diff > 0
    : comparator.op === '>=' ? diff >= 0
    : diff === 0
}
export type VersionCheck = 'satisfied' | 'not-satisfied' | 'invalid-constraint' | 'invalid-version'
/** Checks exact, `^`, `~`, comparison operators, whitespace AND and `||` OR; x-ranges are invalid. */
export function checkVersionConstraint(installed: string, constraint: string): VersionCheck {
  const version = parseVersion(installed)
  if (!version) return 'invalid-version'
  let satisfied = false
  for (const segment of constraint.split('||')) {
    const comparators = parseComparators(segment)
    if (!comparators) return 'invalid-constraint'
    if (comparators.every((comparator) => matchesComparator(version, comparator))) satisfied = true
  }
  return satisfied ? 'satisfied' : 'not-satisfied'
}
function declaredCapabilityKeys(metadata: ModuleMetadata): string[] {
  const keys: string[] = []
  const addDataCapability = (capability: { readonly dataType: string; readonly instruments: readonly string[] }): void => {
    keys.push(capability.dataType)
    for (const instrument of capability.instruments) keys.push(`${capability.dataType}:${instrument}`)
  }
  for (const capability of metadata.capabilities) {
    if (typeof capability === 'string') { keys.push(capability); continue }
    addDataCapability(capability)
  }
  if (metadata.type === 'connector') {
    for (const capability of metadata.extendedCapabilities ?? []) addDataCapability(capability)
  }
  return keys
}
function safeAcquisitionUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined
  const value = raw.trim()
  try {
    const protocol = new URL(value).protocol
    return protocol === 'https:' || protocol === 'http:' ? value : undefined
  } catch {
    return undefined
  }
}
function invalidRequirement(reason: string, moduleId = ''): ModuleCheckResult {
  return { moduleId, moduleName: moduleId || 'Unknown module', status: 'invalid-requirement', reason }
}
interface ResultBase { moduleId: string; moduleName: string; installedVersion?: string; acquisitionUrl?: string }
function result(base: ResultBase, status: RequirementStatus, reason: string, requiredVersion?: string): ModuleCheckResult {
  return { ...base, status, reason, requiredVersion }
}
function checkRequirement(
  requirement: unknown,
  registry: MetadataLookup,
  links: Readonly<Record<string, string>> | undefined,
  index: number,
): ModuleCheckResult {
  if (typeof requirement !== 'object' || requirement === null) {
    return invalidRequirement(`Requirement at index ${index} must be an object.`)
  }
  const candidate = requirement as Partial<ModuleRequirement>
  const moduleId = typeof candidate.id === 'string' ? candidate.id.trim() : ''
  if (!moduleId) return invalidRequirement(`Requirement at index ${index} is missing a module ID.`)
  const fallbackName = typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name.trim() : moduleId
  const acquisitionUrl = safeAcquisitionUrl(candidate.acquisitionUrl) ?? safeAcquisitionUrl(links?.[moduleId])
  const metadata = registry.get(moduleId)
  if (!metadata) {
    const reason = `Module "${fallbackName}" (${moduleId}) is not installed in the static registry.`
    return result({ moduleId, moduleName: fallbackName, acquisitionUrl }, 'missing-module', reason)
  }
  const moduleName = metadata.displayName || fallbackName
  const installedVersion = metadata.version
  const base = { moduleId, moduleName, installedVersion, acquisitionUrl }
  let requiredVersion: string | undefined
  if (candidate.version !== undefined) {
    if (typeof candidate.version !== 'string') {
      return result(base, 'invalid-requirement', `Module "${moduleName}" has a non-string version constraint.`)
    }
    requiredVersion = candidate.version
    const checked = checkVersionConstraint(installedVersion, candidate.version)
    if (checked === 'invalid-constraint') {
      return result(base, 'invalid-requirement', `Module "${moduleName}" has invalid version constraint "${candidate.version}".`)
    }
    if (checked === 'invalid-version') {
      return result(base, 'version-conflict', `Module "${moduleName}" installed version "${installedVersion}" is not valid semantic version (required ${candidate.version}).`, requiredVersion)
    }
    if (checked === 'not-satisfied') {
      return result(base, 'version-conflict', `Module "${moduleName}" installed ${installedVersion}, but requirement needs ${candidate.version}.`, requiredVersion)
    }
  }
  if (candidate.capabilities !== undefined) {
    if (!Array.isArray(candidate.capabilities) || candidate.capabilities.some((key) => typeof key !== 'string' || !key.trim())) {
      return result(base, 'invalid-requirement', `Module "${moduleName}" has an invalid capabilities requirement.`, requiredVersion)
    }
    const declared = declaredCapabilityKeys(metadata)
    const missing = candidate.capabilities.map((key) => key.trim()).filter((key) => !declared.includes(key))
    if (missing.length > 0) {
      return result(base, 'missing-capability', `Module "${moduleName}" lacks required capabilities: ${missing.join(', ')} (declares: ${declared.join(', ') || 'none'}).`, requiredVersion)
    }
  }
  const reason = requiredVersion
    ? `Module "${moduleName}" ${installedVersion} satisfies ${requiredVersion}.`
    : `Module "${moduleName}" ${installedVersion} is installed.`
  return result(base, 'compatible', reason, requiredVersion)
}
/**
 * Canonical Compatibility Validator: compares module IDs, version constraints and
 * capabilities against static registry metadata only; it never fetches, installs
 * or executes module code.
 */
export function validateCompatibility(
  input: CompatibilityRequirements,
  registry: MetadataLookup = moduleRegistry,
  options: CompatibilityOptions = {},
): CompatibilityReport {
  const modules = (input as CompatibilityRequirements | null | undefined)?.modules
  const results: ModuleCheckResult[] = Array.isArray(modules)
    ? modules.map((requirement, index) => checkRequirement(requirement, registry, options.acquisitionLinks, index))
    : [invalidRequirement('Compatibility requirements must provide a modules array.')]
  const issues = results.filter((entry) => entry.status !== 'compatible')
  return { compatible: issues.length === 0, results, issues }
}
