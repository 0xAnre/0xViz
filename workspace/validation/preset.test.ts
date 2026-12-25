/**
 * Deterministic preset/catalog compatibility integration checks over the canonical
 * #76 validator, including the docs/extensions widget template example:
 * `node workspace/validation/preset.test.ts`.
 */
import { moduleRegistry } from '../../app/modules.ts'
import { createModuleRegistry } from '../../app/registry.ts'
import type { DrawingToolMetadata, IndicatorMetadata } from '../../contracts/index.ts'
import widgetTemplate from '../../docs/extensions/templates/widget-config.json' with { type: 'json' }
import { listCatalog } from '../../ui/catalog/catalog.ts'
import { createWorkspace, planWorkspaceRestore, type WidgetConfig } from '../core/index.ts'
import type { StoredLayout } from '../layoutStorage.ts'
import {
  createCatalogLookup, validatePresetAgainstCatalog, validatePresetCompatibility, validateWidgetRequirements,
} from './preset.ts'
import { COMPATIBILITY_STATUS_LABELS, summarizeCompatibilityReport } from './report.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const equal = (actual: unknown, expected: unknown, message: string): void =>
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const snapshot = (value: unknown): string => JSON.stringify(value)
const link = 'https://example.com/modules/volume-profile'

const template = widgetTemplate as WidgetConfig
const compatible: WidgetConfig = { ...template, containerId: 'container-1', settings: { decimals: 2 } }
const missing: WidgetConfig = {
  containerId: 'container-2', toolId: 'volume-profile', settings: { preserve: true },
  requiredModules: [{ id: 'volume-profile', version: '^0.1.0' }],
}
const conflict: WidgetConfig = {
  containerId: 'container-3', toolId: 'kpi-card', settings: { keep: 'conflict' },
  requiredModules: [{ id: 'kpi-card', version: '^0.2.0' }],
}
const acquisitionLinks = { 'volume-profile': link }

equal(COMPATIBILITY_STATUS_LABELS.compatible, 'Compatible', 'shared label covers compatible')
equal(COMPATIBILITY_STATUS_LABELS['missing-module'], 'Missing Module', 'shared label covers missing module')
equal(COMPATIBILITY_STATUS_LABELS['version-conflict'], 'Version Conflict', 'shared label covers version conflict')

const templateReport = validateWidgetRequirements(template)
equal(templateReport.compatible, true, 'docs widget template requirements validate as compatible')
equal(templateReport.results.length, 2, 'docs template has two module requirements')
check(templateReport.results.every((result) => result.status === 'compatible'), 'each template requirement is compatible')
equal(summarizeCompatibilityReport(templateReport), 'Compatible: 2 requirements satisfied.', 'compatible summary')
equal(
  summarizeCompatibilityReport(validateWidgetRequirements({ requiredModules: template.requiredModules })),
  'Compatible: 2 requirements satisfied.',
  'plain preset object without Container validates identically',
)

const missingReport = validateWidgetRequirements({
  containerId: 'container-2',
  requiredModules: [{ id: 'volume-profile', name: 'Volume Profile', version: '^0.1.0' }],
}, moduleRegistry, { acquisitionLinks })
equal(missingReport.compatible, false, 'missing module is incompatible')
equal(missingReport.issues[0]?.status, 'missing-module', 'missing module status')
equal(missingReport.issues[0]?.moduleName, 'Volume Profile', 'missing module keeps requirement name')
equal(missingReport.issues[0]?.acquisitionUrl, link, 'missing module keeps acquisition link')
check(missingReport.issues[0]?.reason.includes('not installed'), 'missing module reason explains absence')
equal(summarizeCompatibilityReport(missingReport), '1 requirement incompatible (Missing Module: Volume Profile).', 'missing summary')

const conflictReport = validateWidgetRequirements(conflict)
equal(conflictReport.compatible, false, 'version conflict is incompatible')
equal(conflictReport.issues[0]?.status, 'version-conflict', 'version conflict status')
equal(conflictReport.issues[0]?.installedVersion, '0.1.0', 'version conflict reports installed version')
equal(conflictReport.issues[0]?.requiredVersion, '^0.2.0', 'version conflict reports required constraint')
check(
  conflictReport.issues[0]?.reason.includes('installed 0.1.0') && conflictReport.issues[0]?.reason.includes('^0.2.0'),
  'version conflict reason names installed and required versions',
)
equal(summarizeCompatibilityReport(conflictReport), '1 requirement incompatible (Version Conflict: KPI Card).', 'conflict summary')

const widgets: readonly WidgetConfig[] = [compatible, missing, conflict]
const widgetsBefore = snapshot(widgets)
const presetReport = validatePresetCompatibility(widgets, moduleRegistry, { acquisitionLinks })
equal(presetReport.compatible, false, 'preset with dependent widgets is incompatible')
equal(presetReport.widgets.length, 3, 'preset report keeps every widget result in order')
equal(presetReport.widgets[0]?.widget, compatible, 'original widget reference is preserved')
equal(presetReport.widgets[0]?.report.compatible, true, 'compatible widget report is compatible')
equal(presetReport.dependentWidgets.length, 2, 'only dependent widgets are flagged')
equal(
  presetReport.dependentWidgets.map((entry) => entry.report.issues[0]?.status).join(','),
  'missing-module,version-conflict', 'dependent widgets keep preset order and statuses',
)
equal(presetReport.affectedContainerIds.join(','), 'container-2,container-3', 'affected container IDs are dependent only')
equal(
  presetReport.dependentWidgets[0]?.report.issues[0]?.acquisitionUrl, link, 'preset options pass acquisition links',
)
equal(snapshot(widgets), widgetsBefore, 'preset validation leaves widgets, settings and requirements unchanged')

const layout: StoredLayout = {
  containers: widgets.map((widget, index) => ({ id: widget.containerId, title: widget.containerId, x: index * 12, y: 0, w: 12, h: 18 })),
  stackOrder: widgets.map((widget) => widget.containerId),
}
const base = createWorkspace('workspace-preset', 'Preset')
const presetWorkspace = {
  ...base,
  screens: base.screens.map((screen, index) => index === 0 ? { ...screen, layout, widgets } : screen),
}
const workspaceBefore = snapshot(presetWorkspace)
const plan = planWorkspaceRestore(
  presetWorkspace,
  (candidate) => validateWidgetRequirements(candidate, moduleRegistry, { acquisitionLinks }).compatible,
)
equal(plan.steps.filter((step) => step.kind === 'restore-layout').length, 9, 'restore plan keeps all nine Screen layouts')
const settingsStep = plan.steps.find((step) => step.kind === 'restore-settings')
check(
  settingsStep?.kind === 'restore-settings' && settingsStep.widgets.length === 3,
  'incompatible widgets keep preserved settings in the restore plan',
)
equal(
  plan.steps.flatMap((step) => step.kind === 'resubscribe-widget' ? [step.widget.containerId] : []).join(','),
  'container-1', 'only compatible widget is resubscribed',
)
equal(snapshot(presetWorkspace), workspaceBefore, 'restore plan preserves widget configuration and placement')

const entries = listCatalog(moduleRegistry)
const catalogReport = validatePresetAgainstCatalog(widgets, entries, { acquisitionLinks })
equal(snapshot(catalogReport), snapshot(presetReport), 'catalog-facing validation matches registry results')
const indicator: IndicatorMetadata = {
  id: 'example-indicator', displayName: 'Example Indicator', type: 'indicator', version: '1.0.0', author: 'test',
  capabilities: ['candles-input'],
}
const drawing: DrawingToolMetadata = {
  id: 'example-drawing-tool', displayName: 'Example Drawing Tool', type: 'drawing-tool', version: '0.1.0',
  author: 'test', capabilities: ['example-drawing'],
}
const customEntries = listCatalog(createModuleRegistry([indicator, drawing]))
const customReport = validatePresetAgainstCatalog([
  {
    containerId: 'container-4',
    requiredModules: [
      { id: 'example-indicator', version: '^1.0.0', capabilities: ['candles-input'] },
      { id: 'example-drawing-tool', version: '~0.1.0', capabilities: ['example-drawing'] },
      { id: 'example-tool', version: '0.1.0' },
    ],
  },
], customEntries, { acquisitionLinks: { 'example-tool': 'https://example.com/modules/example-tool' } })
equal(customReport.compatible, false, 'catalog missing module is incompatible')
equal(
  customReport.dependentWidgets[0]?.report.results.map((result) => result.status).join(','),
  'compatible,compatible,missing-module', 'catalog data and text capabilities validate installed modules',
)
equal(
  customReport.dependentWidgets[0]?.report.issues[0]?.acquisitionUrl,
  'https://example.com/modules/example-tool', 'catalog validation passes acquisition links',
)
let duplicateMessage = ''
try {
  createCatalogLookup([entries[0], entries[0]])
} catch (error) {
  duplicateMessage = error instanceof Error ? error.message : String(error)
}
check(duplicateMessage.includes('Duplicate module ID'), 'catalog lookup rejects duplicate installed module IDs')

const nullWidget = validateWidgetRequirements(null as never)
equal(nullWidget.compatible, false, 'null preset widget is incompatible')
equal(nullWidget.issues[0]?.status, 'invalid-requirement', 'null preset widget reports invalid requirement')
equal(
  validateWidgetRequirements({ requiredModules: 'not-an-array' } as never).issues[0]?.status,
  'invalid-requirement', 'non-array requiredModules is handled safely',
)
equal(
  validateWidgetRequirements({ requiredModules: [{ name: 'No ID' }] } as never).issues[0]?.status,
  'invalid-requirement', 'requirement without ID is handled safely',
)
const malformedPreset = validatePresetCompatibility([{ requiredModules: [{ name: 'No ID' }] }] as never)
equal(malformedPreset.compatible, false, 'malformed preset requirements are safely incompatible')
equal(
  malformedPreset.dependentWidgets[0]?.report.issues[0]?.status,
  'invalid-requirement', 'malformed requirement appears in dependent widget result',
)
equal(validatePresetCompatibility(null as never).compatible, false, 'non-array preset input is safely incompatible')

console.log(`PASS: preset compatibility checks (${checks} assertions)`)
