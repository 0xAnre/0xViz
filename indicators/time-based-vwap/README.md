# Time-Based VWAP with bands

Browser-side Time-Based VWAP overlay implementing the Indicator Contract. It consumes Candles with
volume, computes anchored VWAP plus volume-weighted standard-deviation bands, and reuses the shared
calculation engine (identical module, inputs and parameters share one calculation). No dependencies;
reference tooling is not bundled with the browser module.

## Contract

- Identity: `time-based-vwap`, display name `Time-Based VWAP`, version `0.1.0`, author `0xViz`.
- Placement: `overlay` (candle price pane). Outputs line series `vwap`, `upper`, `lower`; point time
  is candle `openTime`.
- Input: `candles` data (`openTime`, `high`, `low`, `close`, `volume`).
- Parameters and defaults:

| Key | Type | Default | Domain |
| --- | --- | --- | --- |
| `anchor` | select | `D` | `D`, `W`, `M`, `Q`, `Y` |
| `bandMultiplier` | number | `1` | non-negative finite number |

## Formula, anchors and reset semantics

- Typical price `tp = (high + low + close) / 3`.
- Anchored VWAP: cumulative `sum(volume * tp) / sum(volume)` within the active anchor period.
- Bands: `vwap +/- bandMultiplier * stdev`, where `stdev` is the volume-weighted population standard
  deviation of typical price in the active period: `sqrt(sum(volume * (tp - vwap)^2) / sum(volume))`,
  maintained by weighted Welford updates. Bands reset with VWAP.
- Anchors use UTC calendar periods based on candle `openTime`: `D` UTC day; `W` Monday-Sunday UTC week
  (pandas `W-SUN`); `M` calendar month; `Q` calendar quarter (Jan-Mar, Apr-Jun, Jul-Sep, Oct-Dec);
  `Y` calendar year. When the period key changes, cumulative weight, mean and variance reset to zero
  with no carry-over from the previous period.
- First valid value: the first candle whose anchored period cumulative volume is greater than zero.
  Zero cumulative volume emits no point (never `NaN`); a zero-volume candle after positive volume in
  the same period emits the unchanged VWAP and bands.
- `initialize` sorts and deduplicates history by `openTime` (last wins) and replays it in order.
  `update` appends later candles incrementally, revises the last candle in place when `openTime`
  matches (pop its point, restore the state before it, recompute), and rebuilds sorted output for an
  earlier out-of-order revision. Wrong input key, non-candle values, non-finite candle fields,
  negative volume, unknown anchors and negative multipliers are rejected.

## Reference validation

- Reference: `pandas-ta-classic 0.9.0` (commit `91b97c32da6fab453d3913f5b006bb3d05493643`),
  `vwap(high, low, close, volume, anchor)` for the VWAP line; bands use the documented formula with
  an independent two-pass reference computation. The reference tooling stays outside the browser
  bundle and is not a project dependency.
- Fixture: `referenceFixture.ts` holds 12 deterministic hourly candles crossing day, week, month,
  quarter and year boundaries, with expected `vwap`, `upper` and `lower` for every anchor,
  `firstValidIndex: 0` and 180 compared values.
- Tolerance: `|actual - expected| <= absolute 1e-6 + relative 1e-9 * |expected|`; the test records the
  observed maximum absolute error (`4.897e-9` at this head).
- Run `node indicators/time-based-vwap/timeBasedVwap.test.ts`: contract metadata, D/W/M/Q/Y reference
  validation, UTC boundary resets, revisions, warm-up/zero-volume, band multiplier, malformed inputs
  and shared indicator-engine calculation reuse.
