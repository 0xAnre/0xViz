import { parseWorkspaceConfig, serializeWorkspaceConfig } from '../core/storage.ts'
import { WORKSPACE_FORMAT_VERSION, createWorkspace, type JsonObject, type JsonValue, type Screen, type WidgetConfig, type Workspace } from '../core/model.ts'
import type { StoredContainer } from '../layoutStorage.ts'
import { validateCompatibility, type CompatibilityReport, type MetadataLookup, type ModuleRequirement } from '../validation/validator.ts'
import type { DrawingRecord } from '../../contracts/index.ts'
import { parseDrawingScopes, serializeDrawingScopes } from '../drawings/index.ts'
/** Versioned JSON-based local share format; no account, server or network request is involved. */
export const SHARE_FORMAT = '0xviz-share', SHARE_FORMAT_VERSION = 1
export type ShareKind = 'widget' | 'workspace'
export interface SanitizeOptions { readonly includeWalletAddresses?: boolean }
export interface WidgetShare { readonly container: StoredContainer; readonly widget: WidgetConfig }
export interface WorkspaceShare { readonly workspace: Workspace }
export type ShareSource = ({ readonly kind: 'widget' } & WidgetShare) | ({ readonly kind: 'workspace' } & WorkspaceShare)
export interface EncodedShare { readonly code: string; readonly removed: readonly string[] }
export interface DecodeOptions extends SanitizeOptions { readonly registry?: MetadataLookup }
export interface DecodedShare {
  readonly kind: ShareKind; readonly widget?: WidgetShare; readonly workspace?: Workspace; readonly removed: readonly string[]
  readonly compatibility: CompatibilityReport; readonly migratedFrom?: number
  /** Imported configs open only after the canonical #76 compatibility validator passes. */ readonly canOpen: boolean
}
export type ShareDecodeResult = { readonly ok: true; readonly share: DecodedShare } | { readonly ok: false; readonly error: string }
export class ShareError extends Error {}
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const CREDENTIAL_KEY = /api[-_]?(?:key|secret)|secret|token|password|passwd|passphrase|pwd|credential|authori[sz]ation|auth(?:[-_]?header)?|ssh[-_]?key|pub(?:lic)?[-_]?key|access[-_]?key|private[-_]?key|mnemonic|seed|bearer|cookie|session/i
const PERSONAL_KEY = /e[-_]?mail|phone|mobile|full[-_]?name|first[-_]?name|last[-_]?name|middle[-_]?name|real[-_]?name|display[-_]?name|user[-_]?name|username|contact|profile|account|author|owner|street|postal|zip|ssn|passport|birth|dob/i
const EXECUTABLE_KEY = /^(?:code|source[-_]?code|program|eval|handler|function|expression|javascript|js|exec|command|inner[-_]?html|href|src|formaction|srcdoc|action)$/i
const SCRIPT_KEY = /^scripts?|scripts?$|inline[-_]?scripts?/i
const HANDLER_KEY = /^on[a-z]+$/i
const NON_HANDLER_ON = /^(?:only|once|onto|onion|online|onboarding|onboard|onetime)|^one$/i
const CAMEL_SAFE_ON = /^on[a-z]+[A-Z]/
const MARKET_KEY = /^(candles?|klines?|trades?|ohlcv|orderbook|quotes?|ticks?|bars?|series|prices?|history|market.*|payload|points|bids|asks)$/i
const WALLET_KEY = /wallet|address/i
const SECRET_VALUE = /\b(?:(?:bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}|(?:sk|pk|rk|ghp|gho|ghu|ghs|ghr|glpat|xox[baprs])[-_][A-Za-z0-9_-]{8,}|AKIA[0-9A-Z]{16})\b|-----BEGIN [A-Z ]*PRIVATE KEY-----|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/i
const CREDENTIAL_TEXT = /(?:password|passwd|pwd|passphrase|secret|token|api[-_ ]?key|access[-_ ]?key|private[-_]?key|credential|auth(?:orization|header)?|bearer|cookie|session|seed|mnemonic)\s*[:=]\s*\S+/i
const EXECUTABLE_VALUE = new RegExp([
  'javascript:', 'vbscript:', 'data:(?:text/html|application/javascript|text/javascript)', '<(?:script|iframe|object|embed|svg)\\b',
  '\\beval\\s*\\(', '\\bnew\\s+Function\\b', '\\bfunction\\s*\\*?\\s*[\\w$]*\\s*\\(',
  '=>', '\\b(?:alert|confirm|prompt|setTimeout|setInterval|requestAnimationFrame|queueMicrotask|execScript|Function|fetch|XMLHttpRequest|WebSocket|sendBeacon|importScripts|require|import)\\s*\\(',
  '\\b(?:document|window|globalThis|navigator|localStorage|sessionStorage|process)\\.[A-Za-z_$]', '\\bconsole\\.[A-Za-z_$]',
  '\\b(?:const|let|var)\\s+[A-Za-z_$][\\w$]*\\s*=', '(?:^|[;{}])\\s*[A-Za-z_$][\\w$]*\\s*(?:[+\\-*/]?=)\\s*[^=]', '\\breturn\\s+[^;]+;',
  "\\breturn\\s+(?:true\\b|false\\b|null\\b|undefined\\b|[0-9\"'`\\[{])", '\\bthrow\\s+(?:new\\s+)?[A-Za-z_$]',
  '\\b(?:document|window|globalThis|global|navigator|localStorage|sessionStorage|process|console|self|top|parent|frames|this)\\s*\\[\\s*[\'\"`]',
  '\\[\\s*[\'\"`](?:alert|confirm|prompt|setTimeout|setInterval|requestAnimationFrame|queueMicrotask|execScript|Function|eval|fetch|XMLHttpRequest|WebSocket|sendBeacon|importScripts|require|import)[\'\"`]\\s*\\]\\s*\\(',
  '\\[\\s*[\'\"`][^\'\"`\\r\\n]{1,64}[\'\"`]\\s*\\]\\s*(?:[+\\-*/]?=)',
].join('|'), 'i')
const EMAIL_VALUE = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i
const PHONE_VALUE = /\+\d[\d().\s-]{5,}\d|\b(?:\(\d{2,4}\)|\d{2,4})[\s.-]\d{3,4}[\s.-]\d{3,4}\b|\b\d{3}[\s-]\d{4}\b|\b\d{10,15}\b/
const STREET_VALUE = /\b\d{1,6}[A-Za-z]?\s+(?:[A-Za-z][A-Za-z.'-]*\s+){1,4}(?:street|st|avenue|ave|road|rd|lane|ln|drive|dr|boulevard|blvd|court|ct|way|terrace|ter|circle|cir|place|pl|parkway|pkwy|highway|hwy)(?:\b|\.)/i
const PERSONAL_LABEL_VALUE = /\b(?:my\s+name\s+is|name|full[-_ ]?name|first[-_ ]?name|last[-_ ]?name|contact|owner|author)\s*[:=]\s*[A-Za-z]/i
const PERSONAL_SALUTATION = /\b(?:mr|mrs|ms|miss|dr|prof)\.?\s+[A-Z][a-z]+/i
const GIVEN_NAMES = new Set(('john jane alice bob robert michael sarah mary david james ada grace alan anna emma olivia liam noah oliver lucas ethan mason sophia mia charlotte amelia harper evelyn abigail ella scarlett chloe victoria riley aria lily aurora zoey hannah layla nora camila ruby eleanor audrey claire lucy sofia maya willow elena nina irene tom tim sam alex chris kim ben dan joe nick paul peter george henry jack charlie harry oscar leo adam eric ryan sean kevin brian jason tony andrew stephen edward martin patrick carl frank scott roger roy keith terry dennis jerry walter arthur albert harold ralph eugene louis philip johnny jimmy tommy bobby danny mike dave steve rick greg jeff brad chad todd craig dean neil ian owen cole zane kyle tyler dylan cody jake luke caleb isaac nathan evan aaron jordan cameron logan hunter connor carter parker wesley colton roman axel brooks jasper damian leon callum rowan kai milo finn zion').split(' '))
const FAMILY_NAMES = new Set(('doe smith jones johnson brown davis miller wilson moore taylor anderson thomas jackson white harris martin thompson garcia martinez robinson clark rodriguez lewis walker hall allen young hernandez king wright lopez hill scott green adams baker gonzalez nelson carter mitchell perez roberts turner phillips campbell parker evans edwards collins stewart sanchez morris rogers reed cook morgan bell murphy bailey rivera cooper richardson cox howard ward torres peterson gray ramirez watson brooks kelly sanders bennett wood barnes ross henderson coleman jenkins perry powell patterson hughes flores washington butler simmons foster gonzales bryant alexander russell griffin diaz hayes').split(' '))
const NAMES = new Set([...GIVEN_NAMES, ...FAMILY_NAMES])
const WALLET_VALUE_PATTERNS: readonly RegExp[] = [
  /\b0[xX][a-fA-F0-9]{40}\b/, /(?<![A-Za-z0-9])[!-~]{1,83}1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{6,120}(?![A-Za-z0-9])/i,
  /\b[13][1-9A-HJ-NP-Za-km-z]{25,34}\b/, /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/, /\b[a-z0-9][a-z0-9-]{0,62}\.eth\b/i,
]
const WIDGET_KEYS = new Set(['containerId', 'toolId', 'connectorId', 'dataType', 'instrument', 'settings', 'requiredModules'])
const MODULE_KEYS = new Set(['id', 'version']), CONTAINER_KEYS = new Set(['id', 'title', 'x', 'y', 'w', 'h'])
const WORKSPACE_KEYS = new Set(['id', 'name', 'settings', 'screens']), SCREEN_KEYS = new Set(['id', 'layout', 'widgets'])
const LAYOUT_KEYS = new Set(['containers', 'stackOrder'])
const isEventHandlerKey = (key: string): boolean => HANDLER_KEY.test(key) && !NON_HANDLER_ON.test(key) && !CAMEL_SAFE_ON.test(key)
// Raw HTML attribute names are ASCII case-insensitive, so mixed-case handlers (onmouseEnter=) must not use the camel safe-key exemption.
const isEventAttributeName = (name: string): boolean => HANDLER_KEY.test(name) && !NON_HANDLER_ON.test(name)
const hasEventAttribute = (value: string): boolean => {
  for (const match of value.matchAll(/\bon[A-Za-z]+\s*=/g)) {
    if (isEventAttributeName(match[0].replace(/\s*=$/, ''))) return true
  }
  return false
}
function containsPersonalName(value: string): boolean {
  if (PERSONAL_LABEL_VALUE.test(value) || PERSONAL_SALUTATION.test(value)) return true
  const phrases = value.match(/\b[A-Za-z][A-Za-z'-]+(?:\s+[A-Za-z][A-Za-z'-]+){0,2}\b/g); if (!phrases) return false
  for (const phrase of phrases) {
    const tokens = phrase.match(/[A-Za-z][A-Za-z'-]+/g) ?? [], words = tokens.map((token) => token.toLowerCase())
    if (words.length > 1 && words.every((word) => NAMES.has(word))) return true
    if (tokens.some((token, index) => /^[A-Z]/.test(token) && NAMES.has(words[index]))) return true
  }
  return false
}
const matchesWalletValue = (value: string): boolean => WALLET_VALUE_PATTERNS.some((pattern) => pattern.test(value))
const isMarketObject = (value: unknown): boolean => {
  if (!isRecord(value)) return false
  const keys = new Set(Object.keys(value).map((key) => key.toLowerCase())), has = (...names: string[]): boolean => names.some((name) => keys.has(name))
  const count = (names: readonly string[]): number => names.filter((name) => keys.has(name)).length
  return count(['open', 'high', 'low', 'close']) >= 3 || keys.has('bids') || keys.has('asks') ||
    (has('price') && (has('time', 'timestamp', 'ts') || has('amount', 'qty', 'quantity', 'size', 'volume'))) || count(['t', 'o', 'h', 'l', 'c', 'v']) >= 4
}
const isMarketPayload = (value: unknown): boolean => {
  if (Array.isArray(value)) {
    if (value.length === 0) return false
    if (value.every((item) => isMarketObject(item))) return true
    return value.every((item) => Array.isArray(item) && item.length >= 3 && item.length <= 6 && item.every((entry) => typeof entry === 'number' && Number.isFinite(entry)))
  }
  return isMarketObject(value)
}
const sensitiveText = (value: string): boolean => SECRET_VALUE.test(value) || CREDENTIAL_TEXT.test(value) || EXECUTABLE_VALUE.test(value) ||
  EMAIL_VALUE.test(value) || PHONE_VALUE.test(value) || STREET_VALUE.test(value) || containsPersonalName(value) || hasEventAttribute(value) || matchesWalletValue(value)
const pathKey = (key: string): string => key && key.length <= 64 && !/[\u0000-\u001f\u007f]/.test(key) && !sensitiveText(key) ? key : '<redacted>'
const forbiddenKey = (key: string, options: SanitizeOptions): boolean => key === '__proto__' || key === 'constructor' || key === 'prototype' ||
  (WALLET_KEY.test(key) && !options.includeWalletAddresses) || CREDENTIAL_KEY.test(key) || PERSONAL_KEY.test(key) || EXECUTABLE_KEY.test(key) || SCRIPT_KEY.test(key) || isEventHandlerKey(key) || MARKET_KEY.test(key) || forbiddenText(key, options)
const forbiddenText = (value: string, options: SanitizeOptions): boolean => SECRET_VALUE.test(value) || CREDENTIAL_TEXT.test(value) || EXECUTABLE_VALUE.test(value) ||
  EMAIL_VALUE.test(value) || PHONE_VALUE.test(value) || STREET_VALUE.test(value) || containsPersonalName(value) || hasEventAttribute(value) ||
  (!options.includeWalletAddresses && matchesWalletValue(value))
const reportUnknownFields = (record: Record<string, unknown>, allowed: ReadonlySet<string>, base: string, removed: string[]): void => {
  for (const key of Object.keys(record)) if (!allowed.has(key)) removed.push(`${base}.${pathKey(key)}`)
}
function safeId(value: unknown, options: SanitizeOptions): string { if (typeof value !== 'string' || !value.trim() || forbiddenText(value, options)) throw new ShareError('Invalid share identifier.'); return value }
function safeText(value: string, fallback: string, options: SanitizeOptions, removed: string[], path: string): string {
  if (typeof value === 'string' && !forbiddenText(value, options)) return value; removed.push(path); return fallback
}
/** Recursively drops credentials, personal info, executable code, market payloads and wallet addresses by default. */
function sanitizeSettings(value: unknown, options: SanitizeOptions, removed: string[], prefix: string): JsonObject {
  if (value === undefined) return {}; if (!isRecord(value)) throw new ShareError('Settings must be an object.')
  const full = (path: string): string => (prefix && path ? `${prefix}.${path}` : prefix || path)
  const walk = (entry: unknown, path: string): JsonValue | undefined => {
    if (entry === null || typeof entry === 'boolean') return entry
    if (typeof entry === 'number') { if (Number.isFinite(entry)) return entry; removed.push(full(path)); return undefined }
    if (typeof entry === 'string') { if (!forbiddenText(entry, options)) return entry; removed.push(full(path)); return undefined }
    if (path && isMarketPayload(entry)) { removed.push(full(path)); return undefined }
    if (Array.isArray(entry)) return entry.map((item, index) => walk(item, `${path}[${index}]`)).filter((item): item is JsonValue => item !== undefined)
    if (!isRecord(entry)) { removed.push(full(path)); return undefined }
    const result: Record<string, JsonValue> = {}
    for (const key of Object.keys(entry)) {
      const childPath = path ? `${path}.${pathKey(key)}` : pathKey(key)
      if (forbiddenKey(key, options)) { removed.push(full(childPath)); continue }
      const child = walk(entry[key], childPath); if (child !== undefined) result[key] = child
    }
    return result
  }
  return walk(value, '') as JsonObject
}
function sanitizeWidget(widget: WidgetConfig, options: SanitizeOptions, removed: string[], prefix: string, widgetPath: string): WidgetConfig {
  if (!isRecord(widget) || !Array.isArray(widget.requiredModules)) throw new ShareError('Malformed widget requiredModules.')
  reportUnknownFields(widget as unknown as Record<string, unknown>, WIDGET_KEYS, widgetPath, removed)
  const requiredModules = widget.requiredModules.map((entry, index) => {
    if (!isRecord(entry)) throw new ShareError('Malformed widget requiredModules.')
    for (const key of Object.keys(entry)) if (!MODULE_KEYS.has(key)) removed.push(`${widgetPath}.requiredModules[${index}].${pathKey(key)}`)
    return { id: safeId(entry.id, options), version: safeId(entry.version, options) }
  })
  return {
    containerId: safeId(widget.containerId, options), toolId: safeId(widget.toolId, options), settings: sanitizeSettings(widget.settings, options, removed, prefix),
    requiredModules,
    ...(widget.connectorId !== undefined ? { connectorId: safeId(widget.connectorId, options) } : {}), ...(widget.dataType !== undefined ? { dataType: safeId(widget.dataType, options) } : {}), ...(widget.instrument !== undefined ? { instrument: safeId(widget.instrument, options) } : {}),
  }
}
const validateWorkspace = (workspace: Workspace): Workspace | null => parseWorkspaceConfig(serializeWorkspaceConfig({ formatVersion: WORKSPACE_FORMAT_VERSION, activeWorkspaceId: workspace.id, workspaces: [workspace] }))?.workspaces[0] ?? null
const countWidgets = (workspace: Workspace): number => workspace.screens.reduce((total, screen) => total + screen.widgets.length, 0)
function sanitizeWidgetShare(container: StoredContainer, widget: WidgetConfig, options: SanitizeOptions, removed: string[]): WidgetShare {
  if (!isRecord(container) || !isRecord(widget)) throw new ShareError('Malformed widget share payload.')
  reportUnknownFields(container as unknown as Record<string, unknown>, CONTAINER_KEYS, 'container', removed)
  const safe: StoredContainer = { id: safeId(container.id, options), title: safeText(container.title, 'Widget', options, removed, 'container.title'), x: container.x, y: container.y, w: container.w, h: container.h }
  const base = createWorkspace('share-widget', 'Share Widget'), cleanWidget = sanitizeWidget(widget, options, removed, 'settings', 'widget')
  const candidate: Workspace = { ...base, screens: base.screens.map((screen, index) => index === 0 ? { ...screen, layout: { containers: [safe], stackOrder: [safe.id] }, widgets: [cleanWidget] } : screen) }
  const validated = validateWorkspace(candidate), parsedContainer = validated?.screens[0].layout.containers[0], parsedWidget = validated?.screens[0].widgets[0]
  if (!validated || !parsedContainer || !parsedWidget || validated.screens[0].widgets.length !== 1) throw new ShareError('Invalid widget share payload.')
  if (parsedContainer.x !== safe.x) removed.push('container.x')
  return { container: parsedContainer, widget: parsedWidget }
}
function sanitizeDrawings(raw: unknown, options: SanitizeOptions, removed: string[]): JsonObject {
  const scopes: Record<string, readonly DrawingRecord[]> = {}
  Object.entries(parseDrawingScopes(raw)).forEach(([scopeId, records], scopeIndex) => {
    let key: string
    try { key = safeId(scopeId, options) } catch { removed.push(`workspace.settings.drawings.scopes[${scopeIndex}]`); return }
    const safe: DrawingRecord[] = []
    records.forEach((record, recordIndex) => {
      try {
        const id = safeId(record.id, options), toolId = safeId(record.toolId, options)
        const settings = sanitizeSettings(record.settings, options, removed, `workspace.settings.drawings.scopes[${scopeIndex}].records[${recordIndex}].settings`) as unknown as DrawingRecord['settings']
        safe.push({ ...record, id, toolId, settings })
      } catch { removed.push(`workspace.settings.drawings.scopes[${scopeIndex}].records[${recordIndex}]`) }
    })
    if (safe.length > 0) scopes[key] = safe
  })
  return serializeDrawingScopes(scopes)
}
function sanitizeWorkspaceSettings(settings: unknown, options: SanitizeOptions, removed: string[]): JsonObject {
  if (settings === undefined) return {}; if (!isRecord(settings)) throw new ShareError('Settings must be an object.')
  const { drawings, ...rest } = settings
  const clean = sanitizeSettings(rest, options, removed, 'workspace.settings')
  return drawings === undefined ? clean : { ...clean, drawings: sanitizeDrawings(drawings, options, removed) }
}
function sanitizeWorkspace(workspace: Workspace, options: SanitizeOptions, removed: string[]): Workspace {
  if (!isRecord(workspace) || !Array.isArray(workspace.screens)) throw new ShareError('Malformed workspace share payload.')
  reportUnknownFields(workspace as unknown as Record<string, unknown>, WORKSPACE_KEYS, 'workspace', removed)
  const clean: Workspace = {
    id: safeId(workspace.id, options), name: safeText(workspace.name, 'Workspace', options, removed, 'workspace.name'),
    settings: sanitizeWorkspaceSettings(workspace.settings, options, removed),
    screens: (workspace.screens as readonly Screen[]).map((screen, screenIndex) => {
      if (!isRecord(screen)) throw new ShareError('Malformed workspace share payload.')
      const screenId = safeId(screen.id, options), layout = screen.layout as unknown as Record<string, unknown>
      reportUnknownFields(screen as unknown as Record<string, unknown>, SCREEN_KEYS, `screens[${screenIndex}]`, removed)
      if (!isRecord(layout) || !Array.isArray(layout.containers) || !Array.isArray(layout.stackOrder) || !Array.isArray(screen.widgets)) throw new ShareError('Invalid workspace share payload.')
      reportUnknownFields(layout, LAYOUT_KEYS, `screens[${screenIndex}].layout`, removed)
      const containers: StoredContainer[] = layout.containers.map((entry) => {
        if (!isRecord(entry)) throw new ShareError('Invalid workspace share payload.')
        const id = safeId(entry.id, options)
        for (const key of Object.keys(entry)) if (!CONTAINER_KEYS.has(key)) removed.push(`layout.${id}.${pathKey(key)}`)
        return { id, title: safeText(entry.title as string, 'Widget', options, removed, `layout.${id}.title`), x: entry.x as number, y: entry.y as number, w: entry.w as number, h: entry.h as number }
      })
      const widgets = (screen.widgets as readonly WidgetConfig[]).map((widget) => {
        if (!isRecord(widget)) throw new ShareError('Invalid workspace share payload.')
        const widgetId = safeId(widget.containerId, options)
        return sanitizeWidget(widget, options, removed, `widgets.${widgetId}.settings`, `widgets.${widgetId}`)
      })
      return { id: screenId, layout: { containers, stackOrder: [...(layout.stackOrder as readonly string[])] }, widgets }
    }),
  }
  const validated = validateWorkspace(clean)
  if (!validated || countWidgets(validated) !== countWidgets(clean)) throw new ShareError('Invalid workspace share payload.')
  clean.screens.forEach((screen, screenIndex) => {
    const validatedScreen = validated.screens[screenIndex]; if (!validatedScreen) return
    const queues = new Map<string, StoredContainer[]>()
    for (const kept of validatedScreen.layout.containers) { const list = queues.get(kept.id) ?? []; list.push(kept); queues.set(kept.id, list) }
    screen.layout.containers.forEach((container, containerIndex) => {
      const kept = queues.get(container.id)?.shift()
      if (!kept) { removed.push(`screens[${screenIndex}].layout.containers[${containerIndex}]`); return }
      if (kept.x !== container.x) removed.push(`layout.${container.id}.x`)
    })
    if (JSON.stringify(validatedScreen.layout.stackOrder) !== JSON.stringify(screen.layout.stackOrder)) removed.push(`screens[${screenIndex}].layout.stackOrder`)
  })
  return validated
}
/** Encodes a Widget or Workspace share deterministically as compact JSON after strict sanitization. */
export function encodeShare(source: ShareSource, options: SanitizeOptions = {}): EncodedShare {
  const removed: string[] = [], code = JSON.stringify({ format: SHARE_FORMAT, formatVersion: SHARE_FORMAT_VERSION, kind: source.kind,
    payload: source.kind === 'widget' ? sanitizeWidgetShare(source.container, source.widget, options, removed) : { workspace: sanitizeWorkspace(source.workspace, options, removed) } })
  return { code, removed }
}
interface Envelope { readonly kind: ShareKind; readonly payload: unknown; readonly migratedFrom?: number }
const fail = (error: string): { readonly ok: false; readonly error: string } => ({ ok: false, error })
function readEnvelope(raw: string): { ok: true; envelope: Envelope } | { ok: false; error: string } {
  let data: unknown; try { data = JSON.parse(raw) } catch { return fail('Share code must be valid JSON.') }
  if (!isRecord(data) || data.format !== SHARE_FORMAT) return fail('Not a 0xViz share code.')
  const kind = data.kind
  if (data.formatVersion === SHARE_FORMAT_VERSION) {
    if ((kind !== 'widget' && kind !== 'workspace') || !('payload' in data)) return fail('Malformed share envelope.')
    return { ok: true, envelope: { kind, payload: data.payload } }
  }
  // Legacy v0 shares stored `widget`/`workspace` at the envelope root without a container or payload wrapper.
  if (data.version === 0) {
    if (kind === 'workspace' && 'workspace' in data) return { ok: true, envelope: { kind, payload: { workspace: data.workspace }, migratedFrom: 0 } }
    if (kind === 'widget' && isRecord(data.widget) && typeof data.widget.containerId === 'string') {
      const widget = data.widget, container = isRecord(data.container) ? data.container : { id: widget.containerId, title: typeof widget.toolId === 'string' && widget.toolId ? widget.toolId : 'Widget', x: 0, y: 0, w: 12, h: 18 }
      return { ok: true, envelope: { kind, payload: { container, widget }, migratedFrom: 0 } }
    }
    return fail('Malformed legacy share envelope.')
  }
  return fail('Unsupported share format version.')
}
function widgetRequirements(widget: WidgetConfig): ModuleRequirement[] {
  const requirements: ModuleRequirement[] = widget.requiredModules.map(({ id, version }) => ({ id, version }))
  const capabilities = widget.dataType ? [widget.instrument ? `${widget.dataType}:${widget.instrument}` : widget.dataType] : undefined
  for (const id of widget.connectorId ? [widget.toolId, widget.connectorId] : [widget.toolId]) {
    const index = requirements.findIndex((requirement) => requirement.id === id)
    if (index >= 0) { if (capabilities && requirements[index].capabilities === undefined) requirements[index] = { ...requirements[index], capabilities } } else requirements.push(capabilities ? { id, capabilities } : { id })
  }
  return requirements
}
/** Decodes, migrates, sanitizes and validates a share code via the canonical #76 validator before it may be opened. */
export function decodeShare(raw: string, options: DecodeOptions = {}): ShareDecodeResult {
  if (typeof raw !== 'string' || raw.trim() === '') return fail('Share code must be non-empty JSON.')
  const read = readEnvelope(raw); if (!read.ok) return read
  const { kind, payload, migratedFrom } = read.envelope, removed: string[] = []
  try {
    if (!isRecord(payload)) return fail('Malformed share payload.')
    const migrated = migratedFrom !== undefined ? { migratedFrom } : {}
    if (kind === 'widget') {
      if (!isRecord(payload.container) || !isRecord(payload.widget) || typeof payload.widget.containerId !== 'string') return fail('Malformed widget share payload.')
      for (const key of Object.keys(payload)) if (key !== 'container' && key !== 'widget') removed.push(`payload.${pathKey(key)}`)
      const widget = sanitizeWidgetShare(payload.container as unknown as StoredContainer, payload.widget as unknown as WidgetConfig, options, removed)
      const compatibility = validateCompatibility({ modules: widgetRequirements(widget.widget) }, options.registry)
      return { ok: true, share: { kind, widget, compatibility, canOpen: compatibility.compatible, removed, ...migrated } }
    }
    if (!isRecord(payload.workspace)) return fail('Malformed workspace share payload.')
    for (const key of Object.keys(payload)) if (key !== 'workspace') removed.push(`payload.${pathKey(key)}`)
    const workspace = sanitizeWorkspace(payload.workspace as unknown as Workspace, options, removed)
    const compatibility = validateCompatibility({ modules: workspace.screens.flatMap((screen) => screen.widgets.flatMap(widgetRequirements)) }, options.registry)
    return { ok: true, share: { kind, workspace, compatibility, canOpen: compatibility.compatible, removed, ...migrated } }
  } catch (error) { return fail(error instanceof ShareError ? error.message : 'Invalid share payload.') }
}
export interface WorkspacePreset { readonly id: string; readonly name: string; readonly shareCode: string }
const PRESET_CONTAINER: StoredContainer = { id: 'preset-kpi-card', title: 'KPI Card', x: 0, y: 0, w: 12, h: 18 }
const PRESET_WIDGET: WidgetConfig = { containerId: PRESET_CONTAINER.id, toolId: 'kpi-card', connectorId: 'binance-usdm', dataType: 'trades', instrument: 'BTCUSDT', settings: {},
  requiredModules: [{ id: 'kpi-card', version: '^0.1.0' }, { id: 'binance-usdm', version: '^0.1.0' }] }
function createPreset(id: string, name: string, starter: boolean): WorkspacePreset {
  const base = createWorkspace(`workspace-${id}`, name)
  const workspace = starter ? { ...base, screens: base.screens.map((screen, index) => index === 0 ? { ...screen, layout: { containers: [PRESET_CONTAINER], stackOrder: [PRESET_CONTAINER.id] }, widgets: [PRESET_WIDGET] } : screen) } : base
  return { id, name, shareCode: encodeShare({ kind: 'workspace', workspace }).code }
}
/** Built-in Workspace presets delivered through the same versioned share format. */
export const WORKSPACE_PRESETS: readonly WorkspacePreset[] = [createPreset('blank', 'Blank Workspace', false), createPreset('starter', 'KPI Starter', true)]
