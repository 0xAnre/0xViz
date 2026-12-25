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
const CREDENTIAL_KEY = /api[-_]?(key|secret)|secret|token|password|passphrase|credential|authori[sz]ation|cookie|session|private[-_]?key|mnemonic|seed|bearer/i
const PERSONAL_KEY = /e[-_]?mail|phone|full[-_]?name|first[-_]?name|last[-_]?name|user[-_]?name|username|contact|profile|account|author|owner/i
const EXECUTABLE_KEY = /^(code|script|sourcecode|program|eval|handler|function|expression|javascript|js|exec|command|onclick|onload|innerhtml|href|src)$/i
const MARKET_KEY = /^(candles?|klines?|trades?|ohlcv|orderbook|quotes?|ticks?|bars?|series|prices?|history|market.*|payload|points|bids|asks)$/i
const WALLET_KEY = /wallet|address/i
const SECRET_VALUE = /\b(bearer\s+[A-Za-z0-9._~+/=-]{8,}|(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16})\b/i
const EXECUTABLE_VALUE = /javascript:|vbscript:|data:text\/html|<script|\beval\s*\(|=>|\bon(?:click|load|error|mouseover|focus|submit)\s*=/i
const EMAIL_VALUE = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i
const WALLET_VALUE = /\b0x[a-fA-F0-9]{40}\b|\bbc1[a-z0-9]{25,62}\b/
const forbiddenKey = (key: string, options: SanitizeOptions): boolean => key === '__proto__' || key === 'constructor' || key === 'prototype' ||
  (WALLET_KEY.test(key) && !options.includeWalletAddresses) || CREDENTIAL_KEY.test(key) || PERSONAL_KEY.test(key) || EXECUTABLE_KEY.test(key) || MARKET_KEY.test(key)
const forbiddenText = (value: string, options: SanitizeOptions): boolean => SECRET_VALUE.test(value) || EXECUTABLE_VALUE.test(value) ||
  EMAIL_VALUE.test(value) || (!options.includeWalletAddresses && WALLET_VALUE.test(value))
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
    if (Array.isArray(entry)) return entry.map((item, index) => walk(item, `${path}[${index}]`)).filter((item): item is JsonValue => item !== undefined)
    if (!isRecord(entry)) { removed.push(full(path)); return undefined }
    const result: Record<string, JsonValue> = {}
    for (const key of Object.keys(entry)) {
      const childPath = path ? `${path}.${key}` : key
      if (forbiddenKey(key, options)) { removed.push(full(childPath)); continue }
      const child = walk(entry[key], childPath); if (child !== undefined) result[key] = child
    }
    return result
  }
  return walk(value, '') as JsonObject
}
function sanitizeWidget(widget: WidgetConfig, options: SanitizeOptions, removed: string[], prefix: string): WidgetConfig {
  if (!isRecord(widget) || !Array.isArray(widget.requiredModules)) throw new ShareError('Malformed widget requiredModules.')
  return {
    containerId: safeId(widget.containerId, options), toolId: safeId(widget.toolId, options), settings: sanitizeSettings(widget.settings, options, removed, prefix),
    requiredModules: widget.requiredModules.map(({ id, version }) => ({ id: safeId(id, options), version: safeId(version, options) })),
    ...(widget.connectorId !== undefined ? { connectorId: safeId(widget.connectorId, options) } : {}), ...(widget.dataType !== undefined ? { dataType: safeId(widget.dataType, options) } : {}), ...(widget.instrument !== undefined ? { instrument: safeId(widget.instrument, options) } : {}),
  }
}
const validateWorkspace = (workspace: Workspace): Workspace | null => parseWorkspaceConfig(serializeWorkspaceConfig({ formatVersion: WORKSPACE_FORMAT_VERSION, activeWorkspaceId: workspace.id, workspaces: [workspace] }))?.workspaces[0] ?? null
const countWidgets = (workspace: Workspace): number => workspace.screens.reduce((total, screen) => total + screen.widgets.length, 0)
function sanitizeWidgetShare(container: StoredContainer, widget: WidgetConfig, options: SanitizeOptions, removed: string[]): WidgetShare {
  if (!isRecord(container) || !isRecord(widget)) throw new ShareError('Malformed widget share payload.')
  const safe: StoredContainer = { id: safeId(container.id, options), title: safeText(container.title, 'Widget', options, removed, 'container.title'), x: container.x, y: container.y, w: container.w, h: container.h }
  const base = createWorkspace('share-widget', 'Share Widget'), cleanWidget = sanitizeWidget(widget, options, removed, 'settings')
  const candidate: Workspace = { ...base, screens: base.screens.map((screen, index) => index === 0 ? { ...screen, layout: { containers: [safe], stackOrder: [safe.id] }, widgets: [cleanWidget] } : screen) }
  const validated = validateWorkspace(candidate), parsedContainer = validated?.screens[0].layout.containers[0], parsedWidget = validated?.screens[0].widgets[0]
  if (!validated || !parsedContainer || !parsedWidget || validated.screens[0].widgets.length !== 1) throw new ShareError('Invalid widget share payload.')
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
  const clean: Workspace = {
    id: safeId(workspace.id, options), name: safeText(workspace.name, 'Workspace', options, removed, 'workspace.name'),
    settings: sanitizeWorkspaceSettings(workspace.settings, options, removed),
    screens: (workspace.screens as readonly Screen[]).map((screen) => ({
      id: safeId(screen.id, options),
      layout: { containers: screen.layout.containers.map((c) => ({ id: safeId(c.id, options), title: safeText(c.title, 'Widget', options, removed, `layout.${safeId(c.id, options)}.title`), x: c.x, y: c.y, w: c.w, h: c.h })), stackOrder: [...screen.layout.stackOrder] },
      widgets: screen.widgets.map((w) => sanitizeWidget(w, options, removed, `widgets.${safeId(w.containerId, options)}.settings`)),
    })),
  }
  const validated = validateWorkspace(clean)
  if (!validated || countWidgets(validated) !== countWidgets(clean)) throw new ShareError('Invalid workspace share payload.')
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
      const widget = sanitizeWidgetShare(payload.container as unknown as StoredContainer, payload.widget as unknown as WidgetConfig, options, removed)
      const compatibility = validateCompatibility({ modules: widgetRequirements(widget.widget) }, options.registry)
      return { ok: true, share: { kind, widget, compatibility, canOpen: compatibility.compatible, removed, ...migrated } }
    }
    if (!isRecord(payload.workspace)) return fail('Malformed workspace share payload.')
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
