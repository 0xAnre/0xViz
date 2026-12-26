# 0xViz Release Notes — Frozen Scope Candidate (Provisional)

**Status:** provisional release snapshot for the frozen approved 0xViz scope. **NOT MERGE-READY** until the
remaining integration tasks merge, the candidate is refreshed, required checks are rerun and fresh Tester and
Reviewer 2 verdicts are obtained on the final PR head. This document does not publish a release, create a tag
or deploy a site. The approved minimum license/notice fixes (2026-12-26) are applied at the PR #140 head:
[THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) covers all 116 runtime dependency packages and the production
build emits `LICENSE` and `THIRD_PARTY_NOTICES.md` byte-identically into `dist/`.

**Candidate snapshot:** `27f4edf02e7efd17196d8f6dfb8cea93a6c8d710` on `main` (2026-12-26). The PR #140 branch was
refreshed by merging `origin/main` into `task/016c-release-readiness` (merge commit
`d9a2e48b5827028555b87a514882f17a05a43a1a`) and updating these release documents. Product scope is frozen: no new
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

## What is merged at candidate `27f4edf`

| Area | Merged candidate state |
| --- | --- |
| Application shell, Canvas, Container placement and layout persistence | Available: thin toolbar, Capabilities entry point, blank-Canvas start, Container add/move/resize/close and browser-persisted layout. |
| Workspace navigation and shell (`#72`, `#73`, `#78`) | Available: Workspaces, nine Screens per Workspace, rename/duplicate/delete, autosave, Screen navigation/lock and keyboard sequence, wired into the app shell. |
| Appearance and themes (`#74`, `#78`) | Available: seven themes (neutral, stone, mauve, taupe, olive, black, cream), Global → Tool → Widget resolution, preserved overrides and persisted appearance. |
| KPI Card (`#62`, `#63`, `#64`, `#116`) | Available: manual Tool → Connector → Instrument → Data type → Value flow, BTCUSDT Trades → Last Price, line/area/bar bounded Sparkline and shared Trades series. Earlier Coder browser smoke verified real Binance public data. |
| Candlestick Chart with seven indicators (`#25`, `#135`, `#138`) | **Validated and available:** history/live candles, timeframe selection, lazy Lightweight Charts and the seven indicators (EMA, Time-Based VWAP, Rolling VWAP, Rolling VWAP Distance, RSI, CVD, Order Book Imbalance) with overlays and panes. Indicator, runtime and chart-candlestick deterministic suites pass at this head. |
| Drawing tools (`#42`, `#43`, `#44`, `#108`, `#109`, `#112`, `#136` / PR #139) | **Integrated and available:** the four drawing tools (Line, Rectangle/Box, Anchored VWAP, Fixed Range Volume Profile) are registered in the chart Tools menu and wired into the chart runtime with create/select/handle drag, visibility/lock/settings/delete, chart-instance persistence, price-scale redraw and bounded hit testing. Drawing, scene, drawingRuntime, chart host and candlestick suites pass at this head. PR #139 carries browser preview evidence at its head; this refresh did not rerun headless browser smoke. |
| Chart layers (`#110`, `#113`, `#120`, `#137` / PR #143) | Layer modules for Aggregated Liquidations, Liquidation Event Marks, Liquidation/Stop-Loss/Take-Profit Levels and Position Markers exist with engines/connectors and metadata; **chart runtime/UI integration is pending `#137`.** PR #143 is open at `77b490d9b706bc79c8f79e004858b7fa8c07516d` with Reviewer 2 APPROVE at that head and independent Tester verification running at the same head; it is not merged at candidate `27f4edf`. |
| Trades Table (`#123`) | Available: bounded recent-trades table sharing the Trades engine/stream with KPI Card; Binance runtime verified by existing deterministic and earlier preview evidence. |
| Liquidations Table Tool and presets (`#126` / PR #132, `#130` / PR #141) | **Registration, hosting and presets available:** `liquidations-table` is registered (registry now has 27 records: 4 tools, 6 connectors, 7 indicators, 4 drawing tools, 6 layers), hosted in Container, BTC Liquidations Table validates 2/2 compatible and BTC VWAP Workspace validates 5/5 compatible through the canonical validator. Live row availability is a recorded limitation (no BTCUSDT liquidation event arrived in the PR #141 preview window; default Binance liquidation source also depends on the forceOrder/CCXT compatibility limitation below). |
| Wallet Picker (`#127` / PR #131) | Reusable public-wallet picker UI/controller for read-only Hyperliquid/Lighter public addresses merged; rejects private keys/credentials, with no signing/network calls. Chart/layer Position Markers integration depends on `#137` (PR #143). |
| Widget Library, My Widgets and presets (`#75`, `#76`, `#124`, `#133`, `#130`) | Available: predefined widgets (BTC Price Card, BTC Liquidations Table, BTC Candlestick Chart, BTC VWAP Workspace), local My Widgets save/reuse, BTC VWAP Workspace five-chart preset and canonical compatibility validation/warnings. BTC Price Card, BTC Liquidations Table (2/2), BTC Candlestick Chart and BTC VWAP Workspace (5/5) validate as compatible. VWAP Workspace chart layer runtime and connector selection still depend on `#137`/`#129`. |
| Sharing, import and export (`#77`, `#104`, `#133`) | Available: versioned local Workspace/Widget JSON download/upload, Copy Code / Paste Code sharing, privacy filtering and compatibility gating before Open. Release-blocking sanitizer/privacy gaps were fixed on `#77` (PR #142) and merged at `27f4edf`: case-insensitive handler keys/raw attributes, free-text and script/function content, personal/credential/wallet/ENS/base58/Bech32 forms, custom-key market payloads and removed-field reporting are covered by 537 deterministic assertions; legacy v0 migration is preserved. Legacy v0 share envelope is defined only by PR #104; no historical artifact was validated. |
| Capability catalog and registry (`#51`, `#100`, `#134`, `#130`) | Static metadata registry (27 records) and Capabilities catalog cover existing tools, connectors, indicators, drawing tools and layers. Known non-blocking follow-up: the `CapabilitiesCatalog` type dropdown still lacks a Layer option (`ui/catalog/CapabilitiesCatalog.tsx` unchanged) while the catalog itself lists, labels and renders all six layer entries; recorded on `#125`/`#134`. |
| Connectors (`#23`, `#66`–`#71`, `#94`, `#115`, `#117`–`#119`) | Binance USD-M, Hyperliquid, Lighter, MarketLens, Polymarket and MDV connector modules, data contracts, engines and mocked deterministic checks are merged. **Shared-engine runtime selection for these connectors is pending `#129`** (open, blocked awaiting `#137`; no PR at this snapshot); shipped shared engines/tools/chart selection still instantiate the Binance connector, and earlier browser smoke verified real Binance public data only. MDV remains an optional personal/independent service; see limitations. |
| Official Web App / GitHub Pages readiness (`#54` / PR #121) | Deployment readiness documentation and a manual-only `workflow_dispatch` Pages workflow are merged. At the refreshed snapshot the workflow is **unexecuted** (0 runs), Pages is **not enabled** (API 404), the repository is still public `0xAnre/0xViz`, and the target `0xViz/0xviz.github.io` is not resolvable. No transfer, rename, Pages setting, live publish or release tag occurred; see [GitHub Pages readiness](github-pages-readiness.md). |

## Pending integrations before the final candidate

At this snapshot only two frozen-scope integrations remain open; both must merge and be refreshed in the final
candidate before final verification:

- `#137` chart layers (PR #143 open at `77b490d9b706bc79c8f79e004858b7fa8c07516d`; Reviewer 2 APPROVE at that
  head, independent Tester verification running at the same head; not merged): integrate the six layer IDs into the
  chart with Liquidations, Price Levels and Position Markers controllers/engines; the PR record notes known
  limitations that remain true after merge: MarketLens chart adapter caps each side to the 8 largest levels per
  profile, quiet CCXT exchange factories suppress redundant async `unWatch*` during teardown before `close()`, and
  the default Binance liquidation source depends on the forceOrder/CCXT compatibility record below.
- `#129` connector runtime integration (open, Status Blocked awaiting `#137` merge; no PR at this snapshot):
  replace single-Binance engine assumptions with registered multi-connector engine sets and chart/tool selection
  for the supported existing capabilities; MDV browser runtime stays excluded pending external CORS/range
  approval.

The merged candidate has **66 deterministic test files** (all 66 pass at this refreshed head); the final candidate
is expected to include `tools/chart/layerRuntime.test.ts` from `#137`, reaching at least 67/67 (PR #143 records
67/67 at its head, not independently rechecked here). Integration status is a snapshot and must be rechecked on
the final head.

## Known limitations and residual risks

- **Binance real forceOrder / CCXT 4.5.99 compatibility (post-release follow-up, does not delay release):** the
  installed CCXT 4.5.99 `binanceusdm` parser returns forceOrder payloads without `baseValue`/`quoteValue` required
  by the existing Binance connector normaliser, so the default Binance liquidation source may not deliver real
  events; the raw forceOrder stream was also quiet during the PR #143 preview window and no BTCUSDT liquidation
  event arrived during the PR #141 12-second table preview. The Lighter liquidation path exercised the same
  shared engine/controller/chart integration path in the PR #143 preview, and deterministic tests cover canonical
  Binance liquidation normalisation. Per the user decision of 2026-12-26 this is recorded as a known limitation:
  do not open a new task or start a fix round before release; connector compatibility is a post-release follow-up.
- **MarketLens chart adapter 8-largest-level cap (from pending `#137` / PR #143 record):** real MarketLens books
  contain tens of thousands of levels (observed snapshot: 33,675 rows). The chart adapter caps each side to the 8
  largest positions by quantity before the existing layer mapper builds candle-anchored series, keeping the chart
  renderable without altering the layer modules or their tests; layer status detail reports the bounded chart
  count. This is in PR #143, not merged at candidate `27f4edf`, and not verified by this refresh.
- **CCXT quiet factory teardown note (from pending `#137` / PR #143 record):** the layer runtime passes quiet CCXT
  exchange factories to the existing Hyperliquid/Lighter connectors so their asynchronous `unWatch*` sends do not
  race the connector's immediate `close()` during teardown; `close()` remains the hard stop and the connectors are
  unchanged. This is in PR #143, not merged at candidate `27f4edf`, and not verified by this refresh.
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
  origin configuration. Connector runtime selection is pending `#129`, MDV browser runtime is excluded until
  external CORS/range approval (INT-7), and MDV was disabled in the KPI Card connector menu at the earlier
  candidate and is not live-verified.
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

- This is a provisional snapshot, not final verification. The candidate must be synced after `#137` and `#129`
  merge, all required checks rerun, these release documents refreshed to the final head, and fresh Tester and
  Reviewer 2 verdicts obtained on the final PR head before the user decides merge.
- Known limitations are recorded in the [release readiness checklist](release-readiness-checklist.md), including
  pending `#137`/`#129` integrations, the Binance forceOrder/CCXT compatibility record, the MarketLens 8-level
  chart cap and quiet CCXT factory notes from PR #143, live liquidation row availability, optional MDV
  service/CORS/HTTPS constraints, deferred non-blocking CapabilitiesCatalog layer-filter and sharing robustness
  notes, and documentation gaps outside the approved file scope. No release-blocking defect is deferred.
- Third-party notice coverage and `dist/` notice emission are fixed at the PR #140 head: all 116 runtime packages
  are covered and `dist/LICENSE` and `dist/THIRD_PARTY_NOTICES.md` are byte-identical to the repository files.
- No official site is published from this repository yet and no release/tag has been created. Explicit user
  approval gates remain before repository transfer/rename, Pages enablement, first live workflow publish, later
  go-live/DNS changes and release/tag publication; see [GitHub Pages readiness](github-pages-readiness.md).
