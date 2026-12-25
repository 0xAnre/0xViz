/** Deterministic anchored VWAP reference fixture reusing the #30 12-candle Time-Based VWAP candle set unchanged. */
import type { Candle, DrawingPoint } from '../../../contracts/index.ts'
import { VWAP_REFERENCE_FIXTURE } from '../../../indicators/time-based-vwap/referenceFixture.ts'

const HOUR = 3_600_000
export interface AnchoredVwapExpected { readonly vwap: readonly number[]; readonly upper: readonly number[]; readonly lower: readonly number[] }
export interface AnchoredVwapFixtureCase { readonly id: string; readonly point: DrawingPoint; readonly startIndex: number; readonly expected: AnchoredVwapExpected }

export const ANCHORED_VWAP_FIXTURE: {
  readonly reference: string; readonly tolerance: { readonly absolute: number; readonly relative: number }
  readonly candles: readonly Candle[]; readonly anchors: readonly AnchoredVwapFixtureCase[]
} = {
  reference: 'Independent two-pass volume-weighted population VWAP/band reference computation on the #30 deterministic 12-candle fixture; conventions aligned with Time-Based VWAP (#30), no calendar resets.',
  tolerance: VWAP_REFERENCE_FIXTURE.tolerance,
  candles: VWAP_REFERENCE_FIXTURE.candles.map(({ openTime, high, low, close, volume }): Candle => ({ openTime, closeTime: openTime + HOUR, venue: 'fixture', symbol: 'BTCUSDT', timeframe: '1h', open: close, high, low, close, volume })),
  anchors: [
    {
      id: 'first', point: { time: 1704060000000, price: 42050 }, startIndex: 0,
      expected: {
        vwap: [42016.66666667, 42083.33333333, 42191.66666667, 42236.66666667, 42385.83333333, 42455.20833333, 42686.29385965, 42775.98039216, 43011.71875, 43323.42143906, 43364.58333333, 43587.37179487],
        upper: [42016.66666667, 42130.47378541, 42305.01225424, 42372.23132938, 42669.62095932, 42789.89332538, 43168.01797286, 43300.77713427, 43832.2542273, 44373.39912899, 44439.57853013, 44788.38086786],
        lower: [42016.66666667, 42036.19288126, 42078.32107909, 42101.10200395, 42102.04570734, 42120.52334129, 42204.56974644, 42251.18365005, 42191.1832727, 42273.44374913, 42289.58813654, 42386.36272189],
      },
    },
    {
      id: 'mid', point: { time: 1709247600000, price: 42900 }, startIndex: 4,
      expected: {
        vwap: [42833.33333333, 42898.1981982, 43124.24242424, 43201.75438596, 43508.54700855, 43859.64912281, 43903.3970276, 44134.95495495],
        upper: [42833.33333333, 42991.82256617, 43351.1252066, 43461.41536246, 44187.64973266, 44735.47481158, 44798.28448579, 45125.03961831],
        lower: [42833.33333333, 42804.57383022, 42897.35964189, 42942.09340947, 42829.44428443, 42983.82343403, 43008.50956941, 43144.8702916],
      },
    },
    {
      id: 'year', point: { time: 1735689600000, price: 45100 }, startIndex: 9,
      expected: {
        vwap: [45033.33333333, 45058.33333333, 45212.74509804],
        upper: [45033.33333333, 45124.47711611, 45404.14767926],
        lower: [45033.33333333, 44992.18955055, 45021.34251682],
      },
    },
    {
      id: 'between', point: { time: 1704060000001, price: 42050 }, startIndex: 1,
      expected: {
        vwap: [42116.66666667, 42226.66666667, 42270.51282051, 42426.85185185, 42498.20261438, 42733.45070423, 42823.4375, 43066.39194139, 43383.640553, 43425.3003003, 43650.2],
        upper: [42116.66666667, 42316.48129057, 42382.82226904, 42696.40445837, 42818.03463441, 43196.69898432, 43327.75668105, 43874.40181828, 44418.50261421, 44484.61207043, 44832.35385538],
        lower: [42116.66666667, 42136.85204276, 42158.20337198, 42157.29924533, 42178.37059434, 42270.20242413, 42319.11831895, 42258.3820645, 42348.77849178, 42365.98853017, 42468.04614462],
      },
    },
    { id: 'after-last', point: { time: 1736121600001, price: 45500 }, startIndex: 12, expected: { vwap: [], upper: [], lower: [] } },
  ],
}
