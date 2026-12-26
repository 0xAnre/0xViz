# 0xViz Release Readiness Checklist (Provisional Candidate)

**Candidate snapshot:** `1cd0035031f6c67f529b35ce02d8c056e795be16` on `main` (2026-12-26).
**Status:** **NOT MERGE-READY** — provisional release-readiness evidence. Final verification must be refreshed
on the candidate after `#136`, `#137`, `#129` and `#130` merge, with fresh Tester and Reviewer 2 verdicts on the
final PR head. See [release notes](release-notes.md), [GitHub Pages readiness](github-pages-readiness.md),
[deployment readiness](../development/deployment/README.md) and [MIT-0 license](../../LICENSE).

Scope is frozen per the approved plan; this task adds only documentation under `docs/roadmap/`. Preview is
**N/A** because the changed output is Markdown documentation with no rendered app, browser route, asset or
runtime behaviour change. Browser smoke below is release verification evidence run by the Coder, not product
preview and not an independent Tester verdict.

## Checks run at candidate `1cd0035`

Executable checks were run from the repository root at `1cd0035` and repeated after adding these three docs with
the same results (the docs-only diff does not change executable inputs).

| Check | Exact command | Result |
| --- | --- | --- |
| Clean install | `npm ci` | **pass** — 369 packages added, 376 audited, 0 vulnerabilities; pre-existing npm `allow-scripts` warnings for `bufferutil`, `ccxt`, `fsevents`. |
| App typecheck | `npm run typecheck` | **pass** (`tsc --noEmit`, exit 0). |
| Connector typecheck | `npm run typecheck:connector` | **pass** (strict standalone `tsc`, exit 0). |
| Production build | `npm run build` | **pass** (`tsc --noEmit && vite build`, built in 260–296 ms across two runs, `dist/` 1.8 MB). Output: `index-*.js` 507.99 kB raw / 151.89 kB gzip; lazy `lightweight-charts.production-*.js` 195.53 kB / 62.82 kB gzip; lazy `binanceusdm-*.js` 852.57 kB / 175.44 kB gzip; CSS 41.20 kB / 8.42 kB gzip. Existing warnings only: Vite externalized `crypto` for CCXT and chunk-size > 500 kB. |
| Deterministic tests | `for f in $(git ls-files '*.test.ts'); do node "$f" \|\| exit 1; done` | **pass** — **64/64** test files at `1cd0035`. No aggregate npm test script exists; each suite is run directly with Node 24 type stripping. Final candidate expected to reach 66/66 after `#136`/PR #139 adds two drawing test files. |
| Whitespace / patch hygiene | `git diff --check` | **pass** (exit 0). |
| Scope diff | `git diff --name-only origin/main...HEAD` | **pass** — three new files under `docs/roadmap/` only. |
| Protected files unchanged | `git diff --quiet origin/main -- LICENSE THIRD_PARTY_NOTICES.md package.json package-lock.json .github/workflows/pages.yml docs/development/deployment/README.md` | **pass** (exit 0). |
| Dependency tree | `npm ls --depth=0`; `npm ls --all` | **pass** (both exit 0). `npm ls --all` reports 72 `UNMET OPTIONAL DEPENDENCY` platform entries for other OS/arch; no invalid, extraneous or missing required packages. |
| Vulnerability audit | `npm audit --json` | **pass** — 0 info/low/moderate/high/critical vulnerabilities. |
| Runtime license audit | Node scan of `package-lock.json` and installed package metadata for non-dev packages | **pass** — 116 runtime packages: 101 MIT, 11 ISC, 2 Apache-2.0 (`class-variance-authority`, `lightweight-charts`), 1 OFL-1.1 (`@fontsource-variable/inter`), 1 0BSD (`tslib`); 0 missing license fields; no copyleft license. |
| License/notice files and chart attribution | `rg -n "data-chart-attribution\|TRADINGVIEW_URL\|ATTRIBUTION_TEXT\|attributionLogo: true" tools/candlestick/CandlestickChartTool.tsx THIRD_PARTY_NOTICES.md`; grep built bundle for attribution text and URL; upstream NOTICE comparison | **pass with gaps** — see [License and notices](#license-and-notices). |
| Docs link/anchor/content assertions | Temporary uncommitted Node checker run from the repository root: resolves every relative Markdown link and heading anchor in `docs/roadmap/*.md`, and asserts required release, license, Pages and final-refresh phrases | **pass** — see results recorded on the PR for this head. |
| Browser smoke, dev server | `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`, headless Chromium 156.0.8078.80 over CDP with a temporary uncommitted driver | **pass** — page rendered; Tool → KPI Card → Add Container → Connector `binance-usdm` → Instrument `BTCUSDT` → Data type `trades` → Value `last-price` reached **Live** with 12 points and Last Price 49,956.90 using real Binance public data (`fapi.binance.com` exchangeInfo plus lazy CCXT Binance stream); 0 console/page/log/network/HTTP errors; port 5173 and debug port closed. |
| Browser smoke, production preview | `npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort`, same headless flow | **pass** — same KPI flow reached **Live** with 4 points and Last Price 49,956.90; 0 errors; port 4173 and debug port closed. Candlestick Chart flow also reached **Live** with 500 real Binance 1h candles (`fapi/v1/klines?interval=1h&limit=500&symbol=BTCUSDT`), lazy `lightweight-charts` asset loaded, visible attribution anchor with href `https://www.tradingview.com/`, `rel="noopener noreferrer"`, `target="_blank"`, 0 errors; ports closed. |
| Workflow/Pages live checks | Read-only GitHub API: Pages site lookup, `pages.yml` workflow run list, repository visibility, target repository lookup | **pass (read-only)** — Pages API returned 404 (not enabled), `pages.yml` has no runs (unexecuted), repository `0xAnre/0xViz` is public, target `0xViz/0xviz.github.io` not resolvable. No transfer, rename, Pages change, workflow dispatch, deployment, release or tag performed. |

Re-run the commands above, the browser smoke flows, and the docs assertions at the final candidate head after all
remaining integrations merge. Do not carry these Coder results forward as final Tester or Reviewer verdicts.

## Functionality

- [x] Shell, Canvas/Container placement, persisted layout, Workspace navigation, seven-theme appearance, Widget
  Library/My Widgets, compatibility warnings, sharing/import/export and Capabilities catalog merged at `1cd0035`.
- [x] KPI Card, Trades Table, Candlestick Chart with seven indicators and the shared data engines merged at
  `1cd0035`; real Binance public Trades and Candles smoke-verified by the Coder on dev and production preview.
- [ ] Drawing tools integrated into the chart (`#136`/PR #139 open).
- [ ] Chart layers integrated into the chart (`#137` pending).
- [ ] Connector runtime selection across shared engines/tools/chart (`#129` pending; only Binance verified in
  browser smoke at this candidate; chart exchange menu currently lists `binance-usdm` and `hyperliquid`).
- [ ] Liquidations Table Tool registration, Container hosting and BTC Liquidations Table preset compatibility
  (`#130` pending; currently missing-module and VWAP Workspace layer/drawing runtime depends on `#136`/`#137`).
- [ ] Final fresh Tester verdict and Reviewer 2 verdict on the final candidate head.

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
visual preview. They are accepted PR evidence, not measurements taken at `1cd0035`. The `1cd0035` build sizes in
the table above are reproducible build-log observations only, not a controlled benchmark. The plan sets no
numeric budgets; final verification should compare blank Canvas, single KPI Card, paired KPI Card + Table and
five-chart BTC VWAP Workspace scenarios with the same device, browser and inputs. Those final-candidate
scenario comparisons remain **not run here**.

## Simplicity, dependencies and license review

- No new dependency, package script or runtime layer was added by this release-readiness task; the existing
  dependency set is reviewed above. The simplified KPI Card/Sparkline uses D3 modules and small adapted Bklit
  patterns, with no Motion/Chart Context/NumberFlow runtime stack.
- MIT-0 is retained: [LICENSE](../../LICENSE) is unchanged at `1cd0035` (MIT No Attribution, Copyright 2026
  0xAnre), and no agent edited license or notice files outside `docs/roadmap/`.
- Third-party attribution: [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) preserves Bklit UI MIT
  attribution, D3 module ISC notices and the required Lightweight Charts NOTICE.

## License and notices

- [x] `LICENSE` is MIT-0 and unchanged versus `origin/main` (verified by `git diff --quiet`).
- [x] Upstream Lightweight Charts v5.4.0 `NOTICE` (fetched read-only from tag `v5.4.0`) matches the two
  attribution lines in [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md#tradingview-lightweight-charts)
  exactly (diff exit 0): `TradingView Lightweight Charts™` and `Copyright (с) 2025 TradingView, Inc.
  https://www.tradingview.com/`.
- [x] User-accessible chart attribution link: `CandlestickChartTool.tsx` renders
  `<a data-chart-attribution href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">` with
  the NOTICE text and enables `attributionLogo: true`; the built bundle contains that text and URL, and the
  production browser smoke observed the link visible in the Candlestick Chart footer.
- [ ] **Notice coverage gap (outside `docs/roadmap/` scope; report only):** `THIRD_PARTY_NOTICES.md` covers adapted
  Bklit code, D3 modules and Lightweight Charts/fancy-canvas/tslib, but does not enumerate or preserve license
  texts for the remaining runtime dependencies, including React/React DOM, Radix UI, lucide-react, ccxt,
  react-grid-layout, `class-variance-authority` (Apache-2.0), `@fontsource-variable/inter` (OFL-1.1) and
  transitive MIT/ISC packages. All license metadata fields are present, but a complete third-party notice bundle
  for publication needs a separately approved notice/docs change before final release readiness.
- [ ] **Notice files not in `dist/`:** the build copies neither `LICENSE` nor `THIRD_PARTY_NOTICES.md` into the
  published artifact; current deployment documentation records this as existing behavior and serving notice files
  directly would need a separate approved change.

## Documentation coverage

Available documentation: [architecture](../architecture/README.md), [development guide](../development/README.md),
[user guide](../user-guide/README.md), [hosting/self-hosting](../user-guide/hosting.md),
[deployment readiness](../development/deployment/README.md), Extension SDK guides, examples/templates, AI boundary,
and these release documents under `docs/roadmap/`.

Known gaps/limitations (no edits outside `docs/roadmap/` here):

- `README.md` and `docs/user-guide/README.md` still describe an early build and state that no official hosting
  target is selected/published, while `#54` records the `https://0xviz.github.io` target preparation; the
  deployment doc records that updating user-facing distribution docs is a separate approved change.
- Final integration tasks `#136`/`#137`/`#129`/`#130` may require documentation updates once merged; refresh these
  release docs and any user-facing coverage on the final candidate head.

## Residual limitations and deferred items

- **Live network:** all connectors fetch public data directly from the browser. Availability, rate limits, CORS
  policies, websocket connectivity and geographic restrictions are external; at `1cd0035` only Binance public
  data was browser-smoke-verified. Other connectors/engines are merged as modules but runtime selection is
  pending `#129` and not live-verified end-to-end here.
- **MDV optional personal service:** MDV is a read-only, keyless, optional independent connector for archived
  order-book snapshots whose default origin is `http://127.0.0.1:8000`. On HTTPS GitHub Pages, insecure HTTP is
  blocked as mixed content and the service would need an HTTPS endpoint with CORS permitted for the site origin
  plus runtime configuration; Pages does not host or bundle MDV. Runtime integration is pending `#129`.
- **Pending frozen-scope integrations:** `#136` drawing tools in chart, `#137` chart layers, `#129` multi-connector
  runtime selection and `#130` Liquidations Table registration/presets are release-blocking until merged/verified.
- **Sharing privacy and sanitizer review (open):** the `#55` pre-release review record on PR #104 documents
  allowlist/regex gaps (event-handler keys and free-text handler strings, free-text personal data/secrets, wallet
  address regex case/format limits, custom-key market payloads, removed-field underreporting, Blob URL revocation
  portability and input focus styling). These must be reviewed, fixed, or explicitly accepted by the user as a
  recorded risk before release readiness can be declared complete; this draft does not mark them accepted.
- **Non-release-blocking defects deferred post-release:** the Capabilities catalog layer type-filter option
  recorded on `#125`/`#134` is non-blocking and may be deferred; any other non-blocking cosmetic/style findings may
  be deferred only if they are not release-blocking, and must be recorded on the Issue/PR. Release-blocking
  findings are not deferred.
- **Verification limits:** browser smoke and checks above are Coder-run local evidence only. No hosted preview,
  human visual preview, independent Tester verdict or Reviewer verdict exists for this draft yet.

## Final-candidate refresh requirement

Before the user decides merge, the final candidate must be synced after `#136`, `#137`, `#129` and `#130` merge,
these release notes/checklist/Pages readiness docs refreshed to the final head, all required commands, tests
(expect at least 66/66 test files after `#136`), browser smoke flows, applicable performance scenarios,
license/notice audits and docs assertions rerun, and fresh **Tester** and **Reviewer 2** verdicts obtained on the
same final PR head. Until then the release is **NOT MERGE-READY**.
