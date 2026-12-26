/**
 * Deterministic dialog outside-click geometry checks: borders, degenerate rects,
 * non-finite coordinates and missing inputs for the shared DialogContent guard.
 * Run from the repo root: `node ui/primitives/dialog-outside-click.test.ts`.
 */
import { isPointInsideDialogPanel, type DialogPanelRect, type DialogPointerPosition } from './dialog-outside-click.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const eq = (actual: unknown, expected: unknown, message: string) =>
  check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)

const PANEL: DialogPanelRect = { left: 100, top: 100, right: 300, bottom: 260 }
const point = (clientX: number, clientY: number): DialogPointerPosition => ({ clientX, clientY })

eq(isPointInsideDialogPanel(point(200, 180), PANEL), true, 'accepts a point strictly inside the panel')
eq(isPointInsideDialogPanel(point(99, 180), PANEL), false, 'rejects a point left of the panel')
eq(isPointInsideDialogPanel(point(301, 180), PANEL), false, 'rejects a point right of the panel')
eq(isPointInsideDialogPanel(point(200, 99), PANEL), false, 'rejects a point above the panel')
eq(isPointInsideDialogPanel(point(200, 261), PANEL), false, 'rejects a point below the panel')

eq(isPointInsideDialogPanel(point(100, 180), PANEL), true, 'includes the left border')
eq(isPointInsideDialogPanel(point(300, 180), PANEL), true, 'includes the right border')
eq(isPointInsideDialogPanel(point(200, 100), PANEL), true, 'includes the top border')
eq(isPointInsideDialogPanel(point(200, 260), PANEL), true, 'includes the bottom border')
eq(isPointInsideDialogPanel(point(100, 100), PANEL), true, 'includes the top-left corner')
eq(isPointInsideDialogPanel(point(300, 260), PANEL), true, 'includes the bottom-right corner')

const zeroWidth = { left: 100, top: 100, right: 100, bottom: 260 }
const zeroHeight = { left: 100, top: 100, right: 300, bottom: 100 }
const zeroArea = { left: 0, top: 0, right: 0, bottom: 0 }
const inverted = { left: 300, top: 260, right: 100, bottom: 100 }
eq(isPointInsideDialogPanel(point(100, 180), zeroWidth), false, 'rejects a zero-width rect')
eq(isPointInsideDialogPanel(point(200, 100), zeroHeight), false, 'rejects a zero-height rect')
eq(isPointInsideDialogPanel(point(0, 0), zeroArea), false, 'rejects a zero-area rect')
eq(isPointInsideDialogPanel(point(200, 180), inverted), false, 'rejects an inverted rect')

eq(isPointInsideDialogPanel(point(Number.NaN, 180), PANEL), false, 'rejects a NaN x coordinate')
eq(isPointInsideDialogPanel(point(200, Number.NaN), PANEL), false, 'rejects a NaN y coordinate')
eq(isPointInsideDialogPanel(point(Number.POSITIVE_INFINITY, 180), PANEL), false, 'rejects a +Infinity x coordinate')
eq(isPointInsideDialogPanel(point(200, Number.NEGATIVE_INFINITY), PANEL), false, 'rejects a -Infinity y coordinate')

eq(isPointInsideDialogPanel(point(200, 180), { ...PANEL, left: Number.NaN }), false, 'rejects a NaN rect edge')
eq(isPointInsideDialogPanel(point(200, 180), { ...PANEL, bottom: Number.POSITIVE_INFINITY }), false, 'rejects an infinite rect edge')
eq(isPointInsideDialogPanel(null, PANEL), false, 'rejects a missing point')
eq(isPointInsideDialogPanel(point(200, 180), null), false, 'rejects a missing rect')
eq(isPointInsideDialogPanel(undefined, undefined), false, 'rejects missing point and rect')

console.log(`PASS: dialog outside-click geometry checks (${checks} assertions)`)
