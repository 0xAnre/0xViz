/** Versioned local My Widgets persistence through the #77 widget share format (sanitization, schema validation and
 * compatibility inputs reused). Malformed storage, quota failures and unavailable localStorage (memory fallback) never throw. */
import type { WidgetConfig } from '../core/model.ts'
import { browserStorage, type LayoutStorageLike, type StoredContainer } from '../layoutStorage.ts'
import { decodeShare, encodeShare } from '../sharing/share.ts'
import { PERSONAL_OWNERSHIP, type WidgetPresetDefinition } from './model.ts'
export const MY_WIDGETS_STORAGE_KEY = '0xviz-my-widgets', MY_WIDGETS_VERSION = 1, MY_WIDGETS_MAX_ENTRIES = 50
export interface MyWidgetRecord extends WidgetPresetDefinition { readonly shareCode: string }
export interface MyWidgetInput { readonly id?: string; readonly name: string; readonly description?: string; readonly container: StoredContainer; readonly widget: WidgetConfig }
export type MyWidgetSaveResult = { readonly ok: true; readonly record: MyWidgetRecord } | { readonly ok: false; readonly error: string }
export interface MyWidgetsStore { list(): readonly MyWidgetRecord[]; get(id: string): MyWidgetRecord | undefined; save(input: MyWidgetInput): MyWidgetSaveResult; remove(id: string): boolean; rename(id: string, name: string): boolean }
interface StoredRecord { readonly id: string; readonly name: string; readonly description: string; readonly shareCode: string }
interface Entry { readonly stored: StoredRecord; readonly record: MyWidgetRecord }
const ENVELOPE_KEYS = ['version', 'widgets'], ENTRY_KEYS = ['id', 'name', 'description', 'shareCode'], ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const hasOnlyKeys = (record: Record<string, unknown>, keys: readonly string[]): boolean => Object.keys(record).every((key) => keys.includes(key))
const cleanText = (value: unknown, maxLength: number): string | undefined => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLength) : undefined
const makeEntry = (stored: StoredRecord, container: StoredContainer, widget: WidgetConfig): Entry => ({
  stored, record: { kind: 'widget', id: stored.id, name: stored.name, description: stored.description, ownership: PERSONAL_OWNERSHIP, container, widget, shareCode: stored.shareCode },
})
function decodeEntry(value: unknown): Entry | null {
  if (!isRecord(value) || !hasOnlyKeys(value, ENTRY_KEYS)) return null
  const { id, name, description, shareCode } = value
  if (typeof id !== 'string' || !ID_PATTERN.test(id) || typeof shareCode !== 'string') return null
  const cleanName = cleanText(name, 80), cleanDescription = cleanText(description, 240)
  if (!cleanName || cleanDescription === undefined) return null
  const decoded = decodeShare(shareCode)
  if (!decoded.ok || decoded.share.kind !== 'widget' || !decoded.share.widget) return null
  return makeEntry({ id, name: cleanName, description: cleanDescription, shareCode }, decoded.share.widget.container, decoded.share.widget.widget)
}
function readEntries(storage: LayoutStorageLike): Entry[] {
  let raw: string | null
  try { raw = storage.getItem(MY_WIDGETS_STORAGE_KEY) } catch { return [] }
  if (!raw) return []
  let data: unknown
  try { data = JSON.parse(raw) } catch { return [] }
  if (!isRecord(data) || !hasOnlyKeys(data, ENVELOPE_KEYS) || data.version !== MY_WIDGETS_VERSION || !Array.isArray(data.widgets)) return []
  const entries: Entry[] = [], ids = new Set<string>()
  for (const candidate of data.widgets) {
    const entry = decodeEntry(candidate)
    if (!entry || ids.has(entry.stored.id)) continue
    ids.add(entry.stored.id); entries.push(entry)
    if (entries.length >= MY_WIDGETS_MAX_ENTRIES) break
  }
  return entries
}
const writeEntries = (storage: LayoutStorageLike, entries: readonly Entry[]): boolean => {
  try { storage.setItem(MY_WIDGETS_STORAGE_KEY, JSON.stringify({ version: MY_WIDGETS_VERSION, widgets: entries.map((entry) => entry.stored) })); return true } catch { return false }
}
/** Creates a My Widgets store over injectable storage; absent storage falls back to memory, while operational read/write failures return empty lists or error results without throwing. */
export function createMyWidgetsStore(storage: LayoutStorageLike | null = browserStorage()): MyWidgetsStore {
  let memory = ''
  const resolved: LayoutStorageLike = storage ?? { getItem: () => (memory === '' ? null : memory), setItem: (_key, value) => { memory = value } }
  const entries = () => readEntries(resolved), list = () => entries().map((entry) => entry.record)
  return {
    list, get: (id) => list().find((record) => record.id === id),
    save(input) {
      const current = entries(), name = cleanText(input.name, 80), description = cleanText(input.description ?? '', 240), invalid = 'The widget configuration is invalid.'
      if (!name) return { ok: false, error: 'A widget name is required.' }
      if (description === undefined) return { ok: false, error: 'Widget description must be text.' }
      let encoded: string
      try { encoded = encodeShare({ kind: 'widget', container: input.container, widget: input.widget }).code } catch { return { ok: false, error: 'The widget configuration could not be saved.' } }
      const requestedId = input.id === undefined ? undefined : cleanText(input.id, 64)
      if (input.id !== undefined && (requestedId === undefined || !ID_PATTERN.test(requestedId))) return { ok: false, error: 'The widget identifier is invalid.' }
      const existing = requestedId === undefined ? -1 : current.findIndex((entry) => entry.stored.id === requestedId)
      if (existing < 0 && current.length >= MY_WIDGETS_MAX_ENTRIES) return { ok: false, error: `My Widgets is full (${MY_WIDGETS_MAX_ENTRIES} saved widgets).` }
      let id = requestedId
      if (id === undefined) { const ids = new Set(current.map((entry) => entry.stored.id)); let sequence = 1; while (ids.has(`my-widget-${sequence}`)) sequence += 1; id = `my-widget-${sequence}` }
      const decoded = decodeShare(encoded)
      if (!decoded.ok || decoded.share.kind !== 'widget' || !decoded.share.widget) return { ok: false, error: invalid }
      const entry = makeEntry({ id, name, description, shareCode: encoded }, decoded.share.widget.container, decoded.share.widget.widget)
      const next = existing < 0 ? [...current, entry] : current.map((candidate, index) => (index === existing ? entry : candidate))
      return writeEntries(resolved, next) ? { ok: true, record: entry.record } : { ok: false, error: 'Local storage rejected the save (quota or access denied).' }
    },
    remove(id) { const current = entries(), next = current.filter((entry) => entry.stored.id !== id); return next.length === current.length ? false : writeEntries(resolved, next) },
    rename(id, name) {
      const clean = cleanText(name, 80), current = entries()
      if (!clean || !current.some((entry) => entry.stored.id === id)) return false
      return writeEntries(resolved, current.map((entry) => entry.stored.id === id ? { ...entry, stored: { ...entry.stored, name: clean }, record: { ...entry.record, name: clean } } : entry))
    },
  }
}
