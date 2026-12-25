import type { CompatibilityReport, RequirementStatus } from './validator.ts'

/** Human-readable labels for canonical validator statuses; shared by UI and text reports. */
export const COMPATIBILITY_STATUS_LABELS: Record<RequirementStatus, string> = {
  compatible: 'Compatible',
  'missing-module': 'Missing Module',
  'version-conflict': 'Version Conflict',
  'missing-capability': 'Missing Capability',
  'invalid-requirement': 'Invalid Requirement',
}

/**
 * Deterministic one-line report summary derived from a canonical CompatibilityReport.
 * Status decisions stay in validator.ts; this only formats existing results.
 */
export function summarizeCompatibilityReport(report: CompatibilityReport): string {
  const total = report.results.length
  const requirement = total === 1 ? 'requirement' : 'requirements'
  if (report.compatible) return `Compatible: ${total} ${requirement} satisfied.`
  const details = report.issues
    .map((issue) => `${COMPATIBILITY_STATUS_LABELS[issue.status]}: ${issue.moduleName}`)
    .join('; ')
  const count = report.issues.length === total ? `${total}` : `${report.issues.length} of ${total}`
  return `${count} ${requirement} incompatible (${details}).`
}
