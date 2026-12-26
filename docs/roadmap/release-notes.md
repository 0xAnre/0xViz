# 0xViz Release Notes — Frozen Scope Candidate (Provisional)

**Status:** provisional release snapshot for the frozen approved 0xViz scope. **NOT MERGE-READY** until the
remaining integration tasks merge, the candidate is refreshed, required checks are rerun and fresh Tester and
Reviewer 2 verdicts are obtained on the final PR head. This document does not publish a release, create a tag
or deploy a site. The approved minimum license/notice fixes (2026-12-26) are applied at the PR #140 head:
[THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) covers all 116 runtime dependency packages and the production
build emits `LICENSE` and `THIRD_PARTY_NOTICES.md` byte-identically into `dist/`.

**Candidate snapshot:** `1cd0035031f6c67f529b35ce02d8c056e795be16` on `main` (2026-12-26). Product scope is
frozen: no new features, development tasks or refactors. See the [release readiness checklist](release-readiness-checklist.md),
[GitHub Pages readiness](github-pages-readiness.md), [MIT-0 license](../../LICENSE) and
[third-party notices](../../THIRD_PARTY_NOTICES.md).

## Release summary

0xViz is a browser-first, open-source crypto market workspace. Everything runs in the browser, exchange access is
read-only, no 0xViz account or application server is required, and layouts stay in browser storage. The approved
scope covers Canvas/Container widgets, three Tools, seven indicators, four drawing tools, chart layers, six
connectors, Workspace customization and sharing, the Extension SDK and static distribution paths.

The release context and distribution paths are documented in [Contributing](../../CONTRIBUTING.md), the
[user guide](../user-guide/README.md), the [development guide](../development/README.md) and the
[GitHub Pages deployment readiness](../development/deployment/README.md) preparation.

## What is merged at candidate `1cd0035`

| Area | Merged candidate state |
| --- | --- |
| Application shell, Canvas, Container placement and layout persistence | Available: thin toolbar, Capabilities entry point, blank-Canvas start, Container add/move/resize/close and browser-persisted layout. |
| Workspace navigation and shell (`#72`, `#73`, `#78`) | Available: Workspaces, nine Screens per Workspace, rename/duplicate/delete, autosave, Screen navigation/lock and keyboard sequence, wired into the app shell. |
| Appearance and themes (`#74`, `#78`) | Available: seven themes (neutral, stone, mauve, taupe, olive, black, cream), Global → Tool → Widget resolution, preserved overrides and persisted appearance. |
| KPI Card (`#62`, `#63`, `#64`, `#116`) | Available: manual Tool → Connector → Instrument → Data type → Value flow, BTCUSDT Trades → Last Price, line/area/bar bounded Sparkline and shared Trades series. Browser smoke at this candidate verified real Binance public data. |
| Candlestick Chart with seven indicators (`#25`, `#135`, `#138`) | Available: history/live candles, timeframe selection, lazy Lightweight Charts and the seven indicators (EMA, Time-Based VWAP, Rolling VWAP, Rolling VWAP Distance, RSI, CVD, Order Book Imbalance) with overlays and panes. Browser smoke at this candidate verified real Binance candles and the chart attribution link. |
| Drawing tools (`#42`, `#43`, `#44`, `#108`, `#109`, `#112`) | The four DrawingTool modules (Line, Rectangle/Box, Anchored VWAP, Fixed Range Volume Profile) and their contracts/store exist and are registered as metadata; **chart drawing integration is pending `#136` (PR #139 open; Tester/Reviewer verification pending)**. |
| Trades Table (`#123`) | Available: bounded recent-trades table sharing the Trades engine/stream with KPI Card; Binance runtime verified by existing deterministic and preview evidence. |
| Liquidations Table Tool and UI (`#126` / PR #132) | Tool/UI implementation merged as a standalone module over the shared Liquidations engine; **static metadata registration, Container hosting and BTC Liquidations Table preset compatibility are pending `#130`**. It is not yet a registered/hosted Tool at this candidate. |
| Wallet Picker (`#127` / PR #131) | Reusable public-wallet picker UI/controller for read-only Hyperliquid/Lighter public addresses merged; rejects private keys/credentials, with no signing/network calls. **Chart/layer Position Markers integration is pending `#137`**. |
| Chart layers (`#110`, `#113`, `#120`) | Layer modules for Aggregated Liquidations, Liquidation Event Marks, Liquidation/Stop-Loss/Take-Profit Levels and Position Markers exist with engines/connectors and metadata; **chart runtime/UI integration is pending `#137`**. |
| Widget Library, My Widgets and presets (`#75`, `#76`, `#124`, `#133`) | Available: predefined widgets (BTC Price Card, BTC Liquidations Table, BTC Candlestick Chart), local My Widgets save/reuse, BTC VWAP Workspace five-chart preset and canonical compatibility validation/warnings. BTC Price Card and BTC Candlestick Chart validate as compatible; BTC Liquidations Table remains missing-module until `#130`; VWAP Workspace metadata validates as compatible while chart layer/drawing runtime depends on `#136`/`#137`. |
| Sharing, import and export (`#77`, `#104`, `#133`) | Available: versioned local Workspace/Widget JSON download/upload, Copy Code / Paste Code sharing, privacy filtering and compatibility gating before Open. Legacy v0 share envelope is defined only by PR #104; no historical artifact was validated. |
| Capability catalog and registry (`#51`, `#100`, `#134`) | Static metadata registry and Capabilities catalog now cover existing tools, connectors, indicators, drawing tools and layers. Known non-blocking follow-up: Capabilities catalog layer type-filter option. |
| Connectors (`#23`, `#66`–`#71`, `#94`, `#115`, `#117`–`#119`) | Binance USD-M, Hyperliquid, Lighter, MarketLens, Polymarket and MDV connector modules, data contracts, engines and mocked deterministic checks are merged. **Shared-engine runtime selection for these connectors is pending `#129`; shipped engines currently instantiate the Binance connector**, and browser smoke at this candidate verified real Binance public data only. |
| Official Web App / GitHub Pages readiness (`#54` / PR #121) | Deployment readiness documentation and a manual-only `workflow_dispatch` Pages workflow are merged. The workflow is **unexecuted**, Pages is **not enabled**, and the repository is still `0xAnre/0xViz` (target `0xViz/0xviz.github.io` not created/reached). No transfer, rename, Pages setting, live publish or release tag occurred; see [GitHub Pages readiness](github-pages-readiness.md). |

## Pending integrations before the final candidate

At this snapshot the following open tasks still affect frozen-scope completeness and must merge and be refreshed
in the final candidate:

- `#136` (PR #139 open, head `34c5ab9`; Tester/Reviewer pending): integrate the four drawing tools into the chart.
- `#137`: integrate chart layers (liquidations, price levels, position markers) into the chart; blocked by `#136`.
- `#129`: integrate connector runtime selection into shared engines, tools and chart selection; pending chart integrations.
- `#130`: register the Liquidations Table Tool and enable VWAP Workspace / BTC Liquidations Table preset compatibility.

The candidate has 64 deterministic test files; the final candidate is expected to include the two new drawing
test files from `#136` (PR #139 record reports 66/66 at its head, not independently rechecked here). Integration
status is a snapshot and must be rechecked on the final head.

## Release notes caveats

- This is a provisional snapshot, not final verification. The candidate must be synced after `#136`, `#137`,
  `#129` and `#130` merge, all required checks rerun, and fresh Tester and Reviewer 2 verdicts obtained on the final
  PR head before the user decides merge.
- Known limitations are recorded in the [release readiness checklist](release-readiness-checklist.md), including
  pending integrations, live-network/optional MDV service constraints, documentation gaps (user-facing docs and
  the stale deployment-doc sentence about notices not being copied to `dist/`), and the pending `#77` pre-release
  sharing-sanitizer fix recorded on `#55`. Third-party notice coverage and `dist/` notice emission are fixed at the
  PR #140 head: all 116 runtime packages are covered and `dist/LICENSE` and `dist/THIRD_PARTY_NOTICES.md` are
  byte-identical to the repository files.
- No official site is published from this repository yet and no release/tag has been created.
