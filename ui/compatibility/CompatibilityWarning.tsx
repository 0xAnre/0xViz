import { TriangleAlertIcon } from 'lucide-react'
import { COMPATIBILITY_STATUS_LABELS, summarizeCompatibilityReport } from '@/workspace/validation/report'
import type { CompatibilityReport, ModuleCheckResult } from '@/workspace/validation/validator'
export interface CompatibilityWarningProps {
  report: CompatibilityReport
}
function IssueDetail({ issue }: { issue: ModuleCheckResult }) {
  return (
    <li data-compatibility-status={issue.status} className="min-w-0">
      <span className="font-semibold text-destructive">{COMPATIBILITY_STATUS_LABELS[issue.status]}: {issue.moduleName}</span>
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
  const summary = summarizeCompatibilityReport(report)
  return (
    <div role="status" data-compatibility-warning="" data-compatibility-summary={summary} className="mb-1.5 flex gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-2 text-xs/relaxed">
      <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        <p className="font-medium text-destructive">{summary}</p>
        <ul className="min-w-0 space-y-1">
          {report.issues.map((issue, index) => <IssueDetail key={`${issue.moduleId}-${issue.status}-${index}`} issue={issue} />)}
        </ul>
      </div>
    </div>
  )
}
