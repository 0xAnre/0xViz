import type { Candle } from '../../contracts/index.ts'
/** Deterministic reference fixture and exact-rational reference oracle; test-only, outside the browser bundle. */
export const REFERENCE_PERIOD = 5
const T0 = 1_700_000_000_000, MINUTE = 60_000
const ROWS: readonly (readonly [number, number, number, number])[] = [
  [42020.5, 41985.25, 42005.75, 2.5], [42030, 41995, 42020.5, 1.75], [42035.25, 42005, 42010.25, 3],
  [42012, 41975.5, 41980.75, 2.25], [42015, 41978.5, 42010.5, 4], [42045.25, 42005, 42035, 1.5],
  [42052.5, 42018, 42025.25, 2.75], [42048, 42012.75, 42040.5, 3.5], [42062.25, 42028, 42032.75, 2],
  [42058, 42025.5, 42050.25, 1.25], [42078.5, 42042, 42070.25, 5], [42082, 42055.25, 42058.75, 2.4],
]
export const REFERENCE_CANDLES: readonly Candle[] = ROWS.map(([high, low, close, volume], index) => ({
  openTime: T0 + index * MINUTE, closeTime: T0 + (index + 1) * MINUTE, venue: 'reference-fixture', symbol: 'BTCUSDT',
  timeframe: '1m', open: index === 0 ? 42000 : ROWS[index - 1][2], high, low, close, volume,
}))
function scaled(value: number): bigint { if (!Number.isInteger(value * 100)) throw new Error('Reference fixtures allow at most two decimal places.'); return BigInt(value * 100) }
function windowSums(candles: readonly Candle[], period: number, index: number): { weighted: bigint; volume: bigint } {
  const start = index - period + 1
  if (start < 0) throw new Error('Reference window requires a full warm-up.')
  let weighted = 0n, volume = 0n
  for (let cursor = start; cursor <= index; cursor += 1) {
    const candle = candles[cursor], candleVolume = scaled(candle.volume)
    weighted += (scaled(candle.high) + scaled(candle.low) + scaled(candle.close)) * candleVolume; volume += candleVolume
  }
  if (volume <= 0n) throw new Error('Reference window requires positive volume.')
  return { weighted, volume }
}
/** Exact-rational Rolling VWAP: sum(HLC3 * volume) / sum(volume) over the trailing window. */
export function referenceRollingVwap(candles: readonly Candle[], period: number, index: number): number {
  const { weighted, volume } = windowSums(candles, period, index)
  return Number(weighted) / (300 * Number(volume))
}
/** Exact-rational Rolling VWAP Distance: 100 * (close - vwap) / vwap against the same window. */
export function referenceRollingVwapDistance(candles: readonly Candle[], period: number, index: number): number {
  const { weighted, volume } = windowSums(candles, period, index)
  return (Number(3n * scaled(candles[index].close) * volume - weighted) * 100) / Number(weighted)
}
