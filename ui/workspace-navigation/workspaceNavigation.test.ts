/** Deterministic Workspace/Screen navigation checks: `node ui/workspace-navigation/workspaceNavigation.test.ts`. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { createDefaultWorkspaceConfig, SCREEN_COUNT, type WorkspaceConfig } from '../../workspace/core/index.ts'
import type { StoredLayout } from '../../workspace/layoutStorage.ts'
import {
  createEmptyWorkspace, createScreenNavigationSequenceHandler, deleteWorkspace, duplicateWorkspace, isEditableKeyboardTarget,
  isValidScreenIndex, nearestScreenIndex, renameWorkspace, resolveActiveWorkspace, resolveLockedScreenScrollTop,
  selectWorkspace, updateScreenLayout,
} from './controller.ts'
let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const eq = (actual: unknown, expected: unknown, message: string): void =>
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => eq(JSON.stringify(actual), JSON.stringify(expected), message)

const layout: StoredLayout = { containers: [{ id: 'container-1', title: 'Container 1', x: 0, y: 0, w: 12, h: 18 }], stackOrder: ['container-1'] }
const defaults: WorkspaceConfig = createDefaultWorkspaceConfig()
// Create empty Workspace, switch, rename, duplicate, delete and Screen layout updates.
const created = createEmptyWorkspace(defaults), newWorkspace = resolveActiveWorkspace(created)
eq(created.workspaces.length, 2, 'create appends a Workspace'); eq(created.activeWorkspaceId, 'workspace-2', 'create activates the new Workspace')
eq(newWorkspace.name, 'Workspace 2', 'new Workspace is named by sequence'); eq(newWorkspace.screens.length, SCREEN_COUNT, 'new Workspace has nine Screens')
check(newWorkspace.screens.every((screen) => screen.layout.containers.length === 0), 'new Workspace Screens are empty')
check(newWorkspace.screens[0].layout !== defaults.workspaces[0].screens[0].layout, 'new Workspace owns independent layouts')
const second = createEmptyWorkspace(created); eq(second.workspaces[2]?.id, 'workspace-3', 'next Workspace id increments')
const switched = selectWorkspace(second, 'workspace-1'); eq(switched.activeWorkspaceId, 'workspace-1', 'switch activates an existing Workspace')
check(selectWorkspace(switched, 'missing') === switched, 'unknown switch is a no-op')
const renamed = renameWorkspace(created, 'workspace-2', '  Research  ')
eq(renamed.workspaces[1]?.name, 'Research', 'rename trims the name'); eq(renamed.workspaces[1]?.screens.length, SCREEN_COUNT, 'rename preserves Screens')
check(renameWorkspace(renamed, 'workspace-2', '   ') === renamed, 'blank rename is a no-op'); check(renameWorkspace(renamed, 'missing', 'X') === renamed, 'unknown rename is a no-op')
const laidOut = updateScreenLayout(renamed, 'workspace-2', 0, layout), laidOutWorkspace = resolveActiveWorkspace(laidOut)
same(laidOutWorkspace.screens[0]?.layout, layout, 'Screen layout is updated'); eq(laidOutWorkspace.screens[1]?.layout.containers.length, 0, 'other Screens keep their layout')
check(updateScreenLayout(laidOut, 'workspace-2', 0, layout) === laidOut, 'identical layout is a no-op')
check(updateScreenLayout(laidOut, 'workspace-2', 9, layout) === laidOut, 'out-of-range Screen is ignored'); check(updateScreenLayout(laidOut, 'missing', 0, layout) === laidOut, 'unknown Workspace layout is ignored')
const duplicated = duplicateWorkspace(laidOut, 'workspace-2'), copy = resolveActiveWorkspace(duplicated)
eq(duplicated.activeWorkspaceId, 'workspace-3', 'duplicate activates the copy'); eq(copy.name, 'Research copy', 'duplicate names the copy')
eq(copy.screens.length, SCREEN_COUNT, 'duplicate has nine Screens'); same(copy.screens[0]?.layout, layout, 'duplicate copies Screen layout')
check(copy.screens[0]?.layout !== laidOutWorkspace.screens[0]?.layout, 'duplicate layout is independent'); check(copy.screens[0]?.id !== laidOutWorkspace.screens[0]?.id, 'duplicate Screen ids are unique')
const editedCopy = updateScreenLayout(duplicated, 'workspace-3', 0, { containers: [], stackOrder: [] })
eq(laidOutWorkspace.screens[0]?.layout.containers.length, 1, 'editing the copy leaves the original intact'); eq(resolveActiveWorkspace(editedCopy).screens[0]?.layout.containers.length, 0, 'copy edit applies only to the copy')
check(deleteWorkspace(defaults, 'workspace-1') === defaults, 'the last Workspace cannot be deleted')
const deletedActive = deleteWorkspace(second, 'workspace-3'); eq(deletedActive.activeWorkspaceId, 'workspace-2', 'deleting the active Workspace activates its previous neighbor'); eq(deletedActive.workspaces.length, 2, 'delete removes the Workspace')
const deletedOther = deleteWorkspace(switched, 'workspace-2'); eq(deletedOther.activeWorkspaceId, 'workspace-1', 'deleting an inactive Workspace keeps the active one'); check(deleteWorkspace(deletedOther, 'missing') === deletedOther, 'missing delete is a no-op')
// Screen bounds, scroll alignment and Screen Lock math.
eq(isValidScreenIndex(0), true, 'Screen 1 valid'); eq(isValidScreenIndex(8), true, 'Screen 9 valid'); eq(isValidScreenIndex(-1), false, 'negative Screen invalid'); eq(isValidScreenIndex(9), false, 'Screen 10 invalid'); eq(isValidScreenIndex(1.5), false, 'fractional Screen invalid')
eq(nearestScreenIndex(100, 250), 3, 'nearest Screen rounds the offset'); eq(nearestScreenIndex(100, -50), 0, 'nearest Screen clamps low'); eq(nearestScreenIndex(100, 950), 8, 'nearest Screen clamps high'); eq(nearestScreenIndex(0, 50), 0, 'zero viewport falls back to Screen 1')
eq(resolveLockedScreenScrollTop(100, 900, 4), 400, 'locked scroll is the active Screen top'); eq(resolveLockedScreenScrollTop(100, 500, 4), 400, 'locked scroll clamps to max scroll'); eq(resolveLockedScreenScrollTop(100, 900, 9), 0, 'locked scroll rejects invalid Screen')
// Two-key `m` then 1–9 sequence with injected timers, editable-field and modifier guards.
const clock = () => {
  let next = 1; const callbacks = new Map<number, () => void>(), delays: number[] = []
  return {
    timers: { setTimeout(callback: () => void, delayMs: number) { delays.push(delayMs); const id = next++; callbacks.set(id, callback); return id }, clearTimeout(handle: unknown) { callbacks.delete(handle as number) } },
    delays, pending: () => callbacks.size, fire() { const queued = [...callbacks.values()]; callbacks.clear(); for (const callback of queued) callback() },
  }
}
const key = (value: string, extra: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; target: EventTarget | null }> = {}) =>
  ({ key: value, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, target: null, ...extra })
const fake = clock(), sequence = createScreenNavigationSequenceHandler({ timers: fake.timers })
eq(sequence.handleKeyDown(key('1')), null, 'digit without m does nothing'); eq(sequence.handleKeyDown(key('m')), null, 'm arms the sequence')
eq(sequence.handleKeyDown(key('Shift')), null, 'modifier-only key keeps the sequence armed'); eq(sequence.handleKeyDown(key('5')), 4, 'm then 5 selects Screen 5 index 4')
eq(sequence.handleKeyDown(key('9')), null, 'sequence disarms after a digit'); eq(fake.delays[0], 500, 'sequence uses the default 500ms timeout')
sequence.handleKeyDown(key('m')); fake.fire(); eq(fake.pending(), 0, 'timeout clears the pending sequence'); eq(sequence.handleKeyDown(key('2')), null, 'expired sequence ignores the digit')
sequence.handleKeyDown(key('m')); eq(sequence.handleKeyDown(key('x')), null, 'unrelated key cancels the sequence'); eq(sequence.handleKeyDown(key('3')), null, 'cancelled sequence ignores the digit')
sequence.handleKeyDown(key('m')); eq(sequence.handleKeyDown(key('4', { ctrlKey: true })), null, 'modified digit is ignored')
eq(sequence.handleKeyDown(key('m', { metaKey: true })), null, 'modified m is ignored'); eq(sequence.handleKeyDown(key('1')), null, 'modified m does not arm the sequence')
sequence.handleKeyDown(key('m')); eq(sequence.handleKeyDown(key('2', { target: { tagName: 'INPUT' } as unknown as EventTarget })), null, 'editable target is ignored and clears the sequence'); eq(sequence.handleKeyDown(key('3')), null, 'cleared sequence ignores the next digit')
eq(isEditableKeyboardTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget), true, 'textarea target is editable'); eq(isEditableKeyboardTarget({ isContentEditable: true } as unknown as EventTarget), true, 'contenteditable target is editable'); eq(isEditableKeyboardTarget(null), false, 'null target is not editable')
sequence.dispose(); eq(fake.pending(), 0, 'dispose clears the pending timer')

// Header navigation markup and manual Tool Container sizing through the shared Canvas helper.
const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { WorkspaceNavigationShell, WorkspaceHeaderControls, ScreenNavigation } = await server.ssrLoadModule('/ui/workspace-navigation/WorkspaceNavigation.tsx')
  const { TooltipProvider } = await server.ssrLoadModule('/ui/primitives/tooltip.tsx')
  const { appendToolContainer } = await server.ssrLoadModule('/canvas/Canvas.tsx')
  const { HOSTED_TOOLS } = await server.ssrLoadModule('/container/Container.tsx')
  const workspace = resolveActiveWorkspace(defaults), render = (component: unknown, props: unknown): string => renderToStaticMarkup(createElement(component as never, props as never))
  const nav = {
    config: defaults, activeWorkspaceId: defaults.activeWorkspaceId, activeWorkspace: workspace, activeScreenIndex: 0, screenLocked: false,
    selectWorkspace() {}, createEmptyWorkspace() {}, renameWorkspace() {}, duplicateWorkspace() {}, deleteWorkspace() {}, updateScreenLayout() {},
    setActiveScreen() { return true }, navigateToScreen() { return true }, setScreenLock() {}, toggleScreenLock() {}, flush() {},
  }
  const shellHtml = render(WorkspaceNavigationShell, { controller: nav, renderScreen: () => createElement('div') })
  check(shellHtml.includes('data-workspace-scroller=""') && shellHtml.includes('data-workspace-screen="9"'), 'Navigation shell keeps the nine-Screen scroller')
  check(!shellHtml.includes('data-workspace-rail') && !shellHtml.includes('data-screen-rail') && !shellHtml.includes('data-workspace-actions'), 'Navigation shell renders no side rails or Workspace actions bar')
  const headerHtml = renderToStaticMarkup(createElement(TooltipProvider, null, createElement('div', null,
    createElement(WorkspaceHeaderControls, { controller: nav, workspace }), createElement(ScreenNavigation, { controller: nav }),
  )))
  check(headerHtml.includes('data-workspace-create=""') && headerHtml.includes('data-workspace-menu=""') && headerHtml.includes('aria-label="Workspace 1"'), 'Header exposes workspace icons, creation and compact actions menu')
  check(headerHtml.includes('data-screen-button="5"') && headerHtml.includes('data-screen-lock=""') && headerHtml.includes('aria-label="Go to Screen 1"'), 'Header exposes Screen 1–5 buttons and Screen Lock')
  let toolLayout: StoredLayout = { containers: [], stackOrder: [] }
  for (const tool of HOSTED_TOOLS) {
    const next = appendToolContainer(toolLayout, tool), added = next.containers[next.containers.length - 1]
    check(added.title === tool.identity.displayName && added.w === tool.defaultSize.w && added.h === tool.defaultSize.h && next.stackOrder.includes(added.id), `Manual ${tool.identity.displayName} Container uses Tool defaultSize`)
    toolLayout = next
  }
} finally { await server.close() }
console.log(`PASS: workspace navigation checks (${checks} assertions)`)
