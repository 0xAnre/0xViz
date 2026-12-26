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
// Release-blocking sanitizer/privacy regression coverage (#55 review record / reopened #77).
const withSettings = (settings: JsonObject): Workspace => ({ ...workspace, settings, screens: workspace.screens.map((screen, index) => index === 0 ? { ...screen, widgets: [{ ...widget, settings }] } : screen) })
// Event-handler keys (case-insensitive) and free-text handler attributes are rejected; harmless prose remains.
const handlerKeys = ['oninput', 'onkeydown', 'onchange', 'onmouseenter', 'onerror', 'onpointerdown', 'onfocus', 'onblur', 'onsubmit', 'ONInput']
const handlerSettings: JsonObject = { keep: 'safe', safeNote: 'turn on lights', ...Object.fromEntries(handlerKeys.map((key, index) => [key, `handler-fixture-${index}`])), note: 'oninput=alert(1)', note2: 'please use onkeydown=doThing()' }
const handlerExport = encodeShare({ kind: 'workspace', workspace: withSettings(handlerSettings) })
for (const key of ['oninput', 'onkeydown', 'onchange', 'onmouseenter', 'onerror', 'onpointerdown']) check(handlerExport.removed.includes(`workspace.settings.${key}`) && handlerExport.removed.includes(`widgets.container-1.settings.${key}`), `event-handler key ${key} is removed and reported`)
check(handlerExport.removed.includes('workspace.settings.note') && handlerExport.removed.includes('workspace.settings.note2'), 'free-text on...= handler attributes are removed')
check(!handlerExport.code.includes('handler-fixture-') && !handlerExport.code.includes('oninput=alert(1)') && !handlerExport.code.includes('onkeydown=doThing'), 'event-handler fixtures are omitted from export')
const handlerDecoded = ok(decodeShare(handlerExport.code)); sameAs(handlerDecoded.workspace?.settings, { keep: 'safe', safeNote: 'turn on lights' }, 'safe prose mentioning on survives event-handler sanitization')
// Executable JS/function bodies and script keys under otherwise safe keys are rejected.
const codeSettings: JsonObject = { keep: 'safe', description: 'safe description', safeProse: 'Use price function optionally', safeArray: ['keep', 'safe'],
  functionBody: 'function(){ alert(1) }', arrow: '() => 1', declaration: 'const x = 1; alert(x)', returnBody: 'return document.cookie;', windowAccess: 'window.location="x"',
  htmlPayload: '<iframe src=x>', jsScheme: 'javascript:alert(1)', newFunction: 'new Function("return 1")', assignment: 'x = 1; y = 2',
  evalCall: 'eval("1+1")', timeoutCall: 'setTimeout(run, 1)', alertCall: 'alert(1)', fetchCall: 'fetch("/api")', documentAccess: 'document.cookie', returnLiteral: 'return 1', throwBody: 'throw new Error("x")',
  scripts: ['alert(1)'], inlineScript: 'alert(2)', scriptTag: 'x', userScript: 'y', script: 'alert(3)' }
const codeExport = encodeShare({ kind: 'workspace', workspace: withSettings(codeSettings) })
for (const value of ['function(){', '=>', 'const x = 1', 'document.cookie', 'window.location', '<iframe', 'javascript:alert(1)', 'new Function', 'x = 1', 'eval(', 'setTimeout(', 'alert(1)', 'fetch(', 'return 1', 'throw new Error'])
  check(!codeExport.code.includes(value), `export omits executable fixture ${value}`)
for (const key of ['functionBody', 'arrow', 'declaration', 'returnBody', 'windowAccess', 'htmlPayload', 'jsScheme', 'newFunction', 'assignment', 'evalCall', 'timeoutCall', 'alertCall', 'fetchCall', 'documentAccess', 'returnLiteral', 'throwBody'])
  check(codeExport.removed.includes(`workspace.settings.${key}`) && codeExport.removed.includes(`widgets.container-1.settings.${key}`), `executable value under safe key ${key} is removed and reported`)
for (const key of ['scripts', 'inlineScript', 'scriptTag', 'userScript', 'script']) check(codeExport.removed.includes(`workspace.settings.${key}`), `executable key ${key} is removed and reported`)
const codeDecoded = ok(decodeShare(codeExport.code))
sameAs(codeDecoded.workspace?.settings, { keep: 'safe', description: 'safe description', safeProse: 'Use price function optionally', safeArray: ['keep', 'safe'] }, 'safe strings and non-script keys survive executable sanitization')
sameAs(codeDecoded.workspace?.screens[0].widgets[0].settings, { keep: 'safe', description: 'safe description', safeProse: 'Use price function optionally', safeArray: ['keep', 'safe'] }, 'widget-side executable sanitization matches workspace sanitization')
// Personal name/phone/street and credential/password free-text values are rejected; safe prose survives.
const personalSettings: JsonObject = { keep: 'safe', safeProse: 'price above 100', safeTitle: 'Blank Workspace', safeName: 'Research', safeTitle2: 'Widget Library',
  safeValue: 'Moving Average (20)', safeMarketLabel: 'Order Book Depth', safeCodeProse: 'Use price function optionally',
  noteName: 'contact John Doe', noteName2: 'Alice Smith', notePhone: 'call +15550100', notePhone2: '555-0100', noteStreet: '123 Main Street', noteStreet2: '742 Evergreen Terrace',
  noteCredential: 'password=hunter2', noteCredential2: 'apiKey=sk-test-secret-value', noteCredential3: 'access_token=abcd1234efgh', noteToken: 'token=abcd1234efgh', noteBearer: 'bearer ABCDEFGHIJKLMNOP', noteGithub: 'ghp_abcdefghijklmnop', noteSecret: 'secret: topsecretvalue' }
const personalExport = encodeShare({ kind: 'workspace', workspace: withSettings(personalSettings) })
for (const secret of ['John Doe', 'Alice Smith', '+15550100', '555-0100', '123 Main Street', '742 Evergreen Terrace', 'hunter2', 'sk-test-secret-value', 'abcd1234efgh', 'ABCDEFGHIJKLMNOP', 'ghp_abcdefghijklmnop', 'topsecretvalue'])
  check(!personalExport.code.includes(secret), `export omits personal/secret fixture ${secret}`)
for (const key of ['noteName', 'noteName2', 'notePhone', 'notePhone2', 'noteStreet', 'noteStreet2', 'noteCredential', 'noteCredential2', 'noteCredential3', 'noteToken', 'noteBearer', 'noteGithub', 'noteSecret'])
  check(personalExport.removed.includes(`workspace.settings.${key}`), `personal/secret fixture ${key} is removed and reported`)
const personalDecoded = ok(decodeShare(personalExport.code))
sameAs(personalDecoded.workspace?.settings, { keep: 'safe', safeProse: 'price above 100', safeTitle: 'Blank Workspace', safeName: 'Research', safeTitle2: 'Widget Library', safeValue: 'Moving Average (20)', safeMarketLabel: 'Order Book Depth', safeCodeProse: 'Use price function optionally' }, 'safe personal-adjacent prose survives sanitization')
const personalOptIn = encodeShare({ kind: 'workspace', workspace: withSettings(personalSettings) }, { includeWalletAddresses: true })
for (const secret of ['hunter2', 'topsecretvalue', 'sk-test-secret-value', 'ghp_abcdefghijklmnop']) check(!personalOptIn.code.includes(secret), `credentials/password text never survives wallet opt-in (${secret})`)
// Wallet/address coverage: case-insensitive/wider forms, Solana base58, ENS, legacy formats, free-text values and credential keys.
const walletSettings: JsonObject = { keep: 'safe', safeText: 'Wallet settings', safeCount: 2,
  note0X: '0X1111111111111111111111111111111111111111', noteBech32: 'BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7K',
  noteSolana: 'So11111111111111111111111111111111111111112', noteSolana2: '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T',
  noteEns: 'alice.eth', noteEns2: 'trader.base.eth', noteLegacy: '1BoatSLRHtKNngkdXEeobR76b53LETtpyT', noteEmbedded: 'send to 0X1111111111111111111111111111111111111111 now',
  sshKey: 'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQ fixture', authHeader: 'Bearer fixture-token-value', pubkey: 'pubkey-fixture-value', publicKey: 'public-key-fixture-value', wallet: 'wallet-fixture-value', address: 'address-fixture-value' }
const walletFixtures = ['0X1111111111111111111111111111111111111111', 'BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7K', 'So11111111111111111111111111111111111111112', '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T', 'alice.eth', 'trader.base.eth', '1BoatSLRHtKNngkdXEeobR76b53LETtpyT', 'ssh-rsa', 'Bearer fixture-token-value', 'pubkey-fixture-value', 'public-key-fixture-value']
const walletSanitized = encodeShare({ kind: 'workspace', workspace: withSettings(walletSettings) })
for (const fixture of walletFixtures) check(!walletSanitized.code.includes(fixture), `wallet/address/credential fixture ${fixture} is omitted by default`)
for (const key of ['note0X', 'noteBech32', 'noteSolana', 'noteSolana2', 'noteEns', 'noteEns2', 'noteLegacy', 'noteEmbedded', 'sshKey', 'authHeader', 'pubkey', 'publicKey', 'wallet', 'address'])
  check(walletSanitized.removed.includes(`workspace.settings.${key}`), `wallet/credential key ${key} is removed and reported`)
const walletSanitizedDecoded = ok(decodeShare(walletSanitized.code)); sameAs(walletSanitizedDecoded.workspace?.settings, { keep: 'safe', safeText: 'Wallet settings', safeCount: 2 }, 'safe non-wallet settings survive address sanitization')
const walletOptIn = encodeShare({ kind: 'workspace', workspace: withSettings(walletSettings) }, { includeWalletAddresses: true })
for (const address of ['0X1111111111111111111111111111111111111111', 'BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7K', 'So11111111111111111111111111111111111111112', '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T', 'alice.eth', 'trader.base.eth', '1BoatSLRHtKNngkdXEeobR76b53LETtpyT']) check(walletOptIn.code.includes(address), `explicit wallet opt-in preserves address ${address}`)
const walletOptInDecoded = ok(decodeShare(walletOptIn.code, { includeWalletAddresses: true })).workspace?.settings as JsonObject
for (const key of ['note0X', 'noteBech32', 'noteSolana', 'noteSolana2', 'noteEns', 'noteEns2', 'noteLegacy', 'noteEmbedded']) check(typeof walletOptInDecoded[key] === 'string', `explicit opt-in imports address ${key}`)
for (const fixture of ['ssh-rsa', 'Bearer fixture-token-value', 'pubkey-fixture-value', 'public-key-fixture-value']) check(!walletOptIn.code.includes(fixture), `credential key value ${fixture} stays excluded with wallet opt-in`)
const walletDefaultFromOptIn = ok(decodeShare(walletOptIn.code)).workspace?.settings as JsonObject
for (const key of ['note0X', 'noteBech32', 'noteSolana', 'noteSolana2', 'noteEns', 'noteEns2', 'noteLegacy', 'noteEmbedded']) equal(walletDefaultFromOptIn[key], undefined, `default import still omits opted-in address ${key}`)
// Custom-key market payloads are rejected structurally; safe arrays and objects remain.
const marketSettings: JsonObject = { keep: 'safe', safeText: 'keep me', safeList: [1, 2], safeObjects: [{ label: 'x', enabled: true }], safePeriods: [5, 10, 20, 50, 100, 200],
  data: [{ time: 1700000000000, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }], custom: [[1700000000000, 1, 2, 0.5, 1.5, 10]],
  blob: { bids: [[1, 2]], asks: [[2, 3]] }, customTrades: [{ price: 100, qty: 2, time: 1700000000 }], customOrderBook: { bids: [[100, 1]], asks: [[101, 1]] } }
const marketSanitized = encodeShare({ kind: 'workspace', workspace: withSettings(marketSettings) })
for (const key of ['data', 'custom', 'blob', 'customTrades', 'customOrderBook']) check(marketSanitized.removed.includes(`workspace.settings.${key}`), `custom-key market payload ${key} is removed and reported`)
check(!marketSanitized.code.includes('1700000000000') && !marketSanitized.code.includes('0.5'), 'custom-key market payload values are omitted')
const marketDecoded = ok(decodeShare(marketSanitized.code)); sameAs(marketDecoded.workspace?.settings, { keep: 'safe', safeText: 'keep me', safeList: [1, 2], safeObjects: [{ label: 'x', enabled: true }], safePeriods: [5, 10, 20, 50, 100, 200] }, 'safe arrays/objects survive market-payload sanitization')
// Removed-field accounting: allowlist-stripped fields, payload extras and layout normalization are reported with deterministic non-leaking paths.
const accountingWorkspace = {
  ...workspace, extraField: 'dropped-workspace-value', name: 'Alice Smith',
  screens: workspace.screens.map((screen, screenIndex) => screenIndex !== 0 ? screen : {
    ...screen, extraScreen: 'dropped-screen-value',
    layout: { ...screen.layout, extraLayout: 'dropped-layout-value', containers: [{ ...container, extraContainer: 'dropped-container-value' }] },
    widgets: [{ ...widget, extraWidget: 'dropped-widget-value', requiredModules: widget.requiredModules.map((module, index) => index === 0 ? { ...module, acquisitionUrl: 'https://example.invalid/acq' } : module) }],
  }),
} as unknown as Workspace
const accountingExport = encodeShare({ kind: 'workspace', workspace: accountingWorkspace })
for (const path of ['workspace.extraField', 'workspace.name', 'screens[0].extraScreen', 'screens[0].layout.extraLayout', 'layout.container-1.extraContainer', 'widgets.container-1.extraWidget', 'widgets.container-1.requiredModules[0].acquisitionUrl'])
  check(accountingExport.removed.includes(path), `removed accounting reports ${path}`)
check(!accountingExport.code.includes('dropped-') && !accountingExport.code.includes('Alice Smith') && !accountingExport.code.includes('example.invalid'), 'allowlist-stripped values and personal workspace name do not leak')
sameAs(encodeShare({ kind: 'workspace', workspace: accountingWorkspace }).removed, accountingExport.removed, 'removed paths are deterministic across exports')
const accountingRaw = JSON.stringify({ format: SHARE_FORMAT, formatVersion: SHARE_FORMAT_VERSION, kind: 'workspace', payload: { workspace: accountingWorkspace, extraPayload: 'dropped-payload-value' } })
const accountingImport = ok(decodeShare(accountingRaw))
for (const path of ['payload.extraPayload', 'workspace.extraField', 'workspace.name', 'screens[0].extraScreen', 'screens[0].layout.extraLayout', 'layout.container-1.extraContainer', 'widgets.container-1.extraWidget', 'widgets.container-1.requiredModules[0].acquisitionUrl'])
  check(accountingImport.removed.includes(path), `import removed accounting reports ${path}`)
sameAs(accountingImport.removed, ok(decodeShare(accountingRaw)).removed, 'import removed paths are deterministic')
for (const path of accountingImport.removed) check(!path.includes('Alice Smith') && !path.includes('example.invalid') && !path.includes('dropped-'), 'removed paths never leak stripped values')
equal(accountingImport.workspace?.name, 'Workspace', 'personal workspace name falls back to Workspace')
// Widget-share allowlist/payload accounting and widget container x-clamp reporting.
const extraWidgetExport = encodeShare({ kind: 'widget', container: { ...container, extraContainer: 'dropped-container-value' } as StoredContainer,
  widget: { ...widget, extraWidget: 'dropped-widget-value', requiredModules: [{ ...widget.requiredModules[0], acquisitionUrl: 'https://example.invalid/acq' }, widget.requiredModules[1]] } as unknown as WidgetConfig })
for (const path of ['container.extraContainer', 'widget.extraWidget', 'widget.requiredModules[0].acquisitionUrl']) check(extraWidgetExport.removed.includes(path), `widget export removed accounting reports ${path}`)
check(!extraWidgetExport.code.includes('dropped-') && !extraWidgetExport.code.includes('example.invalid'), 'widget allowlist-stripped values do not leak')
const rawWidgetShare = JSON.parse(extraWidgetExport.code) as { payload: Record<string, unknown> }
rawWidgetShare.payload.extraPayload = 'dropped-widget-payload-value'
;(rawWidgetShare.payload.container as Record<string, unknown>).extraContainer = 'dropped-container-value'
const rawWidgetBody = rawWidgetShare.payload.widget as Record<string, unknown> & { requiredModules: Record<string, unknown>[] }
rawWidgetBody.extraWidget = 'dropped-widget-value'; rawWidgetBody.requiredModules[0].acquisitionUrl = 'https://example.invalid/acq'
const extraWidgetImport = ok(decodeShare(JSON.stringify(rawWidgetShare)))
for (const path of ['payload.extraPayload', 'container.extraContainer', 'widget.extraWidget', 'widget.requiredModules[0].acquisitionUrl']) check(extraWidgetImport.removed.includes(path), `widget import removed accounting reports ${path}`)
const clampedWidgetShare = encodeShare({ kind: 'widget', container: { ...container, x: 30 } as StoredContainer, widget })
check(clampedWidgetShare.removed.includes('container.x'), 'widget container x-clamp is reported')
equal(ok(decodeShare(clampedWidgetShare.code)).widget?.container.x, 24, 'widget container x-clamps to the 36-column grid limit')
// Workspace layout normalization reporting: duplicate containers, stackOrder filtering and x-clamp.
const normalizationWorkspace: Workspace = { ...workspace, screens: workspace.screens.map((screen, index) => index === 0 ? { ...screen,
  layout: { containers: [{ ...container, id: 'container-a', x: 30 }, { ...container, id: 'container-a' }], stackOrder: ['container-a', 'missing-id'] }, widgets: [] } : screen) }
const normalizationExport = encodeShare({ kind: 'workspace', workspace: normalizationWorkspace })
for (const path of ['layout.container-a.x', 'screens[0].layout.containers[1]', 'screens[0].layout.stackOrder']) check(normalizationExport.removed.includes(path), `layout normalization reports ${path}`)
const normalizationDecoded = ok(decodeShare(normalizationExport.code)).workspace
check(normalizationDecoded?.screens[0].layout.containers.length === 1 && normalizationDecoded?.screens[0].layout.containers[0].id === 'container-a' && normalizationDecoded?.screens[0].layout.containers[0].x === 24, 'layout normalization keeps one clamped container')
sameAs(normalizationDecoded?.screens[0].layout.stackOrder, ['container-a'], 'layout normalization cleans stackOrder')
check(!normalizationExport.code.includes('missing-id'), 'filtered stackOrder id is omitted')
// Sensitive keys never echo sensitive key text in removed paths and are excluded from output.
const sensitiveKeyWorkspace = { ...workspace, settings: { 'owner@example.invalid': 'dropped-owner', '0x1111111111111111111111111111111111111111': 'dropped-wallet-key', 'password=hunter2': 'dropped-password-key', keep: 'safe' } } as unknown as Workspace
const sensitiveKeyExport = encodeShare({ kind: 'workspace', workspace: sensitiveKeyWorkspace })
equal(sensitiveKeyExport.removed.length, 3, 'sensitive settings keys are all reported')
check(sensitiveKeyExport.removed.every((path) => path === 'workspace.settings.<redacted>'), 'sensitive key paths are redacted deterministically')
check(!sensitiveKeyExport.removed.some((path) => path.includes('@') || path.includes('1111111111') || path.includes('hunter2')), 'sensitive key text never leaks into removed paths')
check(!sensitiveKeyExport.code.includes('owner@example.invalid') && !sensitiveKeyExport.code.includes('0x1111111111111111111111111111111111111111') && !sensitiveKeyExport.code.includes('password=hunter2'), 'sensitive keys are omitted from export')
sameAs(ok(decodeShare(sensitiveKeyExport.code)).workspace?.settings, { keep: 'safe' }, 'only safe settings keys survive sensitive-key sanitization')
// Workspace-name sanitization for sensitive values with safe names preserved.
const unsafeNames = ['Alice Smith', '123 Main Street', '+15550100', 'password=hunter2', 'javascript:alert(1)', '0X1111111111111111111111111111111111111111', 'BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7K', 'alice.eth', 'So11111111111111111111111111111111111111112']
for (const name of unsafeNames) { const nameWorkspace = { ...workspace, name }, nameExport = encodeShare({ kind: 'workspace', workspace: nameWorkspace }); equal(ok(decodeShare(nameExport.code)).workspace?.name, 'Workspace', `unsafe workspace name ${name} falls back to Workspace`); check(nameExport.removed.includes('workspace.name') && !nameExport.code.includes(name), `unsafe workspace name ${name} is removed and reported`) }
for (const name of ['Research', 'Blank Workspace', 'Widget Library', 'Market Overview', 'Example Workspace', 'KPI Starter']) { const nameWorkspace = { ...workspace, name }, nameExport = encodeShare({ kind: 'workspace', workspace: nameWorkspace }); check(!nameExport.removed.includes('workspace.name'), `safe workspace name ${name} is not removed`); equal(ok(decodeShare(nameExport.code)).workspace?.name, name, `safe workspace name ${name} round-trips`) }
// Safe edge content is not over-sanitized.
const safeEdgeSettings: JsonObject = { keep: 'safe', decimals: 2, timeframe: '1h', symbol: 'BTCUSDT', onlyShowGrid: true, onlineStatus: 'ok', title: 'Blank Workspace', subtitle: 'Widget Library', exampleTitle: 'Example Widget', indicator: 'Moving Average (20)', prose: 'Use price function optionally', note: 'price above 100', depthLabel: 'Order Book Depth', periods: [5, 10, 20, 50, 100, 200], label: 'Research' }
const safeEdgeExport = encodeShare({ kind: 'workspace', workspace: withSettings(safeEdgeSettings) })
equal(safeEdgeExport.removed.length, 0, 'safe edge settings/keys remove nothing')
sameAs(ok(decodeShare(safeEdgeExport.code)).workspace?.settings, safeEdgeSettings, 'safe edge settings round-trip unchanged')
// Legacy v0 migration still migrates and applies sanitization/accounting.
const legacyDirty = ok(decodeShare(JSON.stringify({ format: SHARE_FORMAT, version: 0, kind: 'workspace', workspace: withSettings(personalSettings) })))
equal(legacyDirty.migratedFrom, 0, 'legacy v0 dirty workspace still migrates from version 0')
check(legacyDirty.removed.includes('workspace.settings.noteCredential') && legacyDirty.removed.includes('widgets.container-1.settings.noteCredential'), 'legacy v0 migration reports sanitized fields')
check(!JSON.stringify(legacyDirty).includes('hunter2') && !JSON.stringify(legacyDirty.workspace).includes('Alice Smith'), 'legacy v0 migration never retains personal or secret values')
equal(legacyDirty.workspace?.settings.keep, 'safe', 'legacy v0 migration preserves safe settings')
// Reviewer 2 fix-round regressions: generic bech32, computed-property sinks, safe decimals/on* keys and real fixtures.
const bech32Fixtures: Readonly<Record<string, string>> = {
  bech32Cosmos: 'cosmos1v36cd9agh89dhm8apc0nqs2jvd6gt948jppmxh',
  bech32CosmosUpper: 'COSMOS1V36CD9AGH89DHM8APC0NQS2JVD6GT948JPPMXH',
  bech32Cardano: 'addr152euf40x7uypj23mf3wkulus5xev84897cr3s2f6fdwx6l505zcu95ly75rpw2peffdkclvwn7cvr5hr7sz3vfecf9dqvdud78',
  bech32CardanoUpper: 'ADDR152EUF40X7UYPJ23MF3WKULUS5XEV84897CR3S2F6FDWX6L505ZCU95LY75RPW2PEFFDKCLVWN7CVR5HR7SZVECF9DQVDUD78',
  bech32Stake: 'stake1rch5q5tzwwzftf4herv747cvr5hr75rpw2peffdkclvwjf42677',
  bech32StakeTest: 'addr_test1t3kharaqk8pd8e84qctjsw22tdk8mr5lkrqa9cl5q5tzwwzftf4herv74lqdrchnqs2jvd6gt948hrya46lapc0jqv2qpcl6vu',
}
const bech32Settings: JsonObject = { keep: 'safe', safeText: 'Wallet settings', safeProse: 'description text', ...bech32Fixtures }
const bech32Sanitized = encodeShare({ kind: 'workspace', workspace: withSettings(bech32Settings) })
for (const [key, fixture] of Object.entries(bech32Fixtures)) {
  check(!bech32Sanitized.code.includes(fixture), `non-enumerated bech32 fixture ${key} is omitted by default`)
  check(bech32Sanitized.removed.includes(`workspace.settings.${key}`) && bech32Sanitized.removed.includes(`widgets.container-1.settings.${key}`), `bech32 fixture ${key} is removed and reported on workspace and widget settings`)
}
sameAs(ok(decodeShare(bech32Sanitized.code)).workspace?.settings, { keep: 'safe', safeText: 'Wallet settings', safeProse: 'description text' }, 'safe settings survive generic bech32 sanitization')
const bech32OptIn = encodeShare({ kind: 'workspace', workspace: withSettings(bech32Settings) }, { includeWalletAddresses: true })
for (const [key, fixture] of Object.entries(bech32Fixtures)) check(bech32OptIn.code.includes(fixture), `wallet opt-in preserves non-enumerated bech32 fixture ${key}`)
const bech32OptInDecoded = ok(decodeShare(bech32OptIn.code, { includeWalletAddresses: true })).workspace?.settings as JsonObject
for (const key of Object.keys(bech32Fixtures)) equal(bech32OptInDecoded[key], bech32Fixtures[key], `wallet opt-in import preserves bech32 fixture ${key}`)
const bech32DefaultFromOptIn = ok(decodeShare(bech32OptIn.code)).workspace?.settings as JsonObject
for (const key of Object.keys(bech32Fixtures)) equal(bech32DefaultFromOptIn[key], undefined, `default import still omits opted-in bech32 fixture ${key}`)
const computedSinkSettings: JsonObject = { keep: 'safe', prose: 'Use price function optionally',
  computedAlert: "globalThis['alert']('x')", computedLocation: "window['location'] = 'https://example.invalid'", computedCookie: 'document["cookie"]',
  computedEval: "globalThis['eval']('1+1')", computedFunction: "obj['Function']('return 1')", computedAssign: "settings['target'] = 1",
  computedConsole: "console['log']('x')", computedWindowBracket: "window['name']", computedThis: "this['alert']('x')" }
const computedSinkExport = encodeShare({ kind: 'workspace', workspace: withSettings(computedSinkSettings) })
for (const key of ['computedAlert', 'computedLocation', 'computedCookie', 'computedEval', 'computedFunction', 'computedAssign', 'computedConsole', 'computedWindowBracket', 'computedThis']) {
  check(computedSinkExport.removed.includes(`workspace.settings.${key}`) && computedSinkExport.removed.includes(`widgets.container-1.settings.${key}`), `computed-property executable sink ${key} is removed and reported`)
}
for (const value of ["globalThis['alert']('x')", "window['location'] = 'https://example.invalid'", 'document["cookie"]', "globalThis['eval']('1+1')", "obj['Function']('return 1')", "settings['target'] = 1", "console['log']('x')", "window['name']", "this['alert']('x')"])
  check(!computedSinkExport.code.includes(value), `computed-property executable sink value ${value} is omitted`)
const computedSinkDecoded = ok(decodeShare(computedSinkExport.code))
sameAs(computedSinkDecoded.workspace?.settings, { keep: 'safe', prose: 'Use price function optionally' }, 'safe prose survives computed-property sink sanitization')
sameAs(computedSinkDecoded.workspace?.screens[0].widgets[0].settings, { keep: 'safe', prose: 'Use price function optionally' }, 'widget-side computed-property sink sanitization matches workspace')
const computedSinkOptIn = encodeShare({ kind: 'workspace', workspace: withSettings(computedSinkSettings) }, { includeWalletAddresses: true })
check(!computedSinkOptIn.code.includes("globalThis['alert']") && !computedSinkOptIn.code.includes("window['location']"), 'wallet opt-in never preserves computed-property executable sinks')
const safeExtraSettings: JsonObject = { keep: 'safe', priceLabel: '123.4567', percentLabel: '42.1234', versionLabel: '1.2.3', buildVersion: '123.4567.89',
  safeDecimalText: 'price 123.4567 and version 1.2.3', oneTime: true, onboardComplete: true, onboardingComplete: true,
  safeOneProse: 'oneTime and onboardComplete are documented product terms', safeOnText: 'the oneTime flag and onboardComplete flag are enabled' }
const safeExtraExport = encodeShare({ kind: 'workspace', workspace: withSettings(safeExtraSettings) })
equal(safeExtraExport.removed.length, 0, 'safe decimals, versions, oneTime/onboardComplete keys and safe paid prose remove nothing')
sameAs(ok(decodeShare(safeExtraExport.code)).workspace?.settings, safeExtraSettings, 'safe decimals, versions and oneTime/onboardComplete keys round-trip unchanged')
const realHandlerSettings: JsonObject = { keep: 'safe', onClick: 'handler-click-fixture', onMouseEnter: 'handler-mouse-fixture', onKeyDown: 'handler-key-fixture', onended: 'handler-ended-fixture', ONInput: 'handler-upper-fixture', onclick: 'handler-lower-fixture' }
const realHandlerExport = encodeShare({ kind: 'workspace', workspace: withSettings(realHandlerSettings) })
for (const key of ['onClick', 'onMouseEnter', 'onKeyDown', 'onended', 'ONInput', 'onclick']) {
  check(realHandlerExport.removed.includes(`workspace.settings.${key}`) && realHandlerExport.removed.includes(`widgets.container-1.settings.${key}`), `real event-handler key ${key} is removed and reported`)
}
check(!realHandlerExport.code.includes('handler-'), 'real event-handler fixture values are omitted from export')
sameAs(ok(decodeShare(realHandlerExport.code)).workspace?.settings, { keep: 'safe' }, 'real event-handler keys are removed while safe settings remain')
const realPersonalSettings: JsonObject = { keep: 'safe', safePrice: '123.4567', notePhone3: 'call (555) 010-0100', notePhone4: 'call 555-0100', notePhone5: 'call +15550100', notePhone6: 'call 555 0100', notePhone7: 'call 123-4567', noteStreet3: '1600 Pennsylvania Avenue', noteName3: 'John Smith' }
const realPersonalExport = encodeShare({ kind: 'workspace', workspace: withSettings(realPersonalSettings) })
for (const key of ['notePhone3', 'notePhone4', 'notePhone5', 'notePhone6', 'notePhone7', 'noteStreet3', 'noteName3']) check(realPersonalExport.removed.includes(`workspace.settings.${key}`), `real phone/street/name fixture ${key} is removed and reported`)
check(!realPersonalExport.code.includes('Pennsylvania') && !realPersonalExport.code.includes('John Smith'), 'real personal fixture values are omitted')
for (const phone of ['(555) 010-0100', '555-0100', '+15550100', '555 0100', '123-4567']) check(!realPersonalExport.code.includes(phone), `real phone fixture ${phone} is omitted while safe decimals survive`)
sameAs(ok(decodeShare(realPersonalExport.code)).workspace?.settings, { keep: 'safe', safePrice: '123.4567' }, 'safe decimal price string survives alongside real personal-data rejection')
// Reviewer 2 fix-round 2: mixed-case raw HTML event-handler attributes are rejected case-insensitively; safe camel keys and prose remain.
const mixedHandlerSettings: JsonObject = { keep: 'safe', oneTime: true, onboardComplete: true, onboardingComplete: true, safeOnEqualsProse: 'the oneTime = true and onboardComplete = true flags are documented product terms',
  mixedDiv: '<div onmouseEnter=doThing()>', mixedDiv2: '<div onMouseEnter=doThing()>', mixedAttr: 'onmouseEnter=doThing()', mixedAttr2: 'onMouseEnter=doThing()', mixedQuoted: '<button onmouseLeave="doThing()">', mixedKeyDown: 'please avoid onkeyDown=runThing()' }
const mixedHandlerExport = encodeShare({ kind: 'workspace', workspace: withSettings(mixedHandlerSettings) })
for (const key of ['mixedDiv', 'mixedDiv2', 'mixedAttr', 'mixedAttr2', 'mixedQuoted', 'mixedKeyDown']) check(mixedHandlerExport.removed.includes(`workspace.settings.${key}`) && mixedHandlerExport.removed.includes(`widgets.container-1.settings.${key}`), `mixed-case handler attribute ${key} is removed and reported`)
check(!mixedHandlerExport.code.includes('doThing') && !mixedHandlerExport.code.includes('runThing') && !mixedHandlerExport.code.includes('onmouseEnter') && !mixedHandlerExport.code.includes('onMouseEnter') && !mixedHandlerExport.code.includes('onmouseLeave') && !mixedHandlerExport.code.includes('onkeyDown'), 'mixed-case handler attribute fixtures are omitted from export')
const safeMixedSettings = { keep: 'safe', oneTime: true, onboardComplete: true, onboardingComplete: true, safeOnEqualsProse: 'the oneTime = true and onboardComplete = true flags are documented product terms' }
const mixedHandlerDecoded = ok(decodeShare(mixedHandlerExport.code))
sameAs(mixedHandlerDecoded.workspace?.settings, safeMixedSettings, 'mixed-case handler attributes are removed while safe camel keys and safe prose remain')
sameAs(mixedHandlerDecoded.workspace?.screens[0].widgets[0].settings, safeMixedSettings, 'widget-side mixed-case handler sanitization matches workspace')
const injectedMixedShare = ok(decodeShare(JSON.stringify({ format: SHARE_FORMAT, formatVersion: SHARE_FORMAT_VERSION, kind: 'workspace', payload: { workspace: withSettings({ keep: 'safe', oneTime: true, injectedMixed: '<div onmouseEnter=doThing()>' }) } })))
check(injectedMixedShare.removed.includes('workspace.settings.injectedMixed') && !JSON.stringify(injectedMixedShare).includes('doThing') && !JSON.stringify(injectedMixedShare).includes('onmouseEnter'), 'import rejects injected mixed-case handler attribute without leaking it')
sameAs(injectedMixedShare.workspace?.settings, { keep: 'safe', oneTime: true }, 'import keeps safe camel key while dropping mixed-case handler value')
const mixedHandlerOptIn = encodeShare({ kind: 'workspace', workspace: withSettings(mixedHandlerSettings) }, { includeWalletAddresses: true })
check(!mixedHandlerOptIn.code.includes('doThing') && !mixedHandlerOptIn.code.includes('runThing') && !mixedHandlerOptIn.code.includes('onmouseEnter') && !mixedHandlerOptIn.code.includes('onMouseEnter'), 'wallet opt-in never preserves mixed-case handler attributes')
// Reviewer 2 fix-round 2: BIP-173/BIP-350 HRP syntax (punctuation/digit-led, internal '1', uppercase) is detected; safe non-address strings remain.
const bipHrpFixtures: Readonly<Record<string, string>> = {
  bipQuestionLower: '?1v759aa', bipQuestionUpper: '?1V759AA', bipQuestionClassic: '?1ezyfcl', bipDigitHrp: '11qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqc8247j',
  bipInternalOneHrp: 'an83characterlonghumanreadablepartthatcontainsthenumber1andtheexcludedcharactersbio1tt5tgs', bipShortLower: 'a12uel5l', bipShortUpper: 'A12UEL5L', bipBech32mLower: 'a1lqfn3a', bipBech32mUpper: 'A1LQFN3A',
  bipSplitHrp: 'split1checkupstagehandshakeupstreamerranterredcaperred2y9e3w', bipClassicHrp: 'abcdef1qpzry9x8gf2tvdw0s3jn54khce6mua7lmqqqxw' }
const safeNonAddressSettings = { keep: 'safe', safePrice: '123.4567', safeDecimalProse: 'price 123.4567 and version 1.2.3', safeTimeframe: '1h', safeSymbol: 'BTCUSDT', safeTitle: 'Moving Average (20)', safeLabel: 'Order Book Depth', safeProse: 'Use price function optionally', safeOneTerms: 'oneTime and onboardComplete = true product flags', safeCount: 2 }
const bipHrpSettings: JsonObject = { ...bipHrpFixtures, ...safeNonAddressSettings }
const bipHrpExport = encodeShare({ kind: 'workspace', workspace: withSettings(bipHrpSettings) })
for (const [key, fixture] of Object.entries(bipHrpFixtures)) {
  check(!bipHrpExport.code.includes(fixture), `BIP HRP fixture ${key} is omitted by default`)
  check(bipHrpExport.removed.includes(`workspace.settings.${key}`) && bipHrpExport.removed.includes(`widgets.container-1.settings.${key}`), `BIP HRP fixture ${key} is removed and reported on workspace and widget settings`)
}
sameAs(ok(decodeShare(bipHrpExport.code)).workspace?.settings, safeNonAddressSettings, 'safe non-address strings survive BIP HRP sanitization')
const bipHrpOptIn = encodeShare({ kind: 'workspace', workspace: withSettings(bipHrpSettings) }, { includeWalletAddresses: true })
for (const [key, fixture] of Object.entries(bipHrpFixtures)) check(bipHrpOptIn.code.includes(fixture), `wallet opt-in preserves BIP HRP fixture ${key}`)
const bipHrpOptInDecoded = ok(decodeShare(bipHrpOptIn.code, { includeWalletAddresses: true })).workspace?.settings as JsonObject
for (const key of Object.keys(bipHrpFixtures)) equal(bipHrpOptInDecoded[key], bipHrpFixtures[key], `wallet opt-in import preserves BIP HRP fixture ${key}`)
const bipHrpDefaultFromOptIn = ok(decodeShare(bipHrpOptIn.code)).workspace?.settings as JsonObject
for (const key of Object.keys(bipHrpFixtures)) equal(bipHrpDefaultFromOptIn[key], undefined, `default import still omits opted-in BIP HRP fixture ${key}`)
// Reviewer 2 fix-round 3: uppercase/initial-uppercase raw handler attributes and lower-prefix mixed-case structured handler keys are rejected; explicit safe keys survive.
const upperHandlerKeys = ['onmouseEnter', 'onkeyDown', 'oninput', 'onclick']
const upperHandlerSettings: JsonObject = { keep: 'safe', oneTime: true, onboardComplete: true, safeUpperProse: 'the oneTime and onboardComplete = true flags at 123.4567 decimals',
  upperDiv: '<div ONMOUSEENTER=doThing()>', upperDiv2: '<div OnMouseEnter=doThing()>', upperAttr: 'ONKEYDOWN=runThing()', upperAttr2: 'ONCLICK=doThing()', upperAttr3: 'OnMouseEnter=doThing()',
  ...Object.fromEntries(upperHandlerKeys.map((key, index) => [key, `handler-key-fixture-${index}`])) }
const upperHandlerExport = encodeShare({ kind: 'workspace', workspace: withSettings(upperHandlerSettings) })
for (const key of ['upperDiv', 'upperDiv2', 'upperAttr', 'upperAttr2', 'upperAttr3']) check(upperHandlerExport.removed.includes(`workspace.settings.${key}`) && upperHandlerExport.removed.includes(`widgets.container-1.settings.${key}`), `uppercase/initial-uppercase handler attribute ${key} is removed and reported`)
for (const key of upperHandlerKeys) check(upperHandlerExport.removed.includes(`workspace.settings.${key}`) && upperHandlerExport.removed.includes(`widgets.container-1.settings.${key}`), `lower-prefix mixed-case structured handler key ${key} is removed and reported`)
check(!upperHandlerExport.code.includes('doThing') && !upperHandlerExport.code.includes('runThing') && !upperHandlerExport.code.includes('ONMOUSEENTER') && !upperHandlerExport.code.includes('OnMouseEnter') && !upperHandlerExport.code.includes('ONKEYDOWN') && !upperHandlerExport.code.includes('ONCLICK') && !upperHandlerExport.code.includes('handler-key-fixture-'), 'uppercase handler attributes and lower-prefix handler keys are omitted from export')
const safeUpperSettings = { keep: 'safe', oneTime: true, onboardComplete: true, safeUpperProse: 'the oneTime and onboardComplete = true flags at 123.4567 decimals' }
const upperHandlerDecoded = ok(decodeShare(upperHandlerExport.code))
sameAs(upperHandlerDecoded.workspace?.settings, safeUpperSettings, 'uppercase handlers and lower-prefix handler keys are removed while explicit safe keys and prose survive')
sameAs(upperHandlerDecoded.workspace?.screens[0].widgets[0].settings, safeUpperSettings, 'widget-side uppercase handler sanitization matches workspace')
const injectedUpperSettings: JsonObject = { keep: 'safe', oneTime: true, onboardComplete: true, injectedUpper: '<div OnMouseEnter=doThing()>', ...Object.fromEntries(['onmouseEnter', 'onkeyDown'].map((key) => [key, 'handler-key-fixture'])) }
const injectedUpperShare = ok(decodeShare(JSON.stringify({ format: SHARE_FORMAT, formatVersion: SHARE_FORMAT_VERSION, kind: 'workspace', payload: { workspace: withSettings(injectedUpperSettings) } })))
check(injectedUpperShare.removed.includes('workspace.settings.injectedUpper') && !JSON.stringify(injectedUpperShare).includes('doThing') && !JSON.stringify(injectedUpperShare).includes('OnMouseEnter'), 'import rejects injected uppercase handler attribute without leaking it')
sameAs(injectedUpperShare.workspace?.settings, { keep: 'safe', oneTime: true, onboardComplete: true }, 'import rejects injected onmouseEnter/onkeyDown keys while preserving explicit safe keys')
const upperHandlerOptIn = encodeShare({ kind: 'workspace', workspace: withSettings(upperHandlerSettings) }, { includeWalletAddresses: true })
check(!upperHandlerOptIn.code.includes('doThing') && !upperHandlerOptIn.code.includes('runThing') && !upperHandlerOptIn.code.includes('ONMOUSEENTER') && !upperHandlerOptIn.code.includes('OnMouseEnter') && !upperHandlerOptIn.code.includes('ONKEYDOWN') && !upperHandlerOptIn.code.includes('ONCLICK') && !upperHandlerOptIn.code.includes('handler-key-fixture-'), 'wallet opt-in never preserves uppercase handler attributes or lower-prefix handler keys')
sameAs(ok(decodeShare(upperHandlerOptIn.code, { includeWalletAddresses: true })).workspace?.settings, safeUpperSettings, 'wallet opt-in import never preserves uppercase handlers or lower-prefix handler keys')
console.log(`PASS: sharing checks (${checks} assertions)`)
