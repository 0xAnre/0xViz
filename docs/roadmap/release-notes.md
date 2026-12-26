# 0xViz Release Notes — Frozen Scope Candidate (Provisional)

**Status:** provisional release snapshot for the frozen approved 0xViz scope. **NOT MERGE-READY** until the
remaining `#129` minimal first-release patch merges, the candidate is refreshed, required checks are rerun and fresh
Tester and Reviewer 2 verdicts are obtained on the final PR head. This document does not publish a release, create
a tag or deploy a site. The approved minimum license/notice fixes (2026-12-26) are applied at the PR #140 head:
[THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) covers all 116 runtime dependency packages and the production
build emits `LICENSE` and `THIRD_PARTY_NOTICES.md` byte-identically into `dist/`.

**Candidate snapshot:** `71d950e4e227ce1439205f22ea4829681c612270` on `main` (2026-12-26). The PR #140 branch was
refreshed by merging `origin/main` into `task/016c-release-readiness` (merge commit
`12ff6b82bd0496810e41255d61f7666df6dfc7ef`) and updating these release documents. Product scope is frozen: no new
features, development tasks or refactors. See the [release readiness checklist](release-readiness-checklist.md),
[GitHub Pages readiness](github-pages-readiness.md), [MIT-0 license](../../LICENSE) and
[third-party notices](../../THIRD_PARTY_NOTICES.md).

## Release summary

0xViz is a browser-first, open-source crypto market workspace. Everything runs in the browser, exchange access is
read-only, no 0xViz account or application server is required, and layouts stay in browser storage. The approved
scope covers Canvas/Container widgets, four Tools, seven indicators, four drawing tools, chart layers, six
connectors, Workspace customization and sharing, the Extension SDK and static distribution paths.

The release context and distribution paths are documented in [Contributing](../../CONTRIBUTING.md), the
[user guide](../user-guide/README.md), the [development guide](../development/README.md) and the
[GitHub Pages deployment readiness](../development/deployment/README.md) preparation.

## What is merged at candidate `71d950e`

| Area | Merged candidate state |
| --- | --- |
| Application shell, Canvas, Container placement and layout persistence | Available: thin toolbar, Capabilities entry point, blank-Canvas start, Container add/move/resize/close and browser-persisted layout. |
| Workspace navigation and shell (`#72`, `#73`, `#78`) | Available: Workspaces, nine Screens per Workspace, rename/duplicate/delete, autosave, Screen navigation/lock and keyboard sequence, wired into the app shell. |
| Appearance and themes (`#74`, `#78`) | Available: seven themes (neutral, stone, mauve, taupe, olive, black, cream), Global → Tool → Widget resolution, preserved overrides and persisted appearance. |
| KPI Card (`#62`, `#63`, `#64`, `#116`) | Available: manual Tool → Connector → Instrument → Data type → Value flow, BTCUSDT Trades → Last Price, line/area/bar bounded Sparkline and shared Trades series. Earlier Coder browser smoke verified real Binance public data. |
| Candlestick Chart with seven indicators (`#25`, `#135`, `#138`) | **Validated and available:** history/live candles, timeframe selection, lazy Lightweight Charts and the seven indicators (EMA, Time-Based VWAP, Rolling VWAP, Rolling VWAP Distance, RSI, CVD, Order Book Imbalance) with overlays and panes. Indicator, runtime and chart-candlestick deterministic suites pass at this head. |
| Drawing tools (`#42`, `#43`, `#44`, `#108`, `#109`, `#112`, `#136` / PR #139) | **Integrated and available:** the four drawing tools (Line, Rectangle/Box, Anchored VWAP, Fixed Range Volume Profile) are registered in the chart Tools menu and wired into the chart runtime with create/select/handle drag, visibility/lock/settings/delete, chart-instance persistence, price-scale redraw and bounded hit testing. Drawing, scene, drawingRuntime, chart host and candlestick suites pass at this head. PR #139 carries browser preview evidence at its head; this refresh did not rerun headless browser smoke. |
| Chart layers (`#110`, `#113`, `#120`, `#137` / PR #143) | **Merged and integrated at candidate `71d950e`:** the six layer IDs are wired into the Candlestick Chart with Liquidations, Price Levels and Position Markers controllers/engines, layer controls/visibility/pane order/removal, shared release/last-consumer cleanup and preserved indicators, drawings and theme. PR #143 merged at `71d950e`; its head `77b490d9b706bc79c8f79e004858b7fa8c07516d` records independent Tester VERIFICATION PASS and Reviewer 2 APPROVE, and `tools/chart/layerRuntime.test.ts` passes at this refreshed head. PR #143 carries browser preview evidence at its own head; this refresh did not rerun browser smoke. |
| Trades Table (`#123`) | Available: bounded recent-trades table sharing the Trades engine/stream with KPI Card; Binance runtime verified by existing deterministic and earlier preview evidence. |
| Liquidations Table Tool and presets (`#126` / PR #132, `#130` / PR #141) | **Registration, hosting and presets available:** `liquidations-table` is registered (registry now has 27 records: 4 tools, 6 connectors, 7 indicators, 4 drawing tools, 6 layers), hosted in Container, BTC Liquidations Table validates 2/2 compatible and BTC VWAP Workspace validates 5/5 compatible through the canonical validator. Live row availability is a recorded limitation (no BTCUSDT liquidation event arrived in the PR #141 preview window; default Binance liquidation source also depends on the forceOrder/CCXT compatibility limitation below). At candidate `71d950e` the Liquidations Table runtime remains single-Binance because `#129` is not merged; Tester verification on PR #144 (base `71d950e`, untouched `tools/liquidations-table/` files) observed its registry-derived Connector menu lists Lighter enabled and selecting Lighter/BTCUSDT/Liquidations surfaces `Unknown connector "lighter".` The approved `#129` minimal first-release patch disables Lighter there so only working Binance is offered; this refresh did not re-verify that UI. |
| Wallet Picker (`#127` / PR #131) | Reusable public-wallet picker UI/controller for read-only Hyperliquid/Lighter public addresses merged; rejects private keys/credentials, with no signing/network calls. Chart/layer Position Markers integration is merged as part of `#137` at candidate `71d950e`. |
| Widget Library, My Widgets and presets (`#75`, `#76`, `#124`, `#133`, `#130`) | Available: predefined widgets (BTC Price Card, BTC Liquidations Table, BTC Candlestick Chart, BTC VWAP Workspace), local My Widgets save/reuse, BTC VWAP Workspace five-chart preset and canonical compatibility validation/warnings. BTC Price Card, BTC Liquidations Table (2/2), BTC Candlestick Chart and BTC VWAP Workspace (5/5) validate as compatible. VWAP Workspace chart layer runtime is merged as part of `#137` at candidate `71d950e`; connector selection waits on the `#129` minimal first-release patch. |
| Sharing, import and export (`#77`, `#104`, `#133`) | Available: versioned local Workspace/Widget JSON download/upload, Copy Code / Paste Code sharing, privacy filtering and compatibility gating before Open. Release-blocking sanitizer/privacy gaps were fixed on `#77` (PR #142) and merged at `27f4edf` (present at candidate `71d950e`): case-insensitive handler keys/raw attributes, free-text and script/function content, personal/credential/wallet/ENS/base58/Bech32 forms, custom-key market payloads and removed-field reporting are covered by 537 deterministic assertions; legacy v0 migration is preserved. Legacy v0 share envelope is defined only by PR #104; no historical artifact was validated. |
| Capability catalog and registry (`#51`, `#100`, `#134`, `#130`) | Static metadata registry (27 records) and Capabilities catalog cover existing tools, connectors, indicators, drawing tools and layers. Known non-blocking follow-up: the `CapabilitiesCatalog` type dropdown still lacks a Layer option (`ui/catalog/CapabilitiesCatalog.tsx` unchanged) while the catalog itself lists, labels and renders all six layer entries; recorded on `#125`/`#134`. |
| Connectors (`#23`, `#66`–`#71`, `#94`, `#115`, `#117`–`#119`) | Binance USD-M, Hyperliquid, Lighter, MarketLens, Polymarket and MDV connector modules, data contracts, engines and mocked deterministic checks are merged. **Shared-engine runtime selection remains pending the `#129` minimal first-release patch** (PR #144 open; see below). At candidate `71d950e` shipped shared engines/tools/chart selection still instantiate the Binance connector, and earlier browser smoke verified real Binance public data only. The approved `#129` first-release MVP exception defers Lighter CVD/OBI indicator-level Connector/Instrument selection and Lighter Liquidations Table multi-connector runtime post-release, keeps unavailable/non-working Lighter options disabled or not offered, corrects the capability matrix/disclosures, and preserves the existing working multi-connector runtime (Trades Binance/Hyperliquid/Lighter, Candles Binance/Hyperliquid, KPI Card/Trades Table/chart/indicator current behavior) in the minimal patch. MDV remains an optional personal/independent service; see limitations. |
| Official Web App / GitHub Pages readiness (`#54` / PR #121) | Deployment readiness documentation and a manual-only `workflow_dispatch` Pages workflow are merged. At the refreshed snapshot the workflow is **unexecuted** (0 runs), Pages is **not enabled** (API 404), the repository is still public `0xAnre/0xViz`, and the target `0xViz/0xviz.github.io` is not resolvable. No transfer, rename, Pages setting, live publish or release tag occurred; see [GitHub Pages readiness](github-pages-readiness.md). |

## Remaining integration before the final candidate

At this snapshot only the `#129` minimal first-release patch remains open; it must merge and be refreshed in the
final candidate before final verification. `#137` chart layers are merged at candidate `71d950e` (PR #143, head
`77b490d9b706bc79c8f79e004858b7fa8c07516d`, independent Tester VERIFICATION PASS and Reviewer 2 APPROVE at that
head) and are no longer pending.

- `#129` connector runtime integration (PR #144 open at `7abe9666836c35aba63a045baef8dc641e23fb55`, where Reviewer 2
  requested changes and Tester verification passed at the same head). Under the user **first-release MVP scope
  exception of 2026-12-26**, PR #144 is being reduced to the minimum first-release patch; the work-in-progress in
  the assigned slot is not yet pushed at this snapshot. The minimal patch must:
  - disable Lighter in the Liquidations Table selector so only the working Binance option is offered and no
    `Unknown connector "lighter"` error can occur;
  - defer Lighter CVD/OBI indicator-level Connector/Instrument selection to post-release; do not implement an
    independent indicator source in this release, keep unavailable/non-working options disabled or not offered
    with accurate reasons, and correct the capability matrix and disclosures;
  - defer Lighter Liquidations Table multi-connector runtime to post-release;
  - keep the existing working multi-connector runtime (Trades Binance/Hyperliquid/Lighter, Candles
    Binance/Hyperliquid, KPI Card/Trades Table/chart/indicator current behavior) and fix only real release
    blockers, with no new tasks, features or refactors.
  After the minimal patch merges, the final candidate is synced, the full release checks are rerun and fresh Tester
  and Reviewer 2 verdicts are obtained on the final PR head.

The merged candidate has **67 deterministic test files** (all 67 pass at this refreshed head, including
`tools/chart/layerRuntime.test.ts` from `#137`). The final candidate count depends on the tests in the `#129`
minimal patch and must be rechecked (PR #144's earlier full-integration head `7abe966` recorded 68/68 with a new
`connectorRuntime.test.ts`, not independently rechecked here). Integration status is a snapshot and must be
rechecked on the final head.

## Known limitations and residual risks

- **Binance real forceOrder / CCXT 4.5.99 compatibility (post-release follow-up, does not delay release):** the
  installed CCXT 4.5.99 `binanceusdm` parser returns forceOrder payloads without `baseValue`/`quoteValue` required
  by the existing Binance connector normaliser, so the default Binance liquidation source may not deliver real
  events; the raw forceOrder stream was also quiet during the PR #143 preview window and no BTCUSDT liquidation
  event arrived during the PR #141 12-second table preview. The Lighter liquidation path exercised the same
  shared engine/controller/chart integration path in the PR #143 preview, and deterministic tests cover canonical
  Binance liquidation normalisation. Per the user decision of 2026-12-26 this is recorded as a known limitation:
  do not open a new task or start a fix round before release; connector compatibility is a post-release follow-up.
- **MarketLens chart adapter 8-largest-level cap (from merged `#137` / PR #143 record):** real MarketLens books
  contain tens of thousands of levels (observed snapshot: 33,675 rows). The chart adapter caps each side to the 8
  largest positions by quantity before the existing layer mapper builds candle-anchored series, keeping the chart
  renderable without altering the layer modules or their tests; layer status detail reports the bounded chart
  count. This is merged in `#137` at candidate `71d950e`; recorded in PR #143 and not browser-reverified by this
  refresh.
- **CCXT quiet factory teardown note (from merged `#137` / PR #143 record):** the layer runtime passes quiet CCXT
  exchange factories to the existing Hyperliquid/Lighter connectors so their asynchronous `unWatch*` sends do not
  race the connector's immediate `close()` during teardown; `close()` remains the hard stop and the connectors are
  unchanged. This is merged in `#137` at candidate `71d950e`; recorded in PR #143 and not browser-reverified by this
  refresh.
- **Live liquidation row availability:** the Liquidations Table preview on PR #141 opened the shipped Binance
  convergence stream without errors, but no BTCUSDT liquidation event arrived during its 12-second observation
  window, so the table showed `Loading` with 0 rows; no synthetic or mocked browser data was used. The
  deterministic `tools/liquidations-table` suite (59 assertions) covers row formatting, the bounded 100-row buffer,
  throttled delivery, live/insufficient/error states, malformed drops and subscription lifecycle. Combined with
  the forceOrder/CCXT compatibility limit and external event availability, live liquidation rows may be absent.
- **MDV optional personal/independent service and CORS/HTTPS caveat:** MDV (Market Data Vault) is a read-only,
  keyless, optional independent connector for archived order-book snapshots whose default origin is
  `http://127.0.0.1:8000`. Pages does not host or bundle MDV. On HTTPS GitHub Pages, insecure HTTP is blocked as
  mixed content; MDV would need an HTTPS endpoint with CORS allowed for `https://0xviz.github.io` plus runtime
  origin configuration. The approved `#129` first-release MVP exception keeps MDV browser runtime excluded until
  external CORS/range approval (INT-7) and the capability matrix/disclosures defer it; MDV was disabled in the
  KPI Card connector menu at the earlier candidate and is not live-verified.
- **Liquidations Table Lighter selector (pre-existing candidate behavior; remaining `#129` minimal fix):** at
  candidate `71d950e` the Liquidations Table Tool remains single-Binance; Tester verification on PR #144 (base
  `71d950e`, untouched `tools/liquidations-table/` files) observed its registry-derived Connector menu lists
  Lighter enabled and selecting Lighter/BTCUSDT/Liquidations surfaces `Unknown connector "lighter".` The
  approved `#129` minimal first-release patch disables Lighter so only working Binance is offered; this refresh
  did not re-verify that UI.
- **First-release MVP scope exceptions (user decision 2026-12-26):** Lighter CVD/OBI indicator-level
  Connector/Instrument selection and Lighter Liquidations Table multi-connector runtime are deferred post-release;
  unavailable/non-working Lighter options must be disabled or not offered with accurate reasons and the capability
  matrix/disclosures corrected in the `#129` minimal patch. These deferred items are accepted for the minimum
  working first release once the `#129` minimal patch merges; they are not release blockers beyond that patch.
- **Deferred non-blocking CapabilitiesCatalog layer-filter option:** the existing `CapabilitiesCatalog` type
  filter dropdown still offers only the four pre-existing types (`All types`, `Tool`, `Connector`, `Indicator`,
  `Drawing Tool`) while the catalog lists, labels and renders all six layer entries. `ui/catalog/CapabilitiesCatalog.tsx`
  was outside the approved file lists and remains unchanged; this was recorded as a non-blocking follow-up on
  `#125`/`#134`.
- **Deferred non-blocking sharing UI robustness notes (residual after `#77` / PR #142):** immediate Blob URL
  revocation after an anchor click is fragile outside Chromium, and the `sr-only` file input focus indication is
  not surfaced on the wrapper. These pre-existing non-blocking notes remain; no release-blocking sanitizer finding
  is open. Legacy v0 share envelope is defined only by PR #104 (no historical artifact validated).
- **Documentation gaps outside approved scope:** user-facing `README.md` and `docs/user-guide/README.md` still
  describe an early build and no selected official hosting target; `docs/development/deployment/README.md` still
  contains the pre-fix sentence that `LICENSE` and `THIRD_PARTY_NOTICES.md` are not copied into `dist/` (now stale
  after the approved fix). Editing these files is outside this task's approved file scope and requires a separate
  approved documentation change.

## Release notes caveats

- This is a provisional snapshot, not final verification. The candidate must be synced after the remaining `#129`
  minimal first-release patch merges, all required checks rerun, these release documents refreshed to the final
  head, and fresh Tester and Reviewer 2 verdicts obtained on the final PR head before the user decides merge.
- Known limitations are recorded in the [release readiness checklist](release-readiness-checklist.md), including
  the remaining `#129` minimal first-release patch under the MVP scope exceptions, the Binance forceOrder/CCXT
  compatibility record, the merged `#137` MarketLens 8-level chart cap and quiet CCXT factory notes, live
  liquidation row availability, optional MDV service/CORS/HTTPS constraints, deferred non-blocking
  CapabilitiesCatalog layer-filter and sharing robustness notes, and documentation gaps outside the approved file
  scope. No release-blocking defect is deferred.
- Third-party notice coverage and `dist/` notice emission are fixed at the PR #140 head: all 116 runtime packages
  are covered and `dist/LICENSE` and `dist/THIRD_PARTY_NOTICES.md` are byte-identical to the repository files.
- No official site is published from this repository yet and no release/tag has been created. Explicit user
  approval gates remain before repository transfer/rename, Pages enablement, first live workflow publish, later
  go-live/DNS changes and release/tag publication; see [GitHub Pages readiness](github-pages-readiness.md).
