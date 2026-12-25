# Order Book Imbalance

Pane indicator implementing the Indicator Contract with module ID `order-book-imbalance`.

## Contract

| Field | Value |
| --- | --- |
| Identity | `order-book-imbalance` / `Order Book Imbalance` / `0.1.0` / `0xViz` |
| Input | `orderBook` extended data (`fields: ['bids', 'asks']`), one full Order Book snapshot per update |
| Parameters | `depth` (integer levels, default `10`, `1..100`); `upper` threshold (default `0.2`, `-1..1`); `lower` threshold (default `-0.2`, `-1..1`), requiring `lower < upper` |
| Output | `value` line series, `label: 'Order Book Imbalance'`, `kind: 'line'` |
| Placement | `pane` (separate vertical scale) |

## Definition, aggregation window and units

- **Imbalance definition:** `(bidVolume - askVolume) / (bidVolume + askVolume)`, where `bidVolume`
  and `askVolume` are the summed resting quantities of each side in the aggregation window. Output
  is a dimensionless ratio in `[-1, 1]`: `+1` means all displayed quantity is on the bid side,
  `-1` all on the ask side, and `0` balanced. Empty books (`bidVolume + askVolume === 0`) emit
  neutral `0`; one-sided books emit `+1` or `-1` without division by zero.
- **Aggregation window:** the top `depth` levels of each side of one full order book snapshot
  (bids from best descending, asks from best ascending per the Order Book contract). It is a
  per-snapshot depth window, not a time average. One point is emitted per snapshot timestamp;
  snapshots are ordered ascending by timestamp and a repeat timestamp replaces the earlier point.
- **Units:** prices are USDT per BTC and quantities are base asset BTC in the Order Book contract;
  the output is a unitless ratio. The `upper`/`lower` thresholds are configurable signal bounds in
  the same ratio units and do not change the emitted formula value.
- **Validation/edge rules:** `initialize(history)` replays `history.orderBook` snapshots with the same rules (empty history yields zero points); `update('orderBook', snapshot)` advances one snapshot. Empty and one-sided books emit `0` and `+/-1` safely. Unknown input keys, malformed snapshots (missing/non-integer timestamp, non-array bids/asks) and invalid parameters are rejected.

## Shared stream and calculation reuse

`createOrderBookImbalanceStream(engine)` composes the shared Order Book engine (`engine/orderBookEngine.ts`,
#33) with OBI calculations. Equivalent requests (same selection, stream settings and normalized
parameters) share one calculation and result object; differing parameters share the same raw Order
Book stream with distinct calculations. A late equivalent subscriber receives the current result,
listener errors are isolated, the shared stream stays open while any calculation remains, and the
last release stops the upstream subscription once. The generic indicator engine's raw-data binding
uses `DataType` trades/candles, so this module-level bridge provides the Order Book integration
without changing `contracts/` or `engine/`.

## Reference validation

`orderBookImbalance.test.ts` uses six fixed full-snapshot fixtures (depth `2` unless noted, quantities in BTC) with hand-computed expected ratios: balanced `T0` at depth 2 (`0`) and depth 3 (`1/15`, excluding deeper levels), bid-heavy (`0.5`), ask-heavy (`-0.6`), empty (`0`), bid-only (`1`) and ask-only (`-1`), plus default `depth 10` (`-899/1115` at `T0`), out-of-order/replacement updates, malformed parameters and shared Order Book engine stream composition. Tolerance is `|actual - expected| <= 1e-12 + 1e-12 * |expected|`, recorded in a `ValidationRecord`; observed max absolute error is near zero. Validation stays outside the browser bundle (test-only import). Run `node indicators/order-book-imbalance/orderBookImbalance.test.ts`.
