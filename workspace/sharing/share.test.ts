/** Deterministic sharing checks: `node workspace/sharing/share.test.ts` (Node 24 TypeScript type stripping). */
import { createModuleRegistry } from '../../app/registry.ts'
import { SCREEN_COUNT, createWorkspace, type JsonObject, type WidgetConfig, type Workspace } from '../core/model.ts'
import type { StoredContainer } from '../layoutStorage.ts'
import { readWorkspaceDrawings } from '../drawings/index.ts'
import { SHARE_FORMAT, SHARE_FORMAT_VERSION, WORKSPACE_PRESETS, ShareError, decodeShare, encodeShare, type ShareDecodeResult } from './index.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
function same(actual: unknown, expected: unknown): boolean {
  if (actual === expected) return true
  if (Array.isArray(actual) || Array.isArray(expected)) return Array.isArray(actual) && Array.isArray(expected) && actual.length === expected.length && actual.every((value, index) => same(value, expected[index]))
  if (typeof actual !== 'object' || actual === null || typeof expected !== 'object' || expected === null) return false
  const a = actual as Record<string, unknown>, b = expected as Record<string, unknown>; return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((key) => key in b && same(a[key], b[key]))
}
const sameAs = (actual: unknown, expected: unknown, message: string): void => check(same(actual, expected), `${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`)
function ok(result: ShareDecodeResult): Extract<ShareDecodeResult, { ok: true }>['share'] { if (!result.ok) throw new Error(`FAIL: decode returned error: ${result.error}`); checks += 1; return result.share }
const container: StoredContainer = { id: 'container-1', title: 'KPI Card', x: 4, y: 2, w: 12, h: 18 }
const widget: WidgetConfig = { containerId: 'container-1', toolId: 'kpi-card', connectorId: 'binance-usdm', dataType: 'trades', instrument: 'BTCUSDT',
  settings: { decimals: 2, nested: { showGrid: true }, list: ['BTCUSDT', 'ETHUSDT'] }, requiredModules: [{ id: 'kpi-card', version: '^0.1.0' }, { id: 'binance-usdm', version: '^0.1.0' }] }
const base = createWorkspace('workspace-share', 'Research')
const workspace: Workspace = { ...base, settings: { defaultTimeframe: '1h' }, screens: base.screens.map((screen, index) => index === 0 ? { ...screen, layout: { containers: [container], stackOrder: [container.id] }, widgets: [widget] } : screen) }
// Deterministic encode/decode round-trip for Workspace and single Widget.
const encodedWorkspace = encodeShare({ kind: 'workspace', workspace }); equal(encodedWorkspace.code, encodeShare({ kind: 'workspace', workspace }).code, 'workspace encoding is deterministic')
equal(encodedWorkspace.removed.length, 0, 'safe workspace removes nothing'); equal(JSON.stringify(JSON.parse(encodedWorkspace.code)), encodedWorkspace.code, 'share code is compact JSON')
const envelope = JSON.parse(encodedWorkspace.code) as Record<string, unknown>
equal(envelope.format, SHARE_FORMAT, 'share code carries format marker'); equal(envelope.formatVersion, SHARE_FORMAT_VERSION, 'share code carries share format version'); equal(envelope.kind, 'workspace', 'share code carries kind')
const decodedWorkspace = ok(decodeShare(encodedWorkspace.code)); equal(decodedWorkspace.kind, 'workspace', 'workspace share decodes as workspace'); equal(decodedWorkspace.widget, undefined, 'workspace share has no widget payload')
sameAs(decodedWorkspace.workspace, workspace, 'workspace round-trips Screens, layout, Widgets and settings')
equal(decodedWorkspace.canOpen, true, 'valid workspace validates via #76'); equal(decodedWorkspace.compatibility.compatible, true, 'workspace compatibility report passes'); equal(decodedWorkspace.migratedFrom, undefined, 'current share is not reported as migrated')
const encodedWidget = encodeShare({ kind: 'widget', container, widget }); equal(encodedWidget.code, encodeShare({ kind: 'widget', container, widget }).code, 'widget encoding is deterministic')
const decodedWidget = ok(decodeShare(encodedWidget.code)); equal(decodedWidget.kind, 'widget', 'widget share decodes as widget')
sameAs(decodedWidget.widget, { container, widget }, 'widget round-trips container placement, selection, settings and requirements')
equal(decodedWidget.canOpen, true, 'valid widget validates via #76'); sameAs(decodedWidget.compatibility.results.map((entry) => entry.status), ['compatible', 'compatible'], 'widget requirements checked through canonical validator')
// Strict sanitization: credentials, personal info, executable code, market payloads and wallets by default.
const dirty: JsonObject = { decimals: 2, apiKey: 'excluded-api-key-fixture', apiSecret: 'excluded-secret-fixture',
  nested: { accessToken: 'excluded-token-fixture', password: 'excluded-password', email: 'excluded@example.invalid', phone: '+15550100', userName: 'excluded-user', code: 'excluded-code', note: 'please run javascript:alert(1)', keep: 'safe' },
  trackedWallets: ['0x000000000000000000000000000000000000dEaD'], walletAddress: 'bc1qexampleexampleexampleexampleexample',
  market: { candles: ['excluded-market-payload'], klines: [1], trades: [1], ohlcv: [1], orderBook: { bids: [] }, series: [1, 2], prices: [1] },
  notes: ['safe', 'javascript:alert(1)', 'contact excluded@example.invalid', '0x1111111111111111111111111111111111111111', 'keep me'] }
const dirtyWorkspace: Workspace = { ...workspace, settings: dirty, screens: workspace.screens.map((screen, index) => index === 0 ? { ...screen, layout: { containers: [{ ...container, title: 'excluded@example.invalid' }], stackOrder: [container.id] }, widgets: [{ ...widget, settings: dirty }] } : screen) }
const dirtyExport = encodeShare({ kind: 'workspace', workspace: dirtyWorkspace })
for (const secret of ['excluded-api-key-fixture', 'excluded-secret-fixture', 'excluded-token-fixture', 'excluded-password', 'excluded@example.invalid', 'excluded-user', 'excluded-code', 'javascript:alert(1)', '0x000000000000000000000000000000000000dEaD', '0x1111111111111111111111111111111111111111', 'bc1qexampleexampleexampleexampleexample', 'excluded-market-payload']) check(!dirtyExport.code.includes(secret), `export omits sensitive value ${secret}`)
check(dirtyExport.removed.includes('workspace.settings.apiKey') && dirtyExport.removed.includes('workspace.settings.nested.email') && dirtyExport.removed.includes('workspace.settings.market') && dirtyExport.removed.includes('layout.container-1.title'), 'removed paths report sensitive fields and sanitized container title')
const dirtyDecoded = ok(decodeShare(dirtyExport.code)), cleanSettings = dirtyDecoded.workspace?.settings as JsonObject
equal(cleanSettings.decimals, 2, 'safe settings survive sanitization'); sameAs(cleanSettings.nested, { keep: 'safe' }, 'nested credentials, personal info and executable code are removed')
sameAs(cleanSettings.notes, ['safe', 'keep me'], 'array entries with executable, email or wallet values are removed')
check(!('apiKey' in cleanSettings) && !('trackedWallets' in cleanSettings) && !('walletAddress' in cleanSettings) && !('market' in cleanSettings), 'credential, wallet and market keys are removed')
equal(dirtyDecoded.workspace?.screens[0].layout.containers[0].title, 'Widget', 'container title was a personal value -> sanitized fallback'); check(!JSON.stringify(dirtyDecoded).includes('excluded-'), 'decoded sanitized share carries no sensitive fixtures')
const walletExport = encodeShare({ kind: 'workspace', workspace: dirtyWorkspace }, { includeWalletAddresses: true }), keepWallet = ok(decodeShare(walletExport.code, { includeWalletAddresses: true })).workspace?.settings as JsonObject
sameAs(keepWallet.trackedWallets, ['0x000000000000000000000000000000000000dEaD'], 'opt-in keeps tracked wallet addresses'); check(!walletExport.code.includes('excluded-api-key-fixture') && !walletExport.code.includes('excluded-token-fixture'), 'credentials stay excluded with wallet opt-in')
sameAs((ok(decodeShare(walletExport.code)).workspace?.settings ?? {}).trackedWallets, undefined, 'default import still omits tracked wallet addresses')
// Import-side sanitization and widget allowlist strip injected fields.
const injected = JSON.parse(encodedWidget.code) as { payload: { widget: Record<string, unknown> } }
injected.payload.widget.settings = { ...widget.settings, apiKey: 'injected-secret' }; injected.payload.widget.apiKey = 'widget-level-secret'
const injectedShare = ok(decodeShare(JSON.stringify(injected))); check(!('apiKey' in (injectedShare.widget?.widget.settings ?? {})) && !JSON.stringify(injectedShare).includes('injected-secret'), 'import sanitizes injected credentials')
check(!JSON.stringify(injectedShare).includes('widget-level-secret'), 'widget allowlist strips unknown widget fields')
// Drawing sanitization diagnostics expose only static indexed paths and never echo rejected identifiers.
const drawingRecord = { version: 1, id: 'safe-1', toolId: 'probe-drawing', points: [{ time: 1000, price: 100 }], settings: { keep: 'safe' }, visible: true, locked: false }; const drawingScopes = { version: 1, scopes: { 'chart-secret@example.invalid': [drawingRecord], 'chart-1': [{ ...drawingRecord, id: 'alice@example.invalid' }, { ...drawingRecord, id: 'owner-sk-0123456789abcdef' }, { ...drawingRecord, id: '0x1111111111111111111111111111111111111111' }, { ...drawingRecord, settings: { apiKey: 'drawing-api-key-fixture', keep: 'safe' } }] } }
const drawingSecrets = ['chart-secret@example.invalid', 'alice@example.invalid', 'owner-sk-0123456789abcdef', '0x1111111111111111111111111111111111111111', 'drawing-api-key-fixture']; const drawingWorkspace: Workspace = { ...workspace, settings: { ...workspace.settings, drawings: drawingScopes } }; const drawingExport = encodeShare({ kind: 'workspace', workspace: drawingWorkspace })
check(drawingExport.removed.length === 5 && drawingExport.removed.every((path) => /^workspace\.settings\.drawings\.scopes\[\d+\]/.test(path)), 'drawing export reports removed scopes, records and settings with static indexed paths')
for (const secret of drawingSecrets) check(!drawingExport.code.includes(secret) && !drawingExport.removed.some((path) => path.includes(secret)), `drawing export omits and never echoes ${secret}`)
const craftedDrawingShare = ok(decodeShare(JSON.stringify({ format: SHARE_FORMAT, formatVersion: SHARE_FORMAT_VERSION, kind: 'workspace', payload: { workspace: { ...workspace, settings: { ...workspace.settings, drawings: drawingScopes } } } })))
check(craftedDrawingShare.removed.length === 5 && craftedDrawingShare.removed.every((path) => /^workspace\.settings\.drawings\.scopes\[\d+\]/.test(path)), 'drawing import reports removed scopes, records and settings with static indexed paths')
for (const secret of drawingSecrets) check(!JSON.stringify(craftedDrawingShare).includes(secret), `drawing import never echoes ${secret}`)
sameAs(readWorkspaceDrawings(craftedDrawingShare.workspace as Workspace, 'chart-1'), [drawingRecord], 'drawing import retains the valid record with sanitized settings')
const nonObjectSettings: readonly unknown[] = ['abc', ['x'], 42, null]
for (const value of nonObjectSettings) { const badSettingsWorkspace = { ...workspace, settings: value } as unknown as Workspace; check((() => { try { encodeShare({ kind: 'workspace', workspace: badSettingsWorkspace }); return false } catch (error) { return error instanceof ShareError && error.message === 'Settings must be an object.' } })(), `workspace export rejects non-object settings ${JSON.stringify(value)}`); const badSettingsDecode = decodeShare(JSON.stringify({ format: SHARE_FORMAT, formatVersion: SHARE_FORMAT_VERSION, kind: 'workspace', payload: { workspace: badSettingsWorkspace } })); check(!badSettingsDecode.ok && badSettingsDecode.error === 'Settings must be an object.', `workspace import rejects non-object settings ${JSON.stringify(value)}`) }
const missingSettingsWorkspace = { ...workspace, settings: undefined } as unknown as Workspace; sameAs(ok(decodeShare(encodeShare({ kind: 'workspace', workspace: missingSettingsWorkspace }).code)).workspace?.settings, {}, 'missing workspace settings export defaults to empty settings'); sameAs(ok(decodeShare(JSON.stringify({ format: SHARE_FORMAT, formatVersion: SHARE_FORMAT_VERSION, kind: 'workspace', payload: { workspace: missingSettingsWorkspace } }))).workspace?.settings, {}, 'missing workspace settings import defaults to empty settings')
const badId = JSON.parse(encodedWidget.code) as { payload: { container: Record<string, unknown>; widget: Record<string, unknown> } }
badId.payload.widget.toolId = 'javascript:alert(1)'; check(!decodeShare(JSON.stringify(badId)).ok, 'rejects executable identifier')
badId.payload.widget.toolId = 'kpi-card'; badId.payload.container.id = 'user@example.invalid'; badId.payload.widget.containerId = 'user@example.invalid'; check(!decodeShare(JSON.stringify(badId)).ok, 'rejects personal identifier')
// Version migration: legacy v0 envelope and rejections.
const migratedWidget = ok(decodeShare(JSON.stringify({ format: SHARE_FORMAT, version: 0, kind: 'widget', widget })))
equal(migratedWidget.migratedFrom, 0, 'legacy widget share reports migrated version'); sameAs(migratedWidget.widget?.container, { id: 'container-1', title: 'kpi-card', x: 0, y: 0, w: 12, h: 18 }, 'legacy widget receives deterministic default Container placement')
sameAs(migratedWidget.widget?.widget, widget, 'legacy widget payload preserved')
const migratedWorkspace = ok(decodeShare(JSON.stringify({ format: SHARE_FORMAT, version: 0, kind: 'workspace', workspace })))
equal(migratedWorkspace.migratedFrom, 0, 'legacy workspace share reports migrated version'); sameAs(migratedWorkspace.workspace, workspace, 'legacy workspace payload preserved')
const invalidPayloads: readonly (readonly [string, string])[] = [
  ['', 'empty code'], ['{bad', 'non-JSON code'], [JSON.stringify({ format: 'other', formatVersion: 1 }), 'unknown format'],
  [JSON.stringify({ format: SHARE_FORMAT, formatVersion: 99, kind: 'workspace', payload: {} }), 'unsupported version'],
  [JSON.stringify({ format: SHARE_FORMAT, formatVersion: 1, kind: 'workspace', payload: { workspace: { ...workspace, screens: workspace.screens.slice(0, 8) } } }), 'workspace without nine Screens'],
  [JSON.stringify({ format: SHARE_FORMAT, formatVersion: 1, kind: 'widget', payload: { container, widget: { ...widget, containerId: 'missing' } } }), 'widget with orphaned containerId'],
  [JSON.stringify({ format: SHARE_FORMAT, formatVersion: 1, kind: 'widget', payload: { container, widget: { ...widget, requiredModules: null } } }), 'widget with invalid requiredModules'],
]
for (const [raw, label] of invalidPayloads) check(!decodeShare(raw).ok, `rejects ${label}`)
// Validation gating via canonical #76 validator (no duplicate implementation).
const registry = createModuleRegistry([{ id: 'tool-x', displayName: 'Tool X', type: 'tool', version: '1.0.0', author: 'test', capabilities: [{ dataType: 'trades', instruments: ['BTCUSDT'] }] }])
const missingWidget: WidgetConfig = { containerId: container.id, toolId: 'ghost-tool', connectorId: 'missing-connector', dataType: 'trades', instrument: 'BTCUSDT', settings: {}, requiredModules: [{ id: 'ghost-tool', version: '^1.0.0' }] }
const missingShare = ok(decodeShare(encodeShare({ kind: 'widget', container, widget: missingWidget }).code))
equal(missingShare.canOpen, false, 'missing modules block opening'); sameAs(missingShare.compatibility.issues.map((issue) => issue.moduleId), ['ghost-tool', 'missing-connector'], 'all referenced widget modules validated via #76'); equal(missingShare.compatibility.issues[0]?.status, 'missing-module', 'missing-module status comes from canonical validator')
const conflictShare = ok(decodeShare(encodeShare({ kind: 'widget', container, widget: { ...widget, requiredModules: [{ id: 'kpi-card', version: '^2.0.0' }, { id: 'binance-usdm', version: '^0.1.0' }] } }).code))
equal(conflictShare.canOpen, false, 'version conflict blocks opening'); equal(conflictShare.compatibility.issues[0]?.status, 'version-conflict', 'version-conflict status comes from canonical validator')
const customWidget: WidgetConfig = { containerId: container.id, toolId: 'tool-x', dataType: 'trades', instrument: 'BTCUSDT', settings: {}, requiredModules: [{ id: 'tool-x', version: '^1.0.0' }] }
const customShare = ok(decodeShare(encodeShare({ kind: 'widget', container, widget: customWidget }).code, { registry })); equal(customShare.canOpen, true, 'injected registry allows custom compatible module')
const capabilityShare = ok(decodeShare(encodeShare({ kind: 'widget', container, widget: { ...customWidget, instrument: 'ETHUSDT' } }).code, { registry }))
equal(capabilityShare.canOpen, false, 'unsupported data capability blocks opening'); equal(capabilityShare.compatibility.issues[0]?.status, 'missing-capability', 'capability status comes from canonical validator')
// Built-in Workspace presets are delivered through the same share format and validate via #76.
const blankPreset = WORKSPACE_PRESETS.find((preset) => preset.id === 'blank'), starterPreset = WORKSPACE_PRESETS.find((preset) => preset.id === 'starter'); check(blankPreset && starterPreset && WORKSPACE_PRESETS.length === 2, 'built-in presets are exposed')
const presetEnvelope = JSON.parse(starterPreset.shareCode) as Record<string, unknown>
equal(presetEnvelope.format, SHARE_FORMAT, 'preset uses share format'); equal(presetEnvelope.formatVersion, SHARE_FORMAT_VERSION, 'preset uses current share format version'); equal((presetEnvelope.payload as { workspace: Workspace }).workspace.screens.length, SCREEN_COUNT, 'preset carries nine Screens')
const blankDecoded = ok(decodeShare(blankPreset.shareCode)), starterDecoded = ok(decodeShare(starterPreset.shareCode))
equal(blankDecoded.workspace?.screens.flatMap((screen) => screen.widgets).length, 0, 'blank preset has no widgets'); equal(starterDecoded.workspace?.screens[0].widgets.length, 1, 'starter preset delivers a widget on Screen 1')
check(blankDecoded.canOpen && starterDecoded.canOpen, 'presets pass #76 validation before open'); check(starterPreset.shareCode === encodeShare({ kind: 'workspace', workspace: starterDecoded.workspace as Workspace }).code, 'preset codes re-encode deterministically')
console.log(`PASS: sharing checks (${checks} assertions)`)
