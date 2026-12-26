# 0xViz Release Readiness Checklist (Final Candidate)

**Candidate snapshot:** `a1ea496e178193fe40cc3acc8175284e4ca840f7` on `main` (2026-12-26), the merge of
`#129` / PR #144. The PR #140 branch was refreshed by merging `origin/main` into
`task/016c-release-readiness` (merge commit `3495868615f99d9cc443d9139e17655f0b7fe74f`) and updating these
release documents; the approved minimum license/notice fixes are applied at the PR #140 head.
**Status:** **NOT MERGE-READY** (draft) — final release candidate. All approved frozen-scope integrations
are merged and no release-blocking code task remains; the full required verification and fresh **Tester**
and **Reviewer 2** verdicts are still required at the exact final PR head before the user decides merge.
See [release notes](release-notes.md), [GitHub Pages readiness](github-pages-readiness.md),
[deployment readiness](../development/deployment/README.md) and [MIT-0 license](../../LICENSE).

Scope is frozen per the approved plan. This task adds the documentation under `docs/roadmap/` plus the
approved minimum release-blocking license/notice fixes (2026-12-26): complete runtime dependency coverage
in `THIRD_PARTY_NOTICES.md` and a minimal `vite.config.ts` plugin that emits `LICENSE` and
`THIRD_PARTY_NOTICES.md` into `dist/`. No new dependency, product feature, refactor or product-code
behaviour is added by this PR. Preview is **N/A** because the changed output is Markdown documentation
and two build-emitted static notice files, with no rendered app, browser route or runtime behaviour
change. The production static preview and the browser smoke evidence in merged integration PRs are
release verification evidence, not product preview and not an independent Tester verdict; this
final-candidate refresh did not rerun headless browser smoke.

## Checks at PR #140 final candidate head (2026-12-26, on candidate `a1ea496` / merge `3495868615f99d9cc443d9139e17655f0b7fe74f`)

Product source and `package.json`/`package-lock.json` are unchanged from merged `main` at `a1ea496`. The
PR branch differs from `origin/main` only by the approved `THIRD_PARTY_NOTICES.md` and `vite.config.ts`
fix plus the three `docs/roadmap/` documents. This final-candidate refresh ran minimal sanity checks only
(app typecheck, production build, emitted-notice `cmp`, `git diff --check`, scope/protected-file checks and
docs assertions); the full deterministic suite, dependency/license audits, preview static check and
browser smoke are deferred to the independent **Tester** gate at the exact final PR head. Earlier
evidence at previous heads is recorded as carried context, not as a result at this head.

| Check | Exact command | Result at final candidate head |
| --- | --- | --- |
| Clean install | `npm ci` | **not run at this head** — carried context: earlier evidence at candidate `71d950e` recorded 369 packages added, 376 audited, 0 vulnerabilities, with pre-existing npm `allow-scripts` warnings for `bufferutil`, `ccxt`, `fsevents`. `package.json`/`package-lock.json` unchanged vs `origin/main`; Tester must rerun. |
| App typecheck | `npm run typecheck` | **pass** at this candidate (`tsc --noEmit`, exit 0). |
| Connector typecheck | `npm run typecheck:connector` | **not run at this head** — carried context: earlier evidence at candidate `71d950e` passed the strict standalone `tsc`. Deferred to Tester. |
| Production build | `npm run build` | **pass** at this candidate (`tsc --noEmit && vite build`, exit 0, built in 299 ms, `dist/` ~2.1 MB). Output: `dist/index.html` 0.45 kB / 0.29 kB gzip; `dist/LICENSE` 0.90 kB (901 B); `dist/THIRD_PARTY_NOTICES.md` 36.45 kB (36,458 B); CSS `index-*.css` 41.53 kB / 8.49 kB gzip; entry `index-*.js` 625.47 kB / 183.96 kB gzip; lazy `lightweight-charts.production-*.js` 195.53 kB / 62.82 kB gzip; lazy `binanceusdm-*.js` 551.42 kB / 94.68 kB gzip; lazy `Cache-*.js` 301.90 kB / 82.34 kB gzip; lazy `hyperliquid-*.js` 106.04 kB / 25.01 kB gzip; lazy `lighter-*.js` 75.41 kB / 17.32 kB gzip; `browser-*.js` 4.09 kB / 2.13 kB gzip; seven Inter font files. Existing warnings only: Vite externalized `crypto` for CCXT and chunk-size > 500 kB for the lazy CCXT chunk. Lazy chunks remain separate. |
| Emitted notice files | `cmp LICENSE dist/LICENSE`; `cmp THIRD_PARTY_NOTICES.md dist/THIRD_PARTY_NOTICES.md`; `find dist -maxdepth 2 -type f` | **pass** at this head — both `cmp` exit 0 (byte-identical; SHA-256 `69f2f0b6e01a1045173e64c789a5345cc6fada30813b4f8e9ea0857a3262ddb7` for `LICENSE`, `5d7acf87b3cae6aeed9d6d797c3cdc716cfe4f03af2c7acc4a140bf83439d44c` for `THIRD_PARTY_NOTICES.md`); `dist/LICENSE` 901 B and `dist/THIRD_PARTY_NOTICES.md` 36,458 B at the artifact root; `dist/` also holds `index.html`, hashed JS/CSS/font assets and no `CNAME` or `404.html`. |
| Deterministic tests | `for f in $(git ls-files '*.test.ts'); do node "$f" \|\| exit 1; done` | **not run at this head** — deferred to Tester. The repository tracks **68** `*.test.ts` files at candidate `a1ea496` (including `tools/chart/connectorRuntime.test.ts` added by `#129` / PR #144). Carried context: earlier candidate `71d950e` recorded 67/67; PR #144's full-integration head `7abe966` recorded 68/68. No aggregate npm test script exists; each suite runs directly with Node 24 type stripping. |
| Whitespace / patch hygiene | `git diff --check` | **pass** at this head (exit 0). |
| Scope diff | `git diff --name-only origin/main` | **pass** at this head — only the three `docs/roadmap/` documents, `THIRD_PARTY_NOTICES.md` and `vite.config.ts` (approved minimum license/notice fix; threshold exception recorded on #55/PR #140 with actual files/net). `LICENSE` unchanged. |
| Protected files unchanged | `git diff --quiet origin/main -- LICENSE package.json package-lock.json .github/workflows/pages.yml docs/development/deployment/README.md` | **pass** at this head (exit 0). `LICENSE` remains MIT-0 and byte-identical (`13521ede5e800dc21d3ca6add23071ad2ae581ff` blob); no package, lock, workflow, deployment-doc or application-source change on this branch. |
| Dependency tree | `npm ls --all --omit=dev`; `npm ls --depth=0 --omit=dev` | **not run at this head** — carried context: passed at candidate `71d950e` with only the expected `UNMET OPTIONAL DEPENDENCY utf-8-validate@>=5.0.2` platform entry; no invalid, extraneous or missing required packages. Package/lock unchanged. Deferred to Tester. |
| Vulnerability audit | `npm audit --json` | **not run at this head** — carried context: 0 vulnerabilities at candidate `71d950e`; package/lock unchanged. Deferred to Tester. |
| Runtime license audit | Node scan of `package-lock.json` and installed package metadata for non-dev packages | **not run at this head** — carried context: 116 runtime packages at candidate `71d950e` (101 MIT, 11 ISC, 2 Apache-2.0 (`class-variance-authority`, `lightweight-charts`), 1 OFL-1.1 (`@fontsource-variable/inter`), 1 0BSD (`tslib`); 0 missing license fields; no copyleft); package/lock and `THIRD_PARTY_NOTICES.md` unchanged. Deferred to Tester. |
| Third-party notices coverage | Automated check that all 116 runtime packages appear in `THIRD_PARTY_NOTICES.md` with installed versions and license texts | **not rerun at this head** — carried context: all 116 runtime packages covered at candidate `71d950e`; `THIRD_PARTY_NOTICES.md` is unchanged on this branch since that check. Bklit UI, D3 and TradingView Lightweight Charts sections and NOTICE attribution preserved unchanged. Deferred to Tester. |
| License/notice files and chart attribution | `rg -n "data-chart-attribution\|TRADINGVIEW_URL\|ATTRIBUTION_TEXT\|attributionLogo: true" tools/candlestick/CandlestickChartTool.tsx THIRD_PARTY_NOTICES.md`; `grep -RIl "TradingView Lightweight Charts" dist`; `grep -RIl "https://www.tradingview.com/" dist` | **not run at this head** — carried context: passed at candidate `71d950e`; attribution source and `THIRD_PARTY_NOTICES.md` unchanged. The fresh build at this head still emits `dist/THIRD_PARTY_NOTICES.md` and `dist/assets/index-*.js`. Deferred to Tester. |
| Docs link/anchor/content assertions | Temporary uncommitted Node checker run from the repository root: resolves every relative Markdown link and heading anchor in `docs/roadmap/*.md` (including links into `THIRD_PARTY_NOTICES.md` and deployment guides) and asserts required final-candidate, `#129` / PR #144 merge, deferred-item, `#137`, `#77`, license/notice, Pages and limitation phrases | **pass** at this head — all relative links and heading anchors resolved with 0 errors; required final-candidate and limitation phrases present; 0 machine paths or secret patterns in the changed docs. |
| Production preview static check | `./node_modules/.bin/vite preview --host 127.0.0.1 --port 4189 --strictPort` + HTTP GET `/`, `/LICENSE`, `/THIRD_PARTY_NOTICES.md`, `assets/index-*.js`, `assets/index-*.css` | **not run at this head** — carried context: passed at candidate `71d950e` (byte-identical HTTP 200 responses, port 4189 closed). Build output at this head still contains those emitted files. Deferred to Tester. |
| Bundle / lazy boundary check | Static runtime-import scan of source (`rg`) plus the production build chunk list and the built-in tests asserting no static chart-library import and dynamic/lazy imports | **not run at this head** — carried context: passed at candidate `71d950e`. The build log at this head still shows separate lazy `lightweight-charts.production-*.js`, `binanceusdm-*.js`, `Cache-*.js`, `hyperliquid-*.js` and `lighter-*.js` chunks. Deferred to Tester. |
| Pages workflow static assertions | Node/static check over `.github/workflows/pages.yml` | **not run at this head** — carried context: passed at candidate `71d950e` (manual-only `workflow_dispatch`; no `push`/`pull_request`/`pull_request_target`/`schedule`/`release`/`tag` triggers; minimal `contents: read`, `pages: write`, `id-token: write` permissions; `github-pages` environment; `pages` concurrency with `cancel-in-progress: false`; pinned `checkout@v7`, `setup-node@v7`, `configure-pages@v6`, `upload-pages-artifact@v5`, `deploy-pages@v5`; Node 22 + `npm ci`; `path: dist`; `persist-credentials: false`; no secrets or untrusted `run` inputs). Workflow is unchanged versus `origin/main` at this head (`git diff --quiet` exit 0). |
| Pages/workflow read-only live checks | Read-only GitHub API lookups at this refresh: repository metadata, Pages site lookup, `pages.yml` workflow run list, target repository lookup, organization lookup | **pass (read-only)** at this refresh — repository `0xAnre/0xViz` is public with default branch `main`; Pages API returned 404 (not enabled); `pages.yml` run list total_count 0 (never executed); target `0xViz/0xviz.github.io` returned 404 (not resolvable); `0xViz` organization lookup returned 404 / not resolvable in this environment (organization API also notes an `admin:org` scope requirement for some organization data). No transfer, rename, Pages enablement, workflow run, publish, release or tag was performed. |
| Browser smoke | Headless Chromium CDP flows at earlier candidate `1cd0035` and merged integration PRs `#139`/`#141`/`#142`/`#143` preview evidence at their own heads | **not run at this head** — deferred to Tester. Earlier Coder smoke at `1cd0035` reached **Live** KPI Card and Candlestick Chart with real Binance public data, visible TradingView attribution link and 0 errors; merged PRs `#139` (`#136`), `#141` (`#130`), `#142` (`#77`) and `#143` (`#137`, merged at `71d950e`) carry their own browser preview evidence at their respective heads. No browser preview evidence exists yet for the merged `#129` multi-connector chart/tool selection or the Liquidations Table selector fix at `a1ea496`; final Tester must reproduce browser verification at the final PR head. Coder evidence only, not an independent Tester verdict. |
| Hosted preview | N/A — docs/static-notice build output only; no rendered UI, browser route or runtime behaviour change | **not run** (N/A, concrete docs-only/static-notice reason) |
| Final candidate verification / fresh Tester + Reviewer 2 verdicts | Full required verification at the exact final PR #140 head | **not run** — required before merge. |

Re-run every command above at the exact final PR #140 head: `npm ci`, `npm run typecheck`,
`npm run typecheck:connector`, `npm run build`, the emitted-notice `cmp` checks, all **68** deterministic
test files, dependency/license/vulnerability/notice audits, license and attribution checks, docs
assertions, the production preview static check, applicable browser smoke flows and performance
scenarios, and scope/protected-file checks. Do not carry these Coder results forward as final Tester or
Reviewer verdicts.

## Functionality

- [x] Shell, Canvas/Container placement, persisted layout, Workspace navigation, seven-theme appearance,
  Widget Library/My Widgets, compatibility warnings, sharing/import/export and Capabilities catalog merged
  and present at candidate `a1ea496`.
- [x] KPI Card, Trades Table, Candlestick Chart with seven indicators and shared data engines merged; `#135`
  indicators validated; real Binance public Trades and Candles were smoke-verified by the Coder at the
  earlier candidate. At candidate `a1ea496` the KPI Card and Trades Table share the multi-connector Trades
  engine and the Candlestick Chart/indicators use the shared multi-connector candle engine (Binance USD-M,
  Hyperliquid; Lighter has no Candles capability and is shown disabled with the registry reason).
- [x] Drawing tools integrated into the chart (`#136` / PR #139 merged at `febdc27`): all four DrawingTools
  (Line, Rectangle, Anchored VWAP, Fixed Range Volume Profile) are in the chart Tools menu and runtime with
  overlay rendering, handle editing, visibility/lock/settings/delete, chart-instance persistence,
  price-scale redraw and bounded hit testing. Deterministic drawing/drawingRuntime/scene/chart/candlestick
  suites exist; PR #139 carries browser preview evidence at its head.
- [x] Chart layers integrated into the chart (`#137` / PR #143 merged at `71d950e`, present at candidate
  `a1ea496`; head `77b490d9b706bc79c8f79e004858b7fa8c07516d` with independent Tester VERIFICATION PASS and
  Reviewer 2 APPROVE at that head): the six layers are wired into the Candlestick Chart with Liquidations,
  Price Levels and Position Markers controllers/engines, controls/visibility/pane order/removal, shared
  release/last-consumer cleanup and preserved indicators/drawings/theme. `tools/chart/layerRuntime.test.ts`
  exists in the 68 tracked test files; PR #143 carries browser preview evidence at its head (not rerun by
  this refresh).
- [x] Connector runtime selection across shared engines/tools/chart (`#129` / PR #144 merged at `a1ea496`;
  full integration `7abe966`, minimal MVP fix `6ca27b6`): one shared engine set over Binance USD-M,
  Hyperliquid and Lighter (`tools/chart/connectorRuntime.ts`) is reused by the KPI Card/Trades Table Trades
  engine, chart indicators and the Candlestick Chart, with one upstream per request key and last-consumer
  release. Registry-derived Connector/Symbol options keep unavailable options disabled with accurate
  reasons. The minimal fix enables only Binance USD-M in the Liquidations Table selector, disables Lighter
  with the deferred reason and rejects non-wired Liquidations connector selections before the runtime.
  Deferred post-release under the 2026-12-26 MVP scope exception: Lighter CVD/OBI indicator-level
  Connector/Instrument source and Lighter Liquidations Table multi-connector runtime. MDV browser runtime
  stays excluded pending external CORS/range approval (INT-7).
- [x] Liquidations Table Tool registration, Container hosting and BTC Liquidations Table / BTC VWAP
  Workspace preset compatibility (`#130` / PR #141 merged at `5113aeb`): 27 registry records (4/6/7/4/6),
  Liquidations Table hosted, BTC Liquidations Table 2/2 compatible and BTC VWAP Workspace 5/5 compatible
  through canonical validation; `tools/liquidations-table` 59-assertion suite. Live row availability is a
  recorded limitation below; the selector limitation at `71d950e` is resolved for first release by the
  merged `#129` minimal fix at `a1ea496`.
- [x] Sharing sanitizer/privacy release fix (`#77` / PR #142 merged at `27f4edf`, present at candidate
  `a1ea496`): release-blocking gaps from the `#55` pre-release record hardened with 537 deterministic
  assertions; residual non-blocking UI robustness notes remain below.
- [x] All approved frozen-scope integrations merged at candidate `a1ea496`; no release-blocking code task
  remains.
- [ ] Final full verification and fresh Tester verdict and Reviewer 2 verdict on the final PR #140 head.

## Performance evidence

Accepted evidence available from PR #122 (`#64`, tested head `b68ae00`): Coder-run benchmark in a temporary,
non-shipped harness (Apple M1 Pro, chrome-headless-shell 156.0.8078.4) comparing the simplified KPI Card/Sparkline
with a Bklit-style Motion/Chart Context reference:

- Isolated bundle feature increment: simplified **+44,920 B raw / +14,434 B gzip9** versus reference
  **+169,050 B raw / +53,757 B gzip9** (3.76× raw / 3.72× gzip9); no Motion/Chart Context/NumberFlow runtime
  dependency added.
- 25 live KPI Cards at the bounded 1024-sample Trades series versus the pre-optimization implementation:
  script time **398.9 → 108.2 ms** (−72.9%), live task time **498.3 → 185.0 ms** (−63.2%), retained JS heap
  **15,054.6 → 2,693.3 kB** (−82.1%), idle heap **7,964.2 → 1,593.7 kB** (−80.0%); at the optimized head
  25-card line cost was near flat versus one card (task 185.0 vs 173.4 ms), with 0 long tasks and p95 frame
  16.7 ms. Mixed line/area/bar at 25 cards reduced live heap 20,682.5 → 5,151.7 kB and long tasks 1 → 0.
- Versus the Bklit-style reference at 25 line cards: approximately 14.4× lower live task time, 18.6× lower
  script time, 9.0× lower live heap and 104× fewer layout passes; 0 vs 20 long tasks.

**Evidence limitations, stated honestly:** these numbers come from PR #122's temporary harness and were not
independently reproduced in full by the Tester (PR #122 merge record); that task also had no hosted or human
visual preview. They are accepted PR evidence, not measurements taken at `a1ea496`. The build sizes in the
table above are reproducible build-log observations only, not a controlled benchmark. The plan sets no numeric
budgets; final verification should compare blank Canvas, single KPI Card, paired KPI Card + Table and five-chart
BTC VWAP Workspace scenarios with the same device, browser and inputs. Those final-candidate scenario
comparisons remain **not run here**.

## Simplicity, dependencies and license review

- No new dependency, package script or runtime layer was added by this release-readiness task or the
  license/notice fix; the minimal `vite.config.ts` plugin uses Node's built-in `node:fs` only. The existing
  dependency set is reviewed above. The simplified KPI Card/Sparkline uses D3 modules and small adapted Bklit
  patterns, with no Motion/Chart Context/NumberFlow runtime stack.
- MIT-0 is retained: [LICENSE](../../LICENSE) is unchanged versus `origin/main` (MIT No Attribution, Copyright 2026
  0xAnre) and byte-identical in `dist/LICENSE` after the build.
- Third-party attribution: [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) preserves Bklit UI MIT
  attribution, D3 module ISC notices and the required Lightweight Charts NOTICE, and covers every runtime
  dependency and its license text.

## License and notices

- [x] `LICENSE` is MIT-0 and unchanged versus `origin/main` (verified by `git diff --quiet`); root `LICENSE`
  remains byte-identical and is emitted unchanged into `dist/LICENSE` (`cmp` exit 0 at the final candidate).
- [x] Upstream Lightweight Charts v5.4.0 `NOTICE` (fetched read-only from tag `v5.4.0`) matches the two
  attribution lines in [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md#tradingview-lightweight-charts)
  exactly (diff exit 0): `TradingView Lightweight Charts™` and `Copyright (с) 2025 TradingView, Inc.
  https://www.tradingview.com/`. The NOTICE text and section are preserved unchanged.
- [x] User-accessible chart attribution link: `CandlestickChartTool.tsx` renders
  `<a data-chart-attribution href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">` with
  the NOTICE text and enables `attributionLogo: true`; the built bundle contains that text and URL, and the
  earlier production browser smoke observed the link visible in the Candlestick Chart footer.
- [x] **Runtime notice coverage fixed (approved release-blocker fix, 2026-12-26):**
  [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) covers all **116 runtime packages** resolved by
  `package-lock.json` and `npm ls --all --omit=dev`: 101 MIT, 11 ISC, 2 Apache-2.0 (`class-variance-authority`,
  `lightweight-charts`), 1 OFL-1.1 (`@fontsource-variable/inter`) and 1 0BSD (`tslib`). Each package/version is
  listed with its copyright notice and source link, with full MIT, Apache-2.0, OFL-1.1, 0BSD, ISC and Lucide
  license texts as applicable. Dev-only packages are excluded and type-only declarations in the runtime graph
  (`@types/react`, `@types/react-dom`, `csstype`) are marked. Existing Bklit UI, D3 and Lightweight Charts
  sections and attribution are preserved verbatim.
- [x] **Notice files emitted into `dist/` (approved release-blocker fix, 2026-12-26):** the minimal `vite.config.ts`
  plugin `emit-license-notices` emits `LICENSE` and `THIRD_PARTY_NOTICES.md` as build assets. `cmp LICENSE
  dist/LICENSE` and `cmp THIRD_PARTY_NOTICES.md dist/THIRD_PARTY_NOTICES.md` both exit 0 at the final
  candidate head; `dist/` contains `LICENSE` (901 B) and `THIRD_PARTY_NOTICES.md` (36,458 B); existing aliases,
  React/Tailwind plugins and lazy chunks are unchanged. The prepared `pages.yml` workflow uploads `dist/` as-is,
  so no workflow change is needed.
- [ ] **Out-of-scope stale doc text (reported, not edited):** `docs/development/deployment/README.md` still says the
  build does not copy `LICENSE` or `THIRD_PARTY_NOTICES.md` into `dist/`; that statement is now stale. Editing
  deployment docs is outside this task's approved file scope and requires a separate approved documentation
  change.

## Documentation coverage

Available documentation: [architecture](../architecture/README.md), [development guide](../development/README.md),
[user guide](../user-guide/README.md), [hosting/self-hosting](../user-guide/hosting.md),
[deployment readiness](../development/deployment/README.md), Extension SDK guides, examples/templates, AI boundary,
and these release documents under `docs/roadmap/`.

Known gaps/limitations (no edits outside `docs/roadmap/` and the approved notice/build files here):

- `README.md` and `docs/user-guide/README.md` still describe an early build and state that no official hosting
  target is selected/published, while `#54` records the `https://0xviz.github.io` target preparation; the
  deployment doc records that updating user-facing distribution docs is a separate approved change.
- `docs/development/deployment/README.md` still records the pre-fix behavior that `LICENSE` and
  `THIRD_PARTY_NOTICES.md` are not copied into `dist/`; that statement is stale after this fix and was not edited
  because deployment docs are outside the approved file scope.

## Residual limitations and deferred items

- **Binance real forceOrder / CCXT 4.5.99 compatibility (known limitation, post-release follow-up):** installed
  CCXT 4.5.99 returns forceOrder payloads without `baseValue`/`quoteValue` required by the existing Binance
  connector normaliser, so the default Binance liquidation source may not deliver real events; the raw forceOrder
  stream was also quiet during the PR #143 preview window and no BTCUSDT liquidation event arrived in the PR #141
  12-second table preview. The Lighter liquidation path exercised the same shared engine/controller/chart
  integration path in PR #143's preview; deterministic tests cover canonical Binance liquidation normalisation.
  Per the user decision of 2026-12-26 this is recorded as a known limitation: no new task or pre-release fix round;
  connector compatibility is a post-release follow-up and does **not** delay release.
- **MarketLens chart adapter 8-largest-level cap (from merged `#137` / PR #143 record):** real MarketLens books
  contain tens of thousands of levels (observed snapshot: 33,675 rows); the chart adapter caps each side to the 8
  largest positions by quantity before the existing layer mapper builds candle-anchored series (keeping the chart
  renderable without changing layer modules or tests), and layer status detail reports the bounded chart count.
  This is merged in `#137` and present at candidate `a1ea496`; recorded in PR #143 and not browser-reverified by
  this refresh.
- **CCXT quiet factory teardown note (from merged `#137` / PR #143 record):** the layer runtime passes quiet CCXT
  exchange factories to the existing Hyperliquid/Lighter connectors so their asynchronous `unWatch*` sends do not
  race the connector's immediate `close()` during teardown; `close()` remains the hard stop and the connectors
  are unchanged. This is merged in `#137` and present at candidate `a1ea496`; recorded in PR #143 and not
  browser-reverified by this refresh.
- **Lighter OrderBook UI reachability and CVD/OBI indicator-level source (deferred post-release):** Lighter
  declares an extended `orderBook` capability and its connector implements `subscribeOrderBook`, wired into the
  shared Order Book engine, but the shipped Candlestick Chart connector selection only offers connectors that
  provide Candles; Lighter has no Candles capability and is shown disabled with the registry reason. Lighter
  OrderBook/OBI and CVD indicator-level Connector/Instrument selection is therefore not reachable from the
  shipped chart UI in this release and is deferred post-release under the approved MVP scope exception.
- **Polymarket dynamic runtime and Open Interest / Funding Rate consumers (deferred post-release):** the
  Polymarket connector resolves its markets/orderBook outcome instruments dynamically from market metadata at
  runtime (no fixed instruments declared) and has no shipped UI consumer or tool in this release. Open Interest
  and Funding Rate contracts exist and Binance USD-M metadata declares them, but no shipped Tool selects those
  data types in this release, so they have no UI consumer. Both are recorded post-release limitations and are
  not release blockers.
- **Live liquidation row availability:** the PR #141 browser preview opened the shipped Binance convergence stream
  with no errors, but no BTCUSDT liquidation event arrived during the 12-second observation window, so the table
  showed `Loading` with 0 rows; no synthetic or mocked browser data was used. The deterministic
  `tools/liquidations-table` suite (59 assertions) covers row formatting, the bounded 100-row buffer, throttled
  delivery, live/insufficient/error states, malformed drops and subscription lifecycle. Combined with the
  forceOrder/CCXT limit and external event availability, live rows may be absent.
- **MDV optional personal/independent service:** MDV is a read-only, keyless, optional independent connector for
  archived order-book snapshots whose default origin is `http://127.0.0.1:8000`. On HTTPS GitHub Pages, insecure
  HTTP is blocked as mixed content and the service would need an HTTPS endpoint with CORS permitted for
  `https://0xviz.github.io` plus runtime configuration; Pages does not host or bundle MDV. The merged `#129`
  first-release MVP exception keeps the MDV browser runtime excluded until external CORS/range approval (INT-7);
  MDV stays disabled in the KPI Card connector menu and is not live-verified.
- **Liquidations Table Lighter selector (resolved for first release by `#129` / PR #144):** at the earlier
  candidate `71d950e` the table runtime was single-Binance while its registry-derived Connector menu listed
  Lighter enabled, which Tester verification on PR #144 observed surfacing `Unknown connector "lighter".` The
  merged minimal MVP fix (`6ca27b6` at candidate `a1ea496`) enables only Binance USD-M in the selector, disables
  Lighter with the deferred first-release reason and rejects non-wired connector selections before the runtime.
  Lighter Liquidations Table multi-connector runtime is deferred post-release; the final-candidate refresh did
  not re-verify that UI in a browser.
- **First-release MVP scope exceptions (user decision 2026-12-26; merged in `#129` at `a1ea496`):** Lighter
  CVD/OBI indicator-level Connector/Instrument source and Lighter Liquidations Table multi-connector runtime are
  deferred post-release. The merged minimal fix disables Lighter in the Liquidations Table selector with an
  accurate deferred reason and rejects non-wired Liquidations selections; chart Connector/Symbol options are
  registry-derived so Lighter's missing Candles capability keeps it disabled with the registry reason. These
  deferred items are accepted for the minimum working first release and are not release blockers.
- **Remaining frozen-scope integration:** none. All approved frozen-scope integrations (`#129` / PR #144 at
  `a1ea496`, `#137` / PR #143 at `71d950e`, `#77` / PR #142 at `27f4edf`, `#136` / PR #139 at `febdc27`, `#130` /
  PR #141 at `5113aeb`, `#54` / PR #121) are merged and present at candidate `a1ea496`; no release-blocking code
  task remains.
- **Deferred non-blocking CapabilitiesCatalog layer-filter option:** the existing `CapabilitiesCatalog` type
  filter dropdown still offers only the four pre-existing types (`All types`, `Tool`, `Connector`, `Indicator`,
  `Drawing Tool`) while the catalog lists, labels and renders all six layer entries; `ui/catalog/CapabilitiesCatalog.tsx`
  remains unchanged. Recorded as a non-blocking follow-up on `#125`/`#134`.
- **Deferred non-blocking sharing UI robustness notes (residual after `#77`/PR #142):** immediate Blob URL
  revocation after anchor click is fragile outside Chromium, and the `sr-only` file input focus indication is not
  surfaced on the wrapper; legacy v0 share envelope is defined only by PR #104 (no historical artifact validated).
  No release-blocking sanitizer finding is open.
- **Non-release-blocking defects deferred post-release:** any release-nonblocking defects may be deferred
  post-release only when recorded; no release-blocking defect is deferred. Release-blocking findings are not
  deferred.
- **Verification limits:** the checks above are Coder-run local evidence at the final candidate head with
  minimal sanity checks only; the full deterministic suite, dependency/license audits, preview static check,
  browser smoke and performance scenarios were not rerun here. No fresh independent Tester verdict or Reviewer 2
  verdict exists for the final PR head yet.

## Final verification gate

Before the user decides merge, the independent **Tester** and **Reviewer 2** must verify the exact final PR #140
head. The Tester must rerun `npm ci`, `npm run typecheck`, `npm run typecheck:connector`, `npm run build`, the
emitted-notice `cmp` checks, all **68** deterministic test files, dependency/license/vulnerability/notice and
attribution audits, docs assertions, the production preview static check, browser smoke flows (including the
merged `#129` multi-connector chart/tool selection and the Liquidations Table selector fix), applicable
performance scenarios and scope/protected-file checks at that head, and report every check as pass/fail/not run.
Fresh **Tester** and **Reviewer 2** verdicts must correspond to the same current head. Until then the release is
**DRAFT / NOT MERGE-READY**.
