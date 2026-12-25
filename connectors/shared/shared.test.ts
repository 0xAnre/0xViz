// Deterministic shared CCXT convention and bundle-measurement checks; no network or CCXT import.
import { declareDataCapabilities, isCcxtCapabilitySupported, planCapabilityStrategy, type CcxtCapabilityRequirement, type CcxtCapabilitySurface } from './ccxtCapabilities.ts'
import { createCcxtLazyLoader, type CcxtExchange } from './ccxtLoader.ts'
import { compareBundleReports, measureBundle } from './bundleMeasure.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
const encoder = new TextEncoder()
class FakeExchange implements CcxtExchange {
  readonly config?: Record<string, unknown>
  constructor(config?: Record<string, unknown>) { this.config = config }
  close(): void {}
}

let imports = 0
const loader = createCcxtLazyLoader<FakeExchange>(async () => { imports += 1; return { default: FakeExchange } }, { enableRateLimit: true })
equal(imports, 0, 'import thunk is not called at construction')
const first = await loader.create(), second = await loader.create()
equal(imports, 1, 'module import runs once at first use')
check(first !== second && first instanceof FakeExchange, 'each create returns a fresh client')
same(first.config, { enableRateLimit: true }, 'constructor config is forwarded')
let concurrentImports = 0
const concurrent = createCcxtLazyLoader<FakeExchange>(async () => { concurrentImports += 1; return { default: FakeExchange } })
const [concurrentFirst, concurrentSecond] = await Promise.all([concurrent.create(), concurrent.create()])
equal(concurrentImports, 1, 'concurrent first uses share one module import')
check(concurrentFirst !== concurrentSecond, 'concurrent creates still return separate clients')
let attempts = 0
const retrying = createCcxtLazyLoader<FakeExchange>(async () => { attempts += 1; if (attempts === 1) throw new Error('import failed'); return { default: FakeExchange } })
let importError = ''
await retrying.create().catch((error: unknown) => { importError = messageOf(error) })
equal(importError, 'import failed', 'import failure propagates to the caller')
check((await retrying.create()) instanceof FakeExchange, 'failed import retries on the next create')
let invalidError = ''
await createCcxtLazyLoader<FakeExchange>(async () => ({ default: {} })).create().catch((error: unknown) => { invalidError = messageOf(error) })
equal(invalidError, 'CCXT exchange module must default-export a constructor.', 'non-constructor default export is rejected')

const requirement: CcxtCapabilityRequirement = { dataType: 'candles', feature: 'watchOHLCV', methods: ['watchOHLCV', 'unWatchOHLCV'] }
const supported: CcxtCapabilitySurface = { has: { watchOHLCV: true }, watchOHLCV() {}, unWatchOHLCV() {} }
const emulated: CcxtCapabilitySurface = { has: { watchOHLCV: 'emulated' }, watchOHLCV() {}, unWatchOHLCV() {} }
const missing: CcxtCapabilitySurface = { has: { watchOHLCV: true }, watchOHLCV() {} }
const unsupported: CcxtCapabilitySurface = { has: { watchOHLCV: false }, watchOHLCV() {}, unWatchOHLCV() {} }
equal(isCcxtCapabilitySupported(supported, requirement), true, 'declared feature and methods are supported')
equal(isCcxtCapabilitySupported(emulated, requirement), true, 'emulated CCXT support counts as supported')
equal(isCcxtCapabilitySupported(missing, requirement), false, 'missing required method is unsupported')
equal(isCcxtCapabilitySupported(unsupported, requirement), false, 'false feature flag is unsupported')
same(planCapabilityStrategy(supported, requirement, 'unused reason'), { mode: 'ccxt', dataType: 'candles', feature: 'watchOHLCV', methods: ['watchOHLCV', 'unWatchOHLCV'] }, 'CCXT First chooses CCXT even when a fallback reason is supplied')
same(planCapabilityStrategy(unsupported, requirement, '  native kline stream  '), { mode: 'native-fallback', dataType: 'candles', reason: 'native kline stream' }, 'unsupported capability with a reason plans native fallback')
let fallbackError = ''
try { planCapabilityStrategy(missing, requirement, '   ') } catch (error) { fallbackError = messageOf(error) }
equal(fallbackError, 'CCXT does not support candles (watchOHLCV); native fallback requires a documented reason.', 'unsupported capability without a reason throws')
const declared = declareDataCapabilities([{ dataType: 'trades', instruments: ['BTCUSDT'] }, { dataType: 'candles', instruments: ['ETHUSDT'] }, { dataType: 'trades', instruments: ['BTCUSDT', 'ETHUSDT'] }])
same(declared, [{ dataType: 'trades', instruments: ['BTCUSDT', 'ETHUSDT'] }, { dataType: 'candles', instruments: ['ETHUSDT'] }], 'capability declaration merges and de-duplicates instruments')
check(Object.isFrozen(declared) && Object.isFrozen(declared[0].instruments), 'declared capabilities are frozen')

const html = '<script type="module" src="/assets/index.js"></script><link rel="stylesheet" href="/assets/index.css">'
const appJs = encoder.encode('console.log("app")\n'.repeat(64)), appCss = encoder.encode('body{color:#fff}\n'.repeat(16))
const lazyJs = encoder.encode('export const lazy = 1\n'.repeat(32))
const baseline = await measureBundle(html, [{ path: 'assets/index.js', content: appJs }, { path: 'assets/index.css', content: appCss }, { path: 'assets/lazy.js', content: lazyJs }])
equal(baseline.chunks.length, 3, 'measures every supplied chunk')
equal(baseline.initialRawBytes, appJs.byteLength + appCss.byteLength, 'initial raw bytes include only index.html assets')
equal(baseline.totalRawBytes, appJs.byteLength + appCss.byteLength + lazyJs.byteLength, 'total raw bytes include every chunk')
equal(baseline.chunks.filter((chunk) => chunk.initial).length, 2, 'entry HTML JS/CSS assets are marked initial')
check(baseline.initialGzipBytes > 0 && baseline.initialGzipBytes < baseline.initialRawBytes, 'gzip bytes are measured and smaller than raw')
const repeat = await measureBundle(html, [{ path: 'assets/lazy.js', content: lazyJs }, { path: 'assets/index.css', content: appCss }, { path: 'assets/index.js', content: appJs }])
same(repeat, baseline, 'measurement is deterministic and input-order independent')
same(compareBundleReports(baseline, baseline), { initialRawBytes: 0, initialGzipBytes: 0, initialIdentical: true, added: [], removed: [], changed: [] }, 'identical builds have zero delta')
const current = await measureBundle(html, [{ path: 'assets/index.js', content: encoder.encode('console.log("app2")\n'.repeat(64)) }, { path: 'assets/index.css', content: appCss }, { path: 'assets/new-lazy.js', content: lazyJs }, { path: 'assets/font.woff2', content: appCss }])
const delta = compareBundleReports(baseline, current)
check(delta.initialRawBytes === current.initialRawBytes - baseline.initialRawBytes && delta.initialRawBytes > 0, 'initial raw delta reports entry byte change')
equal(delta.initialIdentical, false, 'changed initial chunk is not identical')
same(delta.added, ['assets/font.woff2', 'assets/new-lazy.js'], 'added chunks are listed')
same(delta.removed, ['assets/lazy.js'], 'removed chunks are listed')
same(delta.changed, ['assets/index.js'], 'changed chunks are listed')
console.log(`PASS: shared connector convention checks (${checks} assertions)`)
