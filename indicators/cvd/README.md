# CVD — Cumulative Volume Delta

Indicator module implementing the `Indicator` contract (`contracts/indicator.ts`) in the browser.

## Contract

| Field | Value |
| --- | --- |
| Identity | `cvd` / `CVD` / `0.1.0` / `0xViz` (`CVD_IDENTITY`) |
| Input | `trades` — Trades data (`fields: ['quantity', 'side']`); `timestamp` is the point time, `price` is unused |
| Parameters | `startTime` (number, UTC milliseconds, default `0`, min `0`); trades with `timestamp < startTime` are ignored |
| Output | `value` line series, `label: 'CVD'`, `kind: 'line'` |
| Placement | `pane` (separate vertical scale) |

## Formula and initialization

`side` is the Trades contract aggressor/initiating side: `buy` is buyer-initiated (taker buy) and
`sell` is seller-initiated (taker sell). Each accepted trade contributes `+quantity` for `buy` and
`-quantity` for `sell`; the series value is the cumulative sum from the zero baseline. Trades with
the same timestamp aggregate into one point, and points stay strictly ascending by time: an
out-of-order trade is inserted at its timestamp and all later cumulative values shift by its delta.

`initialize(history)` seeds from `history.trades` using the same rules (empty history yields zero
points). `update('trades', trade)` advances one trade at a time. State is per
`createCalculation(parameters)` call, so the shared indicator engine (`engine/indicatorEngine.ts`)
computes once per distinct module, inputs, parameters and data selection and reuses that result.

## Missing or malformed sides rule

A value contributes only when `side` is exactly `'buy'` or `'sell'`, `quantity` is a finite
positive number, and `timestamp` is a finite safe integer `>= 0`. Any other value — missing side,
unknown or case-variant side (`'BUY'`), missing or invalid quantity or timestamp — is ignored: no
delta, no point, cumulative value unchanged.

## Data path verification

The merged Binance USD-M connector (`connectors/binance/connector.ts`, #16) already provides the
initiating side: `normaliseCcxtTrade` requires `side` to be `'buy'` or `'sell'` and drops malformed
sides, mapping CCXT unified trade `side` (derived from Binance `isBuyerMaker`, reversed to the taker
direction). No connector change was required.

## Reference validation

`cvd.test.ts` uses a deterministic six-trade fixture with known initiating sides and hand-computed
cumulative buyer-minus-seller values (five timestamped points), a negative cumulative case, a
same-timestamp aggregation, an out-of-order check, a `startTime` filter check, malformed side cases
and shared engine/Trades-stream reuse. Tolerance is `|actual - expected| <= 1e-9 + 1e-9 * |expected|`
(recorded in a `ValidationRecord`; max absolute error is expected to be near zero). Run with
`node indicators/cvd/cvd.test.ts`. Validation stays outside the browser bundle (test-only import).
