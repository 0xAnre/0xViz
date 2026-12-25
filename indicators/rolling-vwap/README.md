# Rolling VWAP

Overlay indicator implementing the Indicator Contract with module ID `rolling-vwap`.

- **Inputs:** Candles (`high`, `low`, `close`, `volume`).
- **Parameters:** `period` (number, default `20`, min `1`, max `1000`); integer trailing candle window length.
- **Formula:** `HLC3 = (high + low + close) / 3`; `value = sum(HLC3 * volume, period) / sum(volume, period)` over the trailing window.
- **Initialization/update:** `initialize` seeds from ascending candle history; `update` appends or revises one candle. No point is emitted before the window holds `period` candles or while total window volume is zero; revising an older candle recomputes affected points in time order.
- **Output/placement:** one line series `value` ("Rolling VWAP"), `overlay`.
- **Reference validation:** deterministic 12-candle fixture, period `5`, exact-rational test-only oracle (`referenceOracle.ts`, outside the browser bundle), tolerance `absolute 1e-9`, `relative 1e-12`, first valid index `4`. Run `node indicators/rolling-vwap/rollingVwap.test.ts`.
