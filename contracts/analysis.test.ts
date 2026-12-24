// Deterministic shared analysis checks: placements, series, layers, validation records and JSON.
import type {
  AnalysisPoint, AnalysisSeries, AnalysisSeriesDescriptor, ChartPlacement,
  LayerAttachment, NumericTolerance, ReferenceDataset, ValidationRecord,
} from './index.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`)
  checks += 1
}
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`)
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)

const placements: readonly ChartPlacement[] = ['overlay', 'pane']
same(placements, ['overlay', 'pane'], 'placement distinguishes overlay price pane from separate pane')
const descriptor: AnalysisSeriesDescriptor = { key: 'value', label: 'EMA', kind: 'line' }
const points: readonly AnalysisPoint[] = [{ time: 1_700_000_000_000, value: 42_000.5 }, { time: 1_700_000_060_000, value: 42_010.25 }]
const series: AnalysisSeries = { key: descriptor.key, points }
same(descriptor, { key: 'value', label: 'EMA', kind: 'line' }, 'series descriptor names key, label and render kind')
check(points[0].time < points[1].time, 'series points are ascending by time')
same(JSON.parse(JSON.stringify({ descriptor, series })), { descriptor, series }, 'analysis series serializes as plain JSON without loss')

const overlay: LayerAttachment = { id: 'ema-13', moduleId: 'ema', placement: 'overlay', settings: { period: 13 }, visible: true }
const source = { connectorId: 'binance-usdm', dataType: 'candles' as const, instrument: 'BTCUSDT' }
const pane: LayerAttachment = {
  id: 'rsi-14', moduleId: 'rsi', placement: 'pane', settings: { period: 14, upper: 70, lower: 30 },
  visible: true, paneOrder: 1, source,
}
equal(overlay.placement, 'overlay', 'overlay layer attaches to the candle price pane')
equal(pane.placement, 'pane', 'pane layer attaches to a separate pane with its own scale')
same(pane.source, { connectorId: 'binance-usdm', dataType: 'candles', instrument: 'BTCUSDT' }, 'layer attachment binds an independent data source')
same(JSON.parse(JSON.stringify({ overlay, pane })), { overlay, pane }, 'layer attachments serialize as plain JSON without loss')

const dataset: ReferenceDataset = { id: 'btc-15m-1000-candles', reference: 'TA-Lib 0.4.0', sampleCount: 1000, field: 'close' }
const tolerance: NumericTolerance = { absolute: 1e-6, relative: 1e-9 }
const record: ValidationRecord = {
  moduleId: 'ema', version: '0.1.0', parameters: { period: 100 }, dataset, tolerance,
  firstValidIndex: 99, comparedCount: 901, maxAbsoluteError: 2.5e-7, passed: true,
}
equal(record.firstValidIndex + record.comparedCount, record.dataset.sampleCount, 'compared values follow the warm-up prefix of the reference dataset')
check(record.maxAbsoluteError <= record.tolerance.absolute + record.tolerance.relative * 42_000, 'recorded maximum error lies within the declared tolerance')
same(JSON.parse(JSON.stringify(record)), record, 'validation record serializes as plain JSON without loss')

console.log(`PASS: analysis contract checks (${checks} assertions)`)
