/**
 * Workspace drawing persistence: versioned DrawingRecord geometry stored in
 * `workspace.settings.drawings`, scoped by chart Widget instance ID.
 */
import { DRAWING_RECORD_VERSION, type AnalysisSettings, type Drawing, type DrawingPoint, type DrawingRecord } from '../../contracts/index.ts'
import type { JsonObject, JsonValue, Workspace } from '../core/model.ts'

export const WORKSPACE_DRAWINGS_VERSION = 1
export const WORKSPACE_DRAWINGS_KEY = 'drawings'
export type DrawingScopes = Readonly<Record<string, readonly DrawingRecord[]>>
const SCOPE_KEYS = new Set(['version', 'scopes']), RECORD_KEYS = new Set(['version', 'id', 'toolId', 'points', 'settings', 'visible', 'locked']), POINT_KEYS = new Set(['time', 'price'])
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const hasOnlyKeys = (value: Record<string, unknown>, allowed: Set<string>): boolean => Object.keys(value).every((key) => allowed.has(key))
const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

function parsePoint(value: unknown): DrawingPoint | null {
  return isRecord(value) && hasOnlyKeys(value, POINT_KEYS) && isFiniteNumber(value.time) && isFiniteNumber(value.price) ? { time: value.time, price: value.price } : null
}
function parseSettings(value: unknown): AnalysisSettings | null {
  if (!isRecord(value)) return null
  const settings: Record<string, string | number | boolean> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype' || !(typeof entry === 'string' || typeof entry === 'boolean' || isFiniteNumber(entry))) return null
    settings[key] = entry
  }
  return settings
}
function parseRecord(value: unknown): DrawingRecord | null {
  if (!isRecord(value) || !hasOnlyKeys(value, RECORD_KEYS) || value.version !== DRAWING_RECORD_VERSION || !isNonEmptyString(value.id) || !isNonEmptyString(value.toolId) || !Array.isArray(value.points) || value.points.length === 0 || typeof value.visible !== 'boolean' || typeof value.locked !== 'boolean') return null
  const points: DrawingPoint[] = []
  for (const entry of value.points) { const point = parsePoint(entry); if (!point) return null; points.push(point) }
  const settings = parseSettings(value.settings)
  return settings ? { version: DRAWING_RECORD_VERSION, id: value.id, toolId: value.toolId, points, settings, visible: value.visible, locked: value.locked } : null
}
/** Parses untrusted persisted records; malformed, unknown-version or duplicate-ID records are dropped. */
export function parseDrawingRecords(raw: unknown): readonly DrawingRecord[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>(), records: DrawingRecord[] = []
  for (const entry of raw) {
    const record = parseRecord(entry)
    if (!record || seen.has(record.id)) continue
    seen.add(record.id); records.push(record)
  }
  return records
}
/** Serializes drawings as versioned, plain-JSON DrawingRecords without shared mutable references. */
export function serializeDrawingRecords(drawings: readonly Drawing[]): readonly DrawingRecord[] {
  return drawings.map((drawing) => ({ version: DRAWING_RECORD_VERSION, id: drawing.id, toolId: drawing.toolId, points: drawing.points.map(({ time, price }) => ({ time, price })), settings: { ...drawing.settings }, visible: drawing.visible, locked: drawing.locked }))
}
/** Parses per-chart drawing scopes from `workspace.settings.drawings`; invalid payloads restore empty. */
export function parseDrawingScopes(raw: unknown): DrawingScopes {
  if (!isRecord(raw) || !hasOnlyKeys(raw, SCOPE_KEYS) || raw.version !== WORKSPACE_DRAWINGS_VERSION || !isRecord(raw.scopes)) return {}
  const scopes: Record<string, readonly DrawingRecord[]> = {}
  for (const [scopeId, value] of Object.entries(raw.scopes)) {
    if (!isNonEmptyString(scopeId) || !Array.isArray(value)) continue
    const records = parseDrawingRecords(value)
    if (records.length > 0 || value.length === 0) scopes[scopeId] = records
  }
  return scopes
}
/** Serializes scopes to plain JSON settings, dropping invalid or empty collections. */
export function serializeDrawingScopes(scopes: DrawingScopes): JsonObject {
  const json: Record<string, JsonValue> = {}
  for (const [scopeId, records] of Object.entries(scopes)) {
    if (!isNonEmptyString(scopeId)) continue
    const clean = parseDrawingRecords(serializeDrawingRecords(records))
    if (clean.length > 0) json[scopeId] = clean as unknown as JsonValue
  }
  return { version: WORKSPACE_DRAWINGS_VERSION, scopes: json }
}
/** Reads persisted drawing records for one chart Widget instance from a Workspace. */
export const readWorkspaceDrawings = (workspace: Pick<Workspace, 'settings'>, scopeId: string): readonly DrawingRecord[] =>
  parseDrawingScopes(workspace.settings[WORKSPACE_DRAWINGS_KEY])[scopeId] ?? []
/** Returns a Workspace copy with one chart Widget instance's drawings replaced, preserving other settings and scopes. */
export function applyWorkspaceDrawings(workspace: Workspace, scopeId: string, drawings: readonly Drawing[]): Workspace {
  if (!isNonEmptyString(scopeId)) return workspace
  const scopes: Record<string, readonly DrawingRecord[]> = { ...parseDrawingScopes(workspace.settings[WORKSPACE_DRAWINGS_KEY]) }
  const records = parseDrawingRecords(serializeDrawingRecords(drawings))
  if (records.length === 0) delete scopes[scopeId]; else scopes[scopeId] = records
  return { ...workspace, settings: { ...workspace.settings, [WORKSPACE_DRAWINGS_KEY]: serializeDrawingScopes(scopes) } }
}
