import { TriangleAlertIcon } from 'lucide-react'
import type { CompatibilityReport, ModuleCheckResult } from '@/workspace/validation/validator'
const STATUS_LABELS: Record<ModuleCheckResult['status'], string> = {
  compatible: 'Compatible', 'missing-module': 'Missing Module', 'version-conflict': 'Version Conflict',
  'missing-capability': 'Missing Capability', 'invalid-requirement': 'Invalid Requirement',
}
export interface CompatibilityWarningProps {
  report: CompatibilityReport
}
function IssueDetail({ issue }: { issue: ModuleCheckResult }) {
  return (
    <li data-compatibility-status={issue.status} className="min-w-0">
      <span className="font-semibold text-destructive">{STATUS_LABELS[issue.status]}: {issue.moduleName}</span>
      <span className="block break-words text-muted-foreground">{issue.reason}</span>
      {issue.acquisitionUrl && (
        <a href={issue.acquisitionUrl} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2 hover:text-foreground">Acquisition link</a>
      )}
    </li>
  )
}
/** Non-blocking warning for affected widgets; renders nothing when compatible. */
export function CompatibilityWarning({ report }: CompatibilityWarningProps) {
  if (report.compatible || report.issues.length === 0) return null
  return (
    <div role="status" data-compatibility-warning="" className="mb-1.5 flex gap-1.5 rounded-md bg-muted p-1.5 text-xs ring-1 ring-destructive/40">
      <TriangleAlertIcon className="mt-0.5 size-3 shrink-0 text-destructive" aria-hidden="true" />
      <ul className="min-w-0 space-y-1">
        {report.issues.map((issue, index) => <IssueDetail key={`${issue.moduleId}-${issue.status}-${index}`} issue={issue} />)}
      </ul>
    </div>
  )
}
