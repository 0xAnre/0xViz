# 0xViz GitHub Pages Readiness — `https://0xviz.github.io`

**Snapshot:** `2026-12-26`, final release candidate `a1ea496e178193fe40cc3acc8175284e4ca840f7` on `main`;
PR #140 branch refreshed by merging `origin/main` (merge commit
`3495868615f99d9cc443d9139e17655f0b7fe74f`) and updating these readiness documents. The approved minimum
license/notice fixes are applied at the PR #140 head. This document records readiness only. **No
repository transfer or rename, organization change, Pages enablement, workflow dispatch, live deployment,
release/tag publication or credential handling has been performed.** See
[release notes](release-notes.md), [release readiness checklist](release-readiness-checklist.md) and the
detailed [GitHub Pages deployment readiness](../development/deployment/README.md) preparation (`#54` /
PR #121).

## Target and exact repository requirement

The hosting target is `https://0xviz.github.io` on the free `0xViz` organization. GitHub Pages serves an
organization site at `https://<organization>.github.io` only from a public organization repository named
`<organization>.github.io`; the target therefore requires **`0xViz/0xviz.github.io`**.

The current repository is **`0xAnre/0xViz`** (verified public at snapshot), not `0xViz/0xviz.github.io`.
Enabling Pages on the current repository would produce a project site at `https://0xanre.github.io/0xViz/`
served from a subpath (and would require a Vite `base` change), not the target root URL. Transfer to the
`0xViz` organization and rename to `0xviz.github.io` require separate explicit user approval and a
separately approved task because they affect remotes, clone URLs, issue/PR links, settings and
documentation references.

## Read-only status checks at final-candidate snapshot

Checked read-only via GitHub API while refreshing these docs at the final-candidate snapshot
(2026-12-26):

- Current repository `0xAnre/0xViz`: public, default branch `main`.
- GitHub Pages API lookup for `0xAnre/0xViz`: HTTP 404 — Pages is **not enabled**.
- Workflow run list for `.github/workflows/pages.yml`: total count 0, no runs — the workflow has never
  been dispatched or executed.
- Target repository `0xViz/0xviz.github.io`: HTTP 404 — not resolvable from this environment; the target
  repository does not exist or is not accessible, so the organization/repository prerequisite is not met.
- Organization lookup for `0xViz`: HTTP 404 / not resolvable in this environment (the organization API also
  reports that an `admin:org` scope would be required to request some organization data). The `0xViz`
  organization and `0xviz.github.io` repository prerequisite is not confirmed accessible and is not
  created or changed here.
- No transfer, rename, Pages enablement, workflow run, publish, tag or release was performed. Workflow
  file `.github/workflows/pages.yml` is unchanged versus `origin/main` (`git diff --quiet` exit 0).

## Build artifact and static hosting behavior

- Build command: `npm ci` then `npm run build` (`tsc --noEmit && vite build`), writing static HTML, JS,
  CSS and font assets to `dist/` (~2.1 MB at the final candidate; `dist/` is Git-ignored and not
  committed). The build needs no backend, server runtime, environment variable, secret or extra
  dependency. The prepared workflow uploads `dist/` as the Pages artifact.
- Build-log observations at the final candidate head (`npm run build`, built in 299 ms): `dist/index.html`
  (0.45 kB / 0.29 kB gzip), root `LICENSE` (0.90 kB / 901 B) and `THIRD_PARTY_NOTICES.md` (36.45 kB /
  36,458 B), hashed CSS `index-*.css` (41.53 kB raw / 8.49 kB gzip) and JS entry `index-*.js` (625.47 kB
  raw / 183.96 kB gzip), separate lazy `lightweight-charts.production-*.js` (195.53 kB / 62.82 kB gzip),
  `binanceusdm-*.js` (551.42 kB / 94.68 kB gzip), `Cache-*.js` (301.90 kB / 82.34 kB gzip),
  `hyperliquid-*.js` (106.04 kB / 25.01 kB gzip), `lighter-*.js` (75.41 kB / 17.32 kB gzip), a
  `browser-*.js` chunk (4.09 kB / 2.13 kB gzip) and seven Inter font files. Only existing non-failing
  build warnings remain: Vite externalized `crypto` for CCXT and a >500 kB chunk-size notice for the
  lazy CCXT chunk.
- Emitted notice files: the minimal `vite.config.ts` plugin `emit-license-notices` emits `LICENSE`
  (901 B) and `THIRD_PARTY_NOTICES.md` (36,458 B) into `dist/` as static assets. At the final candidate,
  `cmp LICENSE dist/LICENSE` and `cmp THIRD_PARTY_NOTICES.md dist/THIRD_PARTY_NOTICES.md` both exit 0, so
  the Pages artifact carries the MIT-0 license and the complete third-party notices without any workflow
  change. The production static preview check (serving `/`, `/LICENSE`, `/THIRD_PARTY_NOTICES.md`,
  `assets/index-*.js` and `assets/index-*.css` byte-identically with HTTP 200 and port 4189 closed) was
  verified at candidate `71d950e` and is not rerun by this final-candidate documentation refresh; the
  Tester must rerun it at the final PR head.
- Base path: `vite.config.ts` sets no `base`, so Vite uses root `/`, matching the organization Pages site
  at `https://0xviz.github.io`. No Vite change is needed for this target.
- HTTPS/no custom DNS: `https://0xviz.github.io` is the GitHub Pages `github.io` host. No custom domain,
  `CNAME` or DNS change is assumed; GitHub provisions HTTPS for the site and **Enforce HTTPS** must be
  kept enabled when Pages is enabled. Any custom domain/DNS/certificate change requires separate explicit
  approval. `dist/` contains no `CNAME` or `404.html` file.
- SPA/404 assessment: the app has one HTML entry (`index.html`) and no client-side URL routes; layouts
  and settings live in browser `localStorage`. Reloading `/` works, generated assets resolve under root
  `/`, and an unknown deep path returns GitHub Pages' 404 (Vite preview's SPA fallback returns 200
  locally, as noted in the checklist). No SPA rewrite or `404.html` fallback is required for the current
  app; revisit only if client-side routing is introduced later.

## Prepared manual-only workflow

[`.github/workflows/pages.yml`](../../.github/workflows/pages.yml) is merged but **unexecuted** and
publishes nothing by itself. Static assertions against the workflow passed at candidate `71d950e` and the
workflow file is unchanged versus `origin/main` at the final candidate:

- Trigger: `workflow_dispatch` only (manual); no `push`, branch, tag, schedule, release or pull request
  trigger, so merging cannot deploy. Each live run requires separate user approval; after explicit
  approval, adding a `push`-to-`main` trigger requires its own approved workflow change.
- Minimal permissions: `contents: read`, `pages: write`, `id-token: write` only; job environment
  `github-pages` with deployment URL from the `actions/deploy-pages` step output.
- Concurrency: group `pages`, `cancel-in-progress: false`; Node.js `22` with npm cache keyed by the
  lockfile and `npm ci`.
- Pinned actions: `actions/checkout@v7` (`persist-credentials: false`), `actions/setup-node@v7`,
  `actions/configure-pages@v6` (default `enablement: false`, so the workflow does not enable Pages),
  `actions/upload-pages-artifact@v5` (`path: dist`), `actions/deploy-pages@v5`.
- No repository/organization/environment secrets, third-party actions, untrusted inputs in `run` blocks
  or `pull_request_target` trigger.

## Optional MDV service and live-network limitations

MDV (Market Data Vault) is an **optional personal/independent service**, not hosted or bundled by GitHub
Pages. Its connector for archived BTCUSDT order-book snapshots defaults to `http://127.0.0.1:8000`, is
read-only and keyless, and would require an HTTPS endpoint with CORS allowed for
`https://0xviz.github.io` (plus runtime origin configuration) because browsers block insecure `http://`
requests from an HTTPS page as mixed content. The merged `#129` first-release MVP scope exception keeps
the MDV browser runtime excluded until external CORS/range approval (INT-7); MDV stays disabled in the KPI
Card connector menu and is not live-verified. Other connectors fetch public exchange/provider APIs
directly from the browser, subject to provider availability, rate limits, CORS and geographic
restrictions.

Live-liquidation availability on the published site is also subject to the recorded Binance forceOrder /
CCXT 4.5.99 `baseValue`/`quoteValue` compatibility limitation(s) in the
[release notes](release-notes.md) and [release readiness checklist](release-readiness-checklist.md); this
is a recorded post-release connector follow-up and does not delay release. At the final candidate
`a1ea496`, the merged `#129` minimal MVP fix enables only Binance USD-M in the Liquidations Table
selector, disables Lighter with the deferred first-release reason and rejects non-wired Liquidations
connector selections before the runtime. Lighter CVD/OBI indicator-level selection and Lighter
Liquidations Table multi-connector runtime are deferred post-release under the approved MVP scope
exception.

## License and notices on the published site

MIT-0 [LICENSE](../../LICENSE) and [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) must be preserved
and not replaced or removed by publication; the chart's TradingView attribution and accessible link must
remain present when a chart is displayed. The minimal `vite.config.ts` plugin emits `LICENSE` and
`THIRD_PARTY_NOTICES.md` byte-identically into `dist/`, so the prepared workflow's existing `dist/`
artifact upload publishes both notice files without a workflow change.
[THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) covers all 116 runtime dependency packages
resolved from `package-lock.json` (101 MIT, 11 ISC, 2 Apache-2.0, 1 OFL-1.1, 1 0BSD) with copyright
notices, license texts and links, and preserves the Bklit, D3 and TradingView Lightweight Charts NOTICE
attribution unchanged; see the
[release readiness checklist](release-readiness-checklist.md#license-and-notices). The earlier deployment
readiness guide (`docs/development/deployment/README.md`) still records the pre-fix behavior that notices
are not copied into `dist/`; that stale statement is outside this task's approved file scope and needs a
separate approved documentation update.

## Explicit user approval gates

The following require separate explicit user approval before any corresponding action:

1. **Organization and repository transfer/rename:** creating/changing the `0xViz` organization or
   repository, transferring `0xAnre/0xViz` to `0xViz` and renaming it to `0xviz.github.io`.
2. **Pages settings enablement:** enabling GitHub Pages with Source: GitHub Actions, enabling Enforce
   HTTPS, restricting `github-pages` environment deployment branches and any required reviewers.
3. **First live workflow run and publish:** dispatching the manual workflow on the approved release commit
   after the pre-deploy checklist and `#55` release gate are satisfied, then post-deploy verification.
4. **Later go-live and automatic deployment:** approving each later publication and separately approving
   any change from manual-only dispatch to automatic `push`-to-`main` deployment.
5. **Custom domain/DNS changes** (not assumed for `https://0xviz.github.io`) and **release/tag
   publication**: separate explicit approval.

Pre-deploy and post-deploy verification, rollback options and failure behavior are in the
[deployment readiness guide](../development/deployment/README.md#pre-deploy-verification-checklist). No
agent performs transfer/rename, Pages enablement, workflow dispatch, live publishing, release creation or
merge on the user's behalf.
