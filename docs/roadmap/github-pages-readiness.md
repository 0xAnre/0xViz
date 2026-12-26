# 0xViz GitHub Pages Readiness — `https://0xviz.github.io`

**Snapshot:** `2026-12-26`, candidate `1cd0035031f6c67f529b35ce02d8c056e795be16` with the approved minimum
license/notice fixes applied at the PR #140 head. This document records readiness only. **No repository transfer or
rename, organization change, Pages enablement, workflow dispatch, live deployment, release/tag publication or
credential handling has been performed.** See
[release notes](release-notes.md), [release readiness checklist](release-readiness-checklist.md) and the detailed
[GitHub Pages deployment readiness](../development/deployment/README.md) preparation (`#54` / PR #121).

## Target and exact repository requirement

The hosting target is `https://0xviz.github.io` on the free `0xViz` organization. GitHub Pages serves an
organization site at `https://<organization>.github.io` only from a public organization repository named
`<organization>.github.io`; the target therefore requires **`0xViz/0xviz.github.io`**.

The current repository is **`0xAnre/0xViz`** (verified public at snapshot), not `0xViz/0xviz.github.io`.
Enabling Pages on the current repository would produce a project site at `https://0xanre.github.io/0xViz/` served
from a subpath (and would require a Vite `base` change), not the target root URL. Transfer to the `0xViz`
organization and rename to `0xviz.github.io` require separate explicit user approval and a separately approved task
because they affect remotes, clone URLs, issue/PR links, settings and documentation references.

## Read-only status checks at snapshot

- Current repository `0xAnre/0xViz`: public, default branch `main`.
- GitHub Pages API lookup for `0xAnre/0xViz`: HTTP 404 — Pages is **not enabled**.
- Workflow run list for `.github/workflows/pages.yml`: empty — the workflow has never been dispatched or executed.
- Target repository `0xViz/0xviz.github.io`: not resolvable from this environment — the target repository does not
  exist or is not accessible; the organization/repository prerequisite is not met.
- No transfer, rename, Pages enablement, workflow run, publish, tag or release was performed.

## Build artifact and static hosting behavior

- Build command: `npm ci` then `npm run build` (`tsc --noEmit && vite build`), writing static HTML, JS, CSS and font
  assets to `dist/` (1.8 MB at the PR #140 license/notice-fix head; same 1.8 MB at `1cd0035`). The build needs no
  backend, server runtime, environment variable, secret or extra dependency. `dist/` is Git-ignored and not
  committed; the workflow uploads `dist/` as the Pages artifact.
- Emitted notice files: the minimal `vite.config.ts` plugin `emit-license-notices` emits `LICENSE` and
  `THIRD_PARTY_NOTICES.md` into `dist/` as static assets (0.90 kB and 36.45 kB). `cmp LICENSE dist/LICENSE` and
  `cmp THIRD_PARTY_NOTICES.md dist/THIRD_PARTY_NOTICES.md` both exit 0, so the Pages artifact now carries the
  MIT-0 license and the complete third-party notices without any workflow change.
- Base path: `vite.config.ts` sets no `base`, so Vite uses root `/`, matching the organization Pages site at
  `https://0xviz.github.io`. No Vite change is needed for this target.
- HTTPS/no custom DNS: `https://0xviz.github.io` is the GitHub Pages `github.io` host. No custom domain, `CNAME`
  or DNS change is assumed; GitHub provisions HTTPS for the site and **Enforce HTTPS** must be kept enabled when
  Pages is enabled. Any custom domain/DNS/certificate change requires separate explicit approval.
- SPA/404 assessment: the app has one HTML entry (`index.html`) and no client-side URL routes; layouts and settings
  live in browser `localStorage`. Reloading `/` works, generated assets resolve under root `/`, and an unknown deep
  path returns GitHub Pages' 404. No SPA rewrite or `404.html` fallback is required for the current app; revisit only
  if client-side routing is introduced later.

## Prepared manual-only workflow

[`.github/workflows/pages.yml`](../../.github/workflows/pages.yml) is merged but **unexecuted** and publishes nothing
by itself.

- Trigger: `workflow_dispatch` only (manual); no `push`, branch, tag, schedule, release or pull request trigger, so
  merging cannot deploy. Each live run requires separate user approval; after explicit approval, adding a
  `push`-to-`main` trigger requires its own approved workflow change.
- Minimal permissions: `contents: read`, `pages: write`, `id-token: write` only; job environment `github-pages` with
  deployment URL from the `actions/deploy-pages` output.
- Concurrency: group `pages`, `cancel-in-progress: false`; Node.js `22` with npm cache keyed by the lockfile and
  `npm ci`.
- Pinned actions: `actions/checkout@v7` (`persist-credentials: false`), `actions/setup-node@v7`,
  `actions/configure-pages@v6` (default `enablement: false`, so the workflow does not enable Pages),
  `actions/upload-pages-artifact@v5` (`path: dist`), `actions/deploy-pages@v5`.
- No repository/organization/environment secrets, third-party actions, untrusted inputs in `run` blocks or
  `pull_request_target` trigger.

## Optional MDV service and live-network limitations

MDV (Market Data Vault) is an **optional personal/independent service**, not hosted or bundled by GitHub Pages. Its
connector for archived BTCUSDT order-book snapshots defaults to `http://127.0.0.1:8000`, is read-only and keyless,
and would require an HTTPS endpoint with CORS allowed for `https://0xviz.github.io` (plus runtime origin
configuration) because browsers block insecure `http://` requests from an HTTPS page as mixed content. Connector
runtime selection is pending `#129`; at this candidate MDV is disabled in the KPI Card connector menu and is not
live-verified. Other connectors fetch public exchange/provider APIs directly from the browser, subject to provider
availability, rate limits, CORS and geographic restrictions.

## License and notices on the published site

MIT-0 [LICENSE](../../LICENSE) and [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) must be preserved and not
replaced or removed by publication; the chart's TradingView attribution and accessible link must remain present
when a chart is displayed. The minimal `vite.config.ts` plugin now emits `LICENSE` and `THIRD_PARTY_NOTICES.md`
byte-identically into `dist/`, so the prepared workflow's existing `dist/` artifact upload publishes both notice
files without a workflow change. [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) covers all 116 runtime
dependency packages resolved from `package-lock.json` (101 MIT, 11 ISC, 2 Apache-2.0, 1 OFL-1.1, 1 0BSD) with
copyright notices, license texts and links, and preserves the Bklit, D3 and TradingView Lightweight Charts
NOTICE attribution unchanged; see the
[release readiness checklist](release-readiness-checklist.md#license-and-notices). The earlier deployment readiness
guide (`docs/development/deployment/README.md`) still records the pre-fix behavior that notices are not copied
into `dist/`; that stale statement is outside this task's approved file scope and needs a separate approved
documentation update.

## Explicit user approval gates

The following require separate explicit user approval before any corresponding action:

1. **Organization and repository transfer/rename:** creating/changing the `0xViz` organization or repository,
   transferring `0xAnre/0xViz` to `0xViz` and renaming it to `0xviz.github.io`.
2. **Pages settings enablement:** enabling GitHub Pages with Source: GitHub Actions, enabling Enforce HTTPS,
   restricting `github-pages` environment deployment branches and any required reviewers.
3. **First live workflow run and publish:** dispatching the manual workflow on the approved release commit after
   the pre-deploy checklist and `#55` release gate are satisfied, then post-deploy verification.
4. **Later go-live and automatic deployment:** approving each later publication and separately approving any
   change from manual-only dispatch to automatic `push`-to-`main` deployment.
5. **Custom domain/DNS changes** (not assumed for `https://0xviz.github.io`) and **release/tag publication**:
   separate explicit approval.

Pre-deploy and post-deploy verification, rollback options and failure behavior are in the
[deployment readiness guide](../development/deployment/README.md#pre-deploy-verification-checklist). No agent
performs transfer/rename, Pages enablement, workflow dispatch, live publishing, release creation or merge on the
user's behalf.
