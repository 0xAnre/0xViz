/** Deterministic FRVP reference fixture: 12 hourly candles with independently computed exact-rational expectations. */
import type { Candle } from '../../../contracts/index.ts'
const HOUR = 3_600_000, T0 = 1_704_067_200_000
const rows: readonly (readonly [number, number, number, number])[] = [
  [42100, 41900, 42050, 10], [42200, 42000, 42150, 20], [42400, 42150, 42350, 30], [42500, 42300, 42450, 15],
  [43000, 42600, 42900, 25], [43200, 42800, 43100, 12], [42850, 42850, 42850, 8], [43500, 43100, 43400, 40],
  [43700, 43300, 43600, 18], [43800, 43400, 43700, 0], [45000, 44600, 44900, 22], [45200, 44800, 45100, 35],
]
const candles: readonly Candle[] = rows.map(([high, low, close, volume], index) => ({
  openTime: T0 + index * HOUR, closeTime: T0 + (index + 1) * HOUR, venue: 'reference-fixture', symbol: 'BTCUSDT', timeframe: '1h', open: index === 0 ? 42000 : rows[index - 1][2], high, low, close, volume,
}))
export const FRVP_FIXTURE = {
  reference: 'exact-rational Fraction reference oracle: uniform candle high-low volume allocation, contiguous equal-width price buckets, POC as max-volume bucket (lowest index on tie), 70% value area expanding to the greater adjacent bucket (upper on tie)',
  units: 'price and bucket bounds in quote units; candle volume, bucket volume and value-area volume in base units; bucket size in price units',
  tolerance: { absolute: 1e-6, relative: 1e-9 },
  candles,
  cases: [
    { id: 'full-range', fromTime: T0, toTime: T0 + 11 * HOUR, buckets: 24, valueAreaPercent: 70, expected: {
      candleCount: 12, lowPrice: 41900, highPrice: 45200, totalVolume: 235, bucketSize: 137.5, pocIndex: 3, pocPrice: 42381.25,
      valueAreaLowIndex: 0, valueAreaHighIndex: 11, valueAreaVolume: 171.25, val: 41900, vah: 43550,
      bucketVolumes: [10.625, 19.875, 19.9375, 20.8125, 3.75, 7.8125, 18.46875, 12.71875, 7.875, 15.625, 18.8125, 14.9375, 6.1875, 0.5625, 0, 0, 0, 0, 0, 2.75, 7.5625, 18.5, 16.15625, 12.03125],
    } },
    { id: 'sub-range', fromTime: T0 + 2 * HOUR, toTime: T0 + 8 * HOUR, buckets: 8, valueAreaPercent: 70, expected: {
      candleCount: 7, lowPrice: 42150, highPrice: 43700, totalVolume: 148, bucketSize: 193.75, pocIndex: 6, pocPrice: 43409.375,
      valueAreaLowIndex: 1, valueAreaHighIndex: 7, valueAreaVolume: 121.46875, val: 42343.75, vah: 43700,
      bucketVolumes: [26.53125, 18.46875, 8.203125, 23.859375, 12.375, 22.375, 27.46875, 8.71875],
    } },
  ],
}
