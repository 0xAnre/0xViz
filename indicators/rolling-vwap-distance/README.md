# Rolling VWAP Distance

Pane indicator implementing the Indicator Contract with module ID `rolling-vwap-distance`.

- **Inputs:** Candles (`close`) and upstream indicator `rolling-vwap` output field `value`.
- **Parameters:** none of its own; configure the Rolling VWAP `period` (default `20`) and candle binding on the upstream `vwap` indicator binding.
- **Formula:** `100 * (close - Rolling VWAP) / Rolling VWAP` at matching candle times.
- **Initialization/update:** `initialize` aligns candle closes with upstream Rolling VWAP history; `update` accepts either input in any order. Points emit only where a close and a non-zero finite Rolling VWAP value exist, sorted by time.
- **Composition:** consumes the shared Rolling VWAP calculation result; does not recompute volume-weighted prices.
- **Output/placement:** one line series `value` ("Rolling VWAP Distance"), `pane`.
- **Reference validation:** deterministic 12-candle fixture with upstream period `5`, exact-rational test-only oracle (`../rolling-vwap/referenceOracle.ts`, outside the browser bundle), tolerance `absolute 1e-9`, `relative 1e-12`, first valid index `4`. Run `node indicators/rolling-vwap-distance/rollingVwapDistance.test.ts`.
