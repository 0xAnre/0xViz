# 0xViz Release Readiness Checklist (Provisional Candidate)

**Candidate snapshot:** `1cd0035031f6c67f529b35ce02d8c056e795be16` on `main` (2026-12-26), with the approved
minimum license/notice fixes applied at the PR #140 head.
**Status:** **NOT MERGE-READY** — provisional release-readiness evidence. Final verification must be refreshed
on the candidate after `#136`, `#137`, `#129` and `#130` merge (and the `#77` sanitizer fix is merged or explicitly
risk-accepted), with fresh Tester and Reviewer 2 verdicts on the final PR head. See [release notes](release-notes.md), [GitHub Pages readiness](github-pages-readiness.md),
[deployment readiness](../development/deployment/README.md) and [MIT-0 license](../../LICENSE).

Scope is frozen per the approved plan. This task adds the documentation under `docs/roadmap/` plus the approved
minimum release-blocking license/notice fixes (2026-12-26): complete runtime dependency coverage in
`THIRD_PARTY_NOTICES.md` and a minimal `vite.config.ts` plugin that emits `LICENSE` and `THIRD_PARTY_NOTICES.md`
into `dist/`. No new dependency, product feature or product-code behaviour is added. Preview is **N/A** because the
changed output is Markdown documentation and two build-emitted static notice files, with no rendered app, browser
route or runtime behaviour change. Browser smoke below is release verification evidence run by the Coder, not
product preview and not an independent Tester verdict.

## Checks run at PR #140 license/notice-fix head (`2026-12-26`, on candidate `1cd0035`)

Product source and `package.json`/`package-lock.json` are unchanged from candidate `1cd0035`. The checks below were
run at this PR head (2026-12-26) unless a row explicitly records earlier evidence carried from `1cd0035`.

| Check | Exact command | Result |
| --- | --- | --- |
| Clean install | `npm ci` | **pass at `1cd0035`** — 369 packages added, 376 audited, 0 vulnerabilities; pre-existing npm `allow-scripts` warnings for `bufferutil`, `ccxt`, `fsevents`. **Not rerun at this head**: `package.json` and `package-lock.json` are unchanged and the installed tree matches the lock (verified by the dependency and license audits below). |
| App typecheck | `npm run typecheck` | **pass** at this head (`tsc --noEmit`, exit 0). |
| Connector typecheck | `npm run typecheck:connector` | **pass** at this head (strict standalone `tsc`, exit 0). |
| Production build | `npm run build` | **pass** at this head (`tsc --noEmit && vite build`, built in 333–420 ms across two runs, `dist/` 1.8 MB). Output: `index-*.js` 507.99 kB raw / 151.89 kB gzip; lazy `lightweight-charts.production-*.js` 195.53 kB / 62.82 kB gzip; lazy `binanceusdm-*.js` 852.57 kB / 175.44 kB gzip; CSS 41.23 kB / 8.44 kB gzip. Existing warnings only: Vite externalized `crypto` for CCXT and chunk-size > 500 kB. Lazy chunks remain separate. |
| Emitted notice files | `cmp LICENSE dist/LICENSE`; `cmp THIRD_PARTY_NOTICES.md dist/THIRD_PARTY_NOTICES.md`; `find dist -maxdepth 2 -type f` | **pass** — both `cmp` exit 0 (byte-identical); `dist/` includes `LICENSE` (0.90 kB) and `THIRD_PARTY_NOTICES.md` (36.45 kB). |
| Deterministic tests | `for f in $(git ls-files '*.test.ts'); do node "$f" \|\| exit 1; done` | **pass** at this head — **64/64** test files, 0 failures. No aggregate npm test script exists; each suite is run directly with Node 24 type stripping. Final candidate expected to reach 66/66 after `#136`/PR #139 adds two drawing test files. |
| Whitespace / patch hygiene | `git diff --check` | **pass** (exit 0). |
| Scope diff | `git diff --name-only origin/main...HEAD` | **pass** — the three `docs/roadmap/` documents, `THIRD_PARTY_NOTICES.md` and `vite.config.ts` only (approved minimum license/notice fix; threshold exception recorded on #55/PR #140 with actual files/net). |
| Protected files unchanged | `git diff --quiet origin/main -- LICENSE package.json package-lock.json .github/workflows/pages.yml docs/development/deployment/README.md` | **pass** (exit 0). `LICENSE` remains MIT-0 and byte-identical; no package, lock, workflow, deployment-doc or application-source change. |
| Dependency tree | `npm ls --all --omit=dev`; `npm ls --depth=0 --omit=dev` | **pass** (both exit 0). One `UNMET OPTIONAL DEPENDENCY utf-8-validate` platform entry; no invalid, extraneous or missing required packages. |
| Vulnerability audit | `npm audit --json` | **pass** — 0 info/low/moderate/high/critical vulnerabilities. |
| Runtime license audit | Node scan of `package-lock.json` and installed package metadata for non-dev packages | **pass** — 116 runtime packages: 101 MIT, 11 ISC, 2 Apache-2.0 (`class-variance-authority`, `lightweight-charts`), 1 OFL-1.1 (`@fontsource-variable/inter`), 1 0BSD (`tslib`); 0 missing license fields; no copyleft license. |
| Third-party notices coverage | Automated check that all 116 runtime packages appear in `THIRD_PARTY_NOTICES.md` with installed versions and license texts | **pass** — all 116 packages covered (101 MIT rows verified); Apache 2.0, OFL 1.1, 0BSD and ISC texts present; existing Bklit UI, D3 and TradingView Lightweight Charts sections and NOTICE attribution preserved unchanged. |
| License/notice files and chart attribution | `rg -n "data-chart-attribution\|TRADINGVIEW_URL\|ATTRIBUTION_TEXT\|attributionLogo: true" tools/candlestick/CandlestickChartTool.tsx THIRD_PARTY_NOTICES.md`; grep built bundle and `dist/THIRD_PARTY_NOTICES.md` for attribution text and URL; upstream NOTICE comparison | **pass** — attribution text and `https://www.tradingview.com/` URL present in built JS and emitted notices; existing chart attribution link unchanged. |
| Docs link/anchor/content assertions | Temporary uncommitted Node checker run from the repository root: resolves every relative Markdown link and heading anchor in `docs/roadmap/*.md` (including links into `THIRD_PARTY_NOTICES.md`), and asserts required release, license/notice-fix, dist-copy, Pages and final-refresh phrases | **pass** — all links/anchors resolved; see results recorded on the PR for this head. |
| Production preview static check | `./node_modules/.bin/vite preview --host 127.0.0.1 --port 4187 --strictPort` + HTTP GET `/`, `/LICENSE`, `/THIRD_PARTY_NOTICES.md`, built JS/CSS assets | **pass** — served the current `dist/index.html`, byte-identical `/LICENSE` and `/THIRD_PARTY_NOTICES.md`, assets HTTP 200; port 4187 closed. Vite preview's SPA fallback returns 200 for an unknown path; GitHub Pages serves its 404 as described in the Pages readiness doc. |
| Browser smoke | Headless Chromium 156.0.8078.80 over CDP flows at `1cd0035` (dev server and production preview) | **not rerun at this head** — app source and lazy chunk boundaries are unchanged; prior recorded smoke at `1cd0035` reached **Live** KPI Card and Candlestick Chart flows with real Binance public data, visible TradingView attribution link and 0 console/page/network/HTTP errors. This is earlier Coder evidence, not an independent Tester verdict. |
| Workflow/Pages live checks | Read-only GitHub API lookups at `1cd0035`: Pages site lookup, `pages.yml` workflow run list, repository visibility, target repository lookup | **pass (read-only, not rerun here)** — Pages API returned 404 (not enabled), `pages.yml` has no runs (unexecuted), repository `0xAnre/0xViz` is public, target `0xViz/0xviz.github.io` not resolvable. No transfer, rename, Pages change, workflow dispatch, deployment, release or tag performed. |
| Final candidate verification / fresh Tester + Reviewer 2 verdicts | After `#136`/`#137`/`#129`/`#130` merge and `#77` sanitizer fix | **not run** — required before merge. |

Re-run the commands above, the emitted-notice `cmp` checks, the browser smoke flows, and the docs assertions at the
final candidate head after all remaining integrations merge. Do not carry these Coder results forward as final
Tester or Reviewer verdicts.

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

- No new dependency, package script or runtime layer was added by this release-readiness task or the
  license/notice fix; the minimal `vite.config.ts` plugin uses Node's built-in `node:fs` only. The existing
  dependency set is reviewed above. The simplified KPI Card/Sparkline uses D3 modules and small adapted Bklit
  patterns, with no Motion/Chart Context/NumberFlow runtime stack.
- MIT-0 is retained: [LICENSE](../../LICENSE) is unchanged versus `origin/main` (MIT No Attribution, Copyright 2026
  0xAnre) and byte-identical in `dist/LICENSE` after the build.
- Third-party attribution: [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) preserves Bklit UI MIT
  attribution, D3 module ISC notices and the required Lightweight Charts NOTICE, and now covers every runtime
  dependency and its license text.

## License and notices

- [x] `LICENSE` is MIT-0 and unchanged versus `origin/main` (verified by `git diff --quiet`); root `LICENSE`
  remains byte-identical and is emitted unchanged into `dist/LICENSE` (`cmp` exit 0).
- [x] Upstream Lightweight Charts v5.4.0 `NOTICE` (fetched read-only from tag `v5.4.0`) matches the two
  attribution lines in [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md#tradingview-lightweight-charts)
  exactly (diff exit 0): `TradingView Lightweight Charts™` and `Copyright (с) 2025 TradingView, Inc.
  https://www.tradingview.com/`. The NOTICE text and section are preserved unchanged.
- [x] User-accessible chart attribution link: `CandlestickChartTool.tsx` renders
  `<a data-chart-attribution href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">` with
  the NOTICE text and enables `attributionLogo: true`; the built bundle contains that text and URL, and the
  production browser smoke at `1cd0035` observed the link visible in the Candlestick Chart footer.
- [x] **Runtime notice coverage fixed (approved release-blocker fix, 2026-12-26):**
  [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) now covers all **116 runtime packages** resolved by
  `package-lock.json` and `npm ls --all --omit=dev`: 101 MIT, 11 ISC, 2 Apache-2.0 (`class-variance-authority`,
  `lightweight-charts`), 1 OFL-1.1 (`@fontsource-variable/inter`) and 1 0BSD (`tslib`). Each package/version is
  listed with its copyright notice and source link, with full MIT, Apache-2.0, OFL-1.1, 0BSD, ISC and Lucide
  license texts as applicable. Dev-only packages are excluded and type-only declarations in the runtime graph
  (`@types/react`, `@types/react-dom`, `csstype`) are marked. Existing Bklit UI, D3 and Lightweight Charts
  sections and attribution are preserved verbatim.
- [x] **Notice files emitted into `dist/` (approved release-blocker fix, 2026-12-26):** the minimal `vite.config.ts`
  plugin `emit-license-notices` emits `LICENSE` and `THIRD_PARTY_NOTICES.md` as build assets. `cmp LICENSE
  dist/LICENSE` and `cmp THIRD_PARTY_NOTICES.md dist/THIRD_PARTY_NOTICES.md` both exit 0; `dist/` contains
  `LICENSE` (0.90 kB) and `THIRD_PARTY_NOTICES.md` (36.45 kB); existing aliases, React/Tailwind plugins and lazy
  chunks are unchanged. The prepared `pages.yml` workflow uploads `dist/` as-is, so no workflow change is needed.
- [ ] **Out-of-scope stale doc text (reported, not edited):** `docs/development/deployment/README.md` still says the
  build does not copy `LICENSE` or `THIRD_PARTY_NOTICES.md` into `dist/`; that statement is now stale. Editing
  deployment docs is outside this task's approved file scope and requires a separate approved documentation
  change.

## Documentation coverage

Available documentation: [architecture](../architecture/README.md), [development guide](../development/README.md),
[user guide](../user-guide/README.md), [hosting/self-hosting](../user-guide/hosting.md),
[deployment readiness](../development/deployment/README.md), Extension SDK guides, examples/templates, AI boundary,
and these release documents under `docs/roadmap/`.

Known gaps/limitations (no edits outside `docs/roadmap/` here):

- `README.md` and `docs/user-guide/README.md` still describe an early build and state that no official hosting
  target is selected/published, while `#54` records the `https://0xviz.github.io` target preparation; the
  deployment doc records that updating user-facing distribution docs is a separate approved change.
- `docs/development/deployment/README.md` still records the pre-fix behavior that `LICENSE` and
  `THIRD_PARTY_NOTICES.md` are not copied into `dist/`; that statement is stale after this fix and was not edited
  because deployment docs are outside the approved file scope.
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
- **Sharing privacy and sanitizer review (pending `#77`):** the `#55` pre-release review record on PR #104 documents
  allowlist/regex gaps (event-handler keys and free-text handler strings, free-text personal data/secrets, wallet
  address regex case/format limits, custom-key market payloads, removed-field underreporting, Blob URL revocation
  portability and input focus styling). The user approved the minimum sanitizer/privacy hardening and regression
  tests on `#77` (2026-12-26, tracked separately from this PR); until `#77` is merged and verified, these must be
  reviewed, fixed, or explicitly accepted by the user as a recorded risk before release readiness is declared
  complete. This draft does not mark them accepted.
- **Non-release-blocking defects deferred post-release:** the Capabilities catalog layer type-filter option
  recorded on `#125`/`#134` is non-blocking and may be deferred; any other non-blocking cosmetic/style findings may
  be deferred only if they are not release-blocking, and must be recorded on the Issue/PR. Release-blocking
  findings are not deferred.
- **Verification limits:** browser smoke and checks above are Coder-run local evidence only. No hosted preview,
  human visual preview, independent Tester verdict or Reviewer verdict exists for this draft yet.

## Final-candidate refresh requirement

Before the user decides merge, the final candidate must be synced after `#136`, `#137`, `#129` and `#130` merge
(and `#77` sanitizer fix merged or explicitly risk-accepted), these release notes/checklist/Pages readiness docs
refreshed to the final head, all required commands, tests (expect at least 66/66 test files after `#136`), browser
smoke flows, applicable performance scenarios, license/notice/attribution audits, emitted-notice `cmp` checks and
docs assertions rerun, and fresh **Tester** and **Reviewer 2** verdicts obtained on the same final PR head. Until
then the release is **NOT MERGE-READY**.
