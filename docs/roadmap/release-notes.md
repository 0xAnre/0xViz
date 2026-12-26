# 0xViz Release Notes — Final Release Candidate

**Status:** final release candidate for the frozen approved 0xViz scope. **NOT MERGE-READY** until fresh
Tester and Reviewer 2 verdicts are obtained on the final PR #140 head and the user decides merge. This
document does not publish a release, create a tag or deploy a site. The approved minimum license/notice
fixes (2026-12-26) are applied at the PR #140 head: [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md)
covers all 116 runtime dependency packages and the production build emits `LICENSE` and
`THIRD_PARTY_NOTICES.md` byte-identically into `dist/`.

**Candidate snapshot:** `a1ea496e178193fe40cc3acc8175284e4ca840f7` on `main` (2026-12-26). The PR #140
branch was refreshed by merging `origin/main` into `task/016c-release-readiness` (merge commit
`3495868615f99d9cc443d9139e17655f0b7fe74f`) and updating these release documents. All approved
frozen-scope integrations are merged at this candidate; no release-blocking code task remains. Product
scope is frozen: no new features, development tasks or refactors. See the
[release readiness checklist](release-readiness-checklist.md),
[GitHub Pages readiness](github-pages-readiness.md), [MIT-0 license](../../LICENSE) and
[third-party notices](../../THIRD_PARTY_NOTICES.md).

## Release summary

0xViz is a browser-first, open-source crypto market workspace. Everything runs in the browser, exchange
access is read-only, no 0xViz account or application server is required, and layouts stay in browser
storage. The approved scope covers Canvas/Container widgets, four Tools, seven indicators, four drawing
tools, chart layers, six connectors, Workspace customization and sharing, the Extension SDK and static
distribution paths.

The release context and distribution paths are documented in [Contributing](../../CONTRIBUTING.md), the
[user guide](../user-guide/README.md), the [development guide](../development/README.md) and the
[GitHub Pages deployment readiness](../development/deployment/README.md) preparation.

## What is merged at candidate `a1ea496`

| Area | Merged candidate state |
| --- | --- |
| Application shell, Canvas, Container placement and layout persistence | Available: thin toolbar, Capabilities entry point, blank-Canvas start, Container add/move/resize/close and browser-persisted layout. |
| Workspace navigation and shell (`#72`, `#73`, `#78`) | Available: Workspaces, nine Screens per Workspace, rename/duplicate/delete, autosave, Screen navigation/lock and keyboard sequence, wired into the app shell. |
| Appearance and themes (`#74`, `#78`) | Available: seven themes (neutral, stone, mauve, taupe, olive, black, cream), Global → Tool → Widget resolution, preserved overrides and persisted appearance. |
| KPI Card (`#62`, `#63`, `#64`, `#116`) | Available: manual Tool → Connector → Instrument → Data type → Value flow, BTCUSDT Trades → Last Price, line/area/bar bounded Sparkline and shared Trades series. At candidate `a1ea496` the KPI Card shares the multi-connector Trades engine (Binance USD-M, Hyperliquid, Lighter) through the shared connector runtime merged by `#129` / PR #144, with per-connector instrument labels and registry-derived Connector options. Earlier Coder browser smoke verified real Binance public data. |
| Candlestick Chart with seven indicators (`#25`, `#135`, `#138`, `#129`) | **Validated, integrated and available:** history/live candles, timeframe selection, lazy Lightweight Charts and the seven indicators (EMA, Time-Based VWAP, Rolling VWAP, Rolling VWAP Distance, RSI, CVD, Order Book Imbalance) with overlays and panes. At candidate `a1ea496` Connector/Symbol options are derived from registry metadata; Candles are available from Binance USD-M and Hyperliquid, while Lighter (no Candles capability) stays visible but disabled with the registry reason. Lighter CVD/OBI indicator-level Connector/Instrument selection is deferred post-release under the approved first-release MVP scope exception. Indicator, runtime and chart-candlestick deterministic suites exist in the 68 tracked test files; the full suite was not rerun for this documentation refresh and is deferred to the Tester gate. |
| Drawing tools (`#42`, `#43`, `#44`, `#108`, `#109`, `#112`, `#136` / PR #139) | **Integrated and available:** the four drawing tools (Line, Rectangle/Box, Anchored VWAP, Fixed Range Volume Profile) are registered in the chart Tools menu and wired into the chart runtime with create/select/handle drag, visibility/lock/settings/delete, chart-instance persistence, price-scale redraw and bounded hit testing. Drawing, scene, drawingRuntime, chart host and candlestick suites exist in the tracked suite. PR #139 carries browser preview evidence at its head; the final-candidate refresh did not rerun headless browser smoke. |
| Chart layers (`#110`, `#113`, `#120`, `#137` / PR #143) | **Merged and integrated at `71d950e`, present at candidate `a1ea496`:** the six layer IDs are wired into the Candlestick Chart with Liquidations, Price Levels and Position Markers controllers/engines, layer controls/visibility/pane order/removal, shared release/last-consumer cleanup and preserved indicators, drawings and theme. PR #143 merged at `71d950e`; its head `77b490d9b706bc79c8f79e004858b7fa8c07516d` records independent Tester VERIFICATION PASS and Reviewer 2 APPROVE. PR #143 carries browser preview evidence at its own head; this refresh did not rerun browser smoke. |
| Trades Table (`#123`, `#129`) | Available: bounded recent-trades table sharing the multi-connector Trades engine/stream with the KPI Card (Binance USD-M, Hyperliquid, Lighter at candidate `a1ea496`), with per-connector instrument labels and registry-derived Connector options. Earlier Binance runtime evidence and deterministic suites exist. |
| Liquidations Table Tool and presets (`#126` / PR #132, `#130` / PR #141, `#129` / PR #144) | **Registration, hosting and presets available:** `liquidations-table` is registered (registry has 27 records: 4 tools, 6 connectors, 7 indicators, 4 drawing tools, 6 layers), hosted in Container, BTC Liquidations Table validates 2/2 compatible and BTC VWAP Workspace validates 5/5 compatible through the canonical validator. For the first release the merged `#129` minimal MVP fix (commit `6ca27b6` in PR #144, present at `a1ea496`) enables only Binance USD-M in the Liquidations Table selector, shows Lighter disabled with the deferred reason `Liquidations Table only supports Binance USD-M in the first release; Lighter Liquidations is deferred.`, and rejects selections for connectors not wired into the table runtime before they reach the runtime. Lighter Liquidations Table multi-connector runtime is deferred post-release. Live row availability remains a recorded limitation below (no BTCUSDT liquidation event arrived in the PR #141 preview window; default Binance liquidation source also depends on the forceOrder/CCXT compatibility limitation). The final-candidate refresh did not browser-reverify this selector. |
| Wallet Picker (`#127` / PR #131) | Reusable public-wallet picker UI/controller for read-only Hyperliquid/Lighter public addresses merged; rejects private keys/credentials, with no signing/network calls. Chart/layer Position Markers integration is merged as part of `#137` at candidate `a1ea496`. |
| Widget Library, My Widgets and presets (`#75`, `#76`, `#124`, `#133`, `#130`) | Available: predefined widgets (BTC Price Card, BTC Liquidations Table, BTC Candlestick Chart, BTC VWAP Workspace), local My Widgets save/reuse, BTC VWAP Workspace five-chart preset and canonical compatibility validation/warnings. BTC Price Card, BTC Liquidations Table (2/2), BTC Candlestick Chart and BTC VWAP Workspace (5/5) validate as compatible. VWAP Workspace chart layer runtime is merged as part of `#137` (`71d950e`); multi-connector chart selection is merged in `#129` (`a1ea496`). |
| Sharing, import and export (`#77`, `#104`, `#133`) | Available: versioned local Workspace/Widget JSON download/upload, Copy Code / Paste Code sharing, privacy filtering and compatibility gating before Open. Release-blocking sanitizer/privacy gaps were fixed on `#77` (PR #142) and merged at `27f4edf` (present at candidate `a1ea496`): case-insensitive handler keys/raw attributes, free-text and script/function content, personal/credential/wallet/ENS/base58/Bech32 forms, custom-key market payloads and removed-field reporting are covered by 537 deterministic assertions; legacy v0 migration is preserved. Legacy v0 share envelope is defined only by PR #104; no historical artifact was validated. |
| Capability catalog and registry (`#51`, `#100`, `#134`, `#130`) | Static metadata registry (27 records) and Capabilities catalog cover existing tools, connectors, indicators, drawing tools and layers. Known non-blocking follow-up: the `CapabilitiesCatalog` type dropdown still lacks a Layer option (`ui/catalog/CapabilitiesCatalog.tsx` unchanged) while the catalog itself lists, labels and renders all six layer entries; recorded on `#125`/`#134`. |
| Connectors (`#23`, `#66`–`#71`, `#94`, `#115`, `#117`–`#119`, `#129` / PR #144) | Binance USD-M, Hyperliquid, Lighter, MarketLens, Polymarket and MDV connector modules, data contracts, engines and deterministic checks are merged. **Multi-connector runtime merged at candidate `a1ea496` (`#129` / PR #144):** one shared engine set over Binance USD-M, Hyperliquid and Lighter (`tools/chart/connectorRuntime.ts`) is reused by the KPI Card/Trades Table Trades engine, chart indicators and the Candlestick Chart, with one upstream per key and release of the last consumer. Registry-derived Connector/Symbol options keep unavailable options disabled with accurate reasons. PR #144's full integration (`7abe966`) was followed by the minimal MVP fix (`6ca27b6`) disabling Lighter in the Liquidations Table selector and rejecting non-wired Liquidations connectors before the runtime. **Deferred post-release under the 2026-12-26 first-release MVP scope exception:** Lighter CVD/OBI indicator-level Connector/Instrument source (Lighter declares no Candles capability, so the chart shows it disabled) and Lighter Liquidations Table multi-connector runtime. MDV remains an optional personal/independent service and its browser runtime stays excluded pending external CORS/range approval (INT-7); see limitations. Earlier browser smoke verified real Binance public data only. Polymarket declares dynamic instruments (markets/orderBook resolved from market metadata at runtime, no fixed instruments); it has no shipped UI consumer in this release. Open Interest and Funding Rate contracts/metadata exist on Binance USD-M but have no shipped UI consumer in this release. |
| Official Web App / GitHub Pages readiness (`#54` / PR #121) | Deployment readiness documentation and a manual-only `workflow_dispatch` Pages workflow are merged. Read-only checks at the final-candidate refresh confirm the workflow is **unexecuted** (0 runs), Pages is **not enabled** (API 404), the repository is still public `0xAnre/0xViz`, the target `0xViz/0xviz.github.io` remains unresolvable (404) and the `0xViz` organization is not resolvable in this environment. No transfer, rename, Pages setting, live publish or release tag occurred; see [GitHub Pages readiness](github-pages-readiness.md). |

## Final candidate status

At candidate `a1ea496` all approved frozen-scope integrations are merged and **no release-blocking code
task remains**:

- `#129` connector runtime integration (PR #144, merged at `a1ea496`; branch head `6ca27b6` after full
  integration `7abe966`): multi-connector Binance USD-M / Hyperliquid / Lighter runtime merged; minimal
  first-release MVP fix disables Lighter in the Liquidations Table selector and rejects non-wired
  Liquidations connector selections before the runtime; Lighter CVD/OBI indicator-level source and
  Lighter Liquidations Table multi-connector runtime are deferred post-release under the user first-release
  MVP scope exception of 2026-12-26.
- `#137` chart layers merged at `71d950e` (PR #143, head `77b490d9b706bc79c8f79e004858b7fa8c07516d`,
  independent Tester VERIFICATION PASS and Reviewer 2 APPROVE at that head).
- `#77` sharing sanitizer/privacy release fix merged at `27f4edf` (PR #142).
- `#136` drawing tools merged via PR #139 at `febdc27`; `#130` Liquidations Table registration/presets
  merged via PR #141 at `5113aeb`; `#54` Pages readiness merged via PR #121.

The repository tracks **68 deterministic test files** at candidate `a1ea496` (including
`tools/chart/connectorRuntime.test.ts` added by `#129` / PR #144). PR #144's full-integration head
`7abe966` recorded 68/68 and the earlier candidate `71d950e` recorded 67/67; this final-candidate
documentation refresh did not rerun the deterministic suite, so the full-suite result at the final PR
head is deferred to the Tester gate (the refresh ran minimal sanity checks only: `npm run typecheck`,
`npm run build`, emitted-notice `cmp`, `git diff --check`, scope/protected-file and docs assertions).

Remaining gates before merge: the full required verification and fresh **Tester** + **Reviewer 2**
verdicts on the final PR #140 head, then the user's merge decision. Independent of merge, explicit user
approval gates remain before repository transfer/rename, Pages enablement, first live workflow publish,
later go-live/DNS changes and release/tag publication; see [GitHub Pages readiness](github-pages-readiness.md).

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
  count. This is merged in `#137` and present at candidate `a1ea496`; recorded in PR #143 and not
  browser-reverified by this refresh.
- **CCXT quiet factory teardown note (from merged `#137` / PR #143 record):** the layer runtime passes quiet CCXT
  exchange factories to the existing Hyperliquid/Lighter connectors so their asynchronous `unWatch*` sends do not
  race the connector's immediate `close()` during teardown; `close()` remains the hard stop and the connectors are
  unchanged. This is merged in `#137` and present at candidate `a1ea496`; recorded in PR #143 and not
  browser-reverified by this refresh.
- **Lighter OrderBook UI reachability and CVD/OBI indicator-level source (deferred post-release):** Lighter
  declares an extended `orderBook` capability and its connector implements `subscribeOrderBook`, wired into the
  shared Order Book engine, but the shipped Candlestick Chart connector selection only offers connectors that
  provide Candles, so Lighter has no Candles capability and is shown disabled with the registry reason; Lighter
  OrderBook/OBI and CVD indicator-level Connector/Instrument selection is therefore not reachable from the
  shipped chart UI in this release and is deferred post-release under the approved MVP scope exception.
- **Polymarket dynamic runtime and Open Interest / Funding Rate consumers (deferred post-release):** the
  Polymarket connector resolves its markets/orderBook outcome instruments dynamically from market metadata at
  runtime (no fixed instruments declared) and has no shipped UI consumer or tool in this release. Open Interest
  and Funding Rate contracts exist and Binance USD-M metadata declares them, but no shipped Tool selects those
  data types in this release, so they have no UI consumer. Both are recorded post-release limitations and are
  not release blockers.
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
  origin configuration. The merged `#129` first-release MVP scope exception keeps the MDV browser runtime
  excluded until external CORS/range approval (INT-7); MDV stays disabled in the KPI Card connector menu and is
  not live-verified.
- **Liquidations Table Lighter selector (resolved for first release by `#129` / PR #144):** at the earlier
  candidate `71d950e` the table runtime was single-Binance while its registry-derived Connector menu listed
  Lighter enabled, which Tester verification on PR #144 observed surfacing `Unknown connector "lighter".` The
  merged minimal MVP fix (`6ca27b6` at candidate `a1ea496`) enables only Binance USD-M in the selector, disables
  Lighter with the deferred first-release reason and rejects non-wired connector selections before the runtime.
  Lighter Liquidations Table multi-connector runtime is deferred post-release. The final-candidate refresh did
  not re-verify that UI in a browser.
- **First-release MVP scope exceptions (user decision 2026-12-26; merged in `#129` at `a1ea496`):** Lighter
  CVD/OBI indicator-level Connector/Instrument source and Lighter Liquidations Table multi-connector runtime are
  deferred post-release. The merged minimal fix disables Lighter in the Liquidations Table selector with an
  accurate deferred reason and rejects non-wired Liquidations selections; chart Connector/Symbol options are
  registry-derived so Lighter's missing Candles capability keeps it disabled with the registry reason. These
  deferred items are accepted for the minimum working first release and are not release blockers.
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

- This is the final release candidate snapshot, not a final independent verification. All approved scope is
  merged at candidate `a1ea496`; the full required checks, browser smoke and performance scenarios have not been
  rerun at the final PR #140 head by this documentation refresh, and fresh Tester and Reviewer 2 verdicts are
  still required at that exact head before the user decides merge.
- Known limitations are recorded in the [release readiness checklist](release-readiness-checklist.md), including
  the merged `#129` MVP scope exceptions and minimal Liquidations Table fix, the Binance forceOrder/CCXT
  compatibility record, the merged `#137` MarketLens 8-level chart cap and quiet CCXT factory notes, live
  liquidation row availability, optional MDV service/CORS/HTTPS constraints, deferred non-blocking
  CapabilitiesCatalog layer-filter and sharing robustness notes, and documentation gaps outside the approved file
  scope. No release-blocking defect is deferred.
- Third-party notice coverage and `dist/` notice emission are fixed at the PR #140 head: all 116 runtime packages
  are covered, and the minimal `vite.config.ts` plugin `emit-license-notices` emits `LICENSE` and
  `THIRD_PARTY_NOTICES.md` byte-identically into `dist/` (verified with `cmp` at the final candidate).
- No official site is published from this repository yet and no release/tag has been created. Explicit user
  approval gates remain before repository transfer/rename, Pages enablement, first live workflow publish, later
  go-live/DNS changes and release/tag publication; see [GitHub Pages readiness](github-pages-readiness.md).
