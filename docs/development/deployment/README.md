# GitHub Pages Deployment Readiness

This document records the hosting decision and deployment preparation for the Official Web App
distribution path. It covers readiness only: no repository transfer or rename, organization change,
GitHub Pages setting, DNS change, workflow execution, live deployment, tag or release has been
performed by this preparation.

## Hosting decision and target

The user hosting decision records GitHub Pages through the free `0xViz` organization, with the
official site target at `https://0xviz.github.io`.

### Exact repository requirement for the target URL

GitHub Pages serves an organization site at `https://<organization>.github.io` only from an
organization repository named `<organization>.github.io`. For the organization `0xViz`, the target
`https://0xviz.github.io` therefore requires an organization Pages site repository named
`0xviz.github.io` under the `0xViz` organization: `0xViz/0xviz.github.io`.

The current repository is `0xAnre/0xViz`, not `0xViz/0xviz.github.io`. Enabling Pages on the current
repository would produce a project site at `https://0xanre.github.io/0xViz/` (served from a subpath,
which would also need a Vite `base` change), not the target root URL. Transferring the repository to
the `0xViz` organization and renaming it to `0xviz.github.io` requires separate explicit user
approval and is not performed here. The transfer and rename also affect remotes, clone URLs, issue
and pull request links, repository settings and documentation references, so they need their own
approved task.

The free `0xViz` organization and the `0xviz.github.io` repository must exist, be owned by `0xViz`
and be public before the exact target can be published. Creating or changing the organization or
repository requires separate explicit user approval.

### Free-plan and public-repository constraints

GitHub Pages on the GitHub Free plan is available for public repositories, and a Free-plan Pages
site is public. The current repository is public and must remain public for this Free-plan path. If
the repository becomes private, Pages on the Free plan is not available; making it private, or
choosing a paid plan, needs a separate user decision before any live deployment. A Pages site on
the Free plan is publicly readable by anyone with the URL; no access restriction or private preview
is provided by this workflow.

## Build and artifact

The existing static build is unchanged and already matches the target:

1. `npm ci` installs the exact dependencies from `package-lock.json`.
2. `npm run build` runs `tsc --noEmit` and `vite build`, writing the static site to `dist/`.

`dist/` contains plain HTML, JavaScript, CSS and font assets, is ignored by Git and is not committed.
No application server, backend, environment variables, credentials or additional package
dependency is needed. The install and build commands are documented in the
[development guide](../README.md#package-scripts) and [CONTRIBUTING.md](../../../CONTRIBUTING.md).

### Base path, HTTPS and custom domain

[vite.config.ts](../../../vite.config.ts) does not set `base`, so Vite uses the default base path
`/`. That matches the organization Pages site served at the domain root `https://0xviz.github.io`.
No Vite or application change is needed for this target. A project site at a subpath would need a
different base path, which is outside this target.

The target is the GitHub Pages `github.io` host. No custom domain is assumed, no `CNAME` file is
added and no DNS change is needed. GitHub provisions HTTPS for the `github.io` site; keep
**Enforce HTTPS** enabled in repository Pages settings when Pages is enabled with separate
approval. The target URL is `https://0xviz.github.io`.

### SPA fallback and 404 considerations

The current application has a single HTML entry (`index.html`) and no client-side URL routes; state
and saved layouts live in browser storage, as described in
[Static hosting](../../user-guide/hosting.md#static-hosting). GitHub Pages serves `index.html` at
`/`, and the generated assets use root-relative paths that resolve under the root base path. Reloading
the site at `/` works, and no SPA rewrite or fallback file is required.

A request to an unknown deep path returns GitHub Pages' 404 response. No `404.html` copy or other
runtime file is added because there are no client routes to preserve. If client-side routing is
introduced later, revisit a 404 fallback or a dedicated Pages configuration in its own approved
task.

## Prepared workflow

The workflow is in [`.github/workflows/pages.yml`](../../../.github/workflows/pages.yml). It is
prepared but not executed and does not publish anything by itself.

### Trigger policy

The workflow is triggered only by `workflow_dispatch` (manual). It has no `push`, branch, tag,
schedule or pull request trigger, so merging the workflow cannot deploy a site. A manual run also
requires explicit user approval for the first live deployment and any later go-live.

After the user explicitly approves live publishing, the approved change is to add a `push` trigger
limited to the `main` branch (keeping `workflow_dispatch` as an override) and to approve live
deployments through the `github-pages` environment gate. That workflow change, Pages enablement,
environment protection and each go-live decision must be approved separately; no automatic
deployment trigger is added in this task.

### Permissions and environment

Top-level permissions are minimal:

| Permission | Purpose |
| --- | --- |
| `contents: read` | Check out the triggering commit. |
| `pages: write` | Publish the Pages deployment. |
| `id-token: write` | Obtain the short-lived OpenID Connect token used by Pages. |

The job targets the `github-pages` environment and exposes the deployment URL from the
`actions/deploy-pages` step output as the environment URL. Before a live deployment, the user
should restrict the `github-pages` environment deployment branches to `main` and optionally configure
required reviewers as an approval gate. The workflow uses only the standard `GITHUB_TOKEN` and the
Pages OpenID Connect token; it references no repository, organization or environment secrets and no
untrusted input in `run` blocks. The checkout step sets `persist-credentials: false` because no later
step needs stored Git credentials.

### Action versions and deployment steps

Actions are pinned to stable major tags:

| Step | Action |
| --- | --- |
| Checkout | `actions/checkout@v7` |
| Node.js setup | `actions/setup-node@v7` |
| Pages metadata | `actions/configure-pages@v6` |
| Artifact upload | `actions/upload-pages-artifact@v5` |
| Pages deployment | `actions/deploy-pages@v5` |

The workflow sets up Node.js `22` (satisfying the repository's Node.js 22.18 or newer requirement
at the current 22.x release line), installs with `npm ci`, builds with `npm run build`, configures
Pages metadata, uploads `dist/` as the Pages artifact and deploys it with `actions/deploy-pages`.
`actions/configure-pages` keeps its default `enablement: false`, so the workflow does not enable
Pages settings; the user enables Pages separately before the first approved live run. The workflow
does not use a `pull_request_target` trigger, third-party actions, custom shell scripts or secrets.

Concurrency uses the `pages` group with `cancel-in-progress: false`, which prevents simultaneous
Pages deployments while allowing an in-progress deployment to finish. Manual-only triggering makes
overlapping runs unlikely; this setting avoids cancelling a deployment mid-publish.

### Cache and reproducibility

`actions/setup-node` caches the npm download cache keyed by the lockfile, and every run still
installs from `package-lock.json` with `npm ci`. The cache only speeds installation; it does not
change build inputs or allow an unlocked dependency set. No `package.json` or `package-lock.json`
change is needed for deployment. Builds are standard Vite static artifacts produced from the
locked dependency tree at the triggered commit.

### Private-versus-public caveat and failure behaviour

The deployment assumes the Pages site is enabled with **Source: GitHub Actions** and, on the Free
plan, a public repository. Making the repository private changes the availability constraint and
is a separate decision. If the repository is not transferred or renamed as required, the
deployed site is not the requested `https://0xviz.github.io` target. A failed or cancelled run does
not replace the current live deployment; a Pages deployment is only updated when the artifact and
deployment steps succeed. Deployment failures should be investigated and rerun only after the
correct settings and approval are in place.

## Pre-deploy verification checklist

Before the first live deployment, and again before any later go-live, the user or approved release
operator confirms:

- The `0xViz/0xviz.github.io` repository requirement is met by a separately approved transfer and
  rename, and the repository is public.
- Release gate #55 (release verification, license notices, release notes and readiness checklist)
  is complete for the chosen release candidate, with the exact commit SHA selected and approved for
  publication.
- The chosen commit passes `npm ci`, `npm run typecheck` and `npm run build` locally or in CI, and
  the relevant test scripts and documentation checks pass at that commit.
- `LICENSE`, `THIRD_PARTY_NOTICES.md` and the chart attribution are unchanged and reviewed; no
  secrets, credentials or machine-specific paths are present in the repository or build inputs.
- GitHub Pages is enabled for the repository with **Source: GitHub Actions** and **Enforce HTTPS**
  enabled, and the `github-pages` environment restricts deployment branches as intended.
- The workflow file on the deployed branch still has manual-only triggering (unless automatic
  deployment was separately approved), minimal permissions and no unexpected secret references.
- A local `npm run preview` smoke check of the production build passes, and the expected deployment
  commit SHA is recorded before dispatching the workflow.

## Post-deploy verification and rollback

After an approved deployment, verify the live site:

- `https://0xviz.github.io/` responds over HTTPS and serves the expected `index.html`.
- The page loads its generated JavaScript, CSS and font assets from the same origin under the root
  path with no 404 or console errors, and the application shell renders.
- Reloading `/` keeps the application working; a deliberately unknown deep path returns the
  expected Pages 404 because there are no client routes.
- The Pages deployment/actions run references the intended commit SHA, and the third-party chart
  attribution and TradingView link remain present when a chart is displayed.

Rollback is manual and requires user approval. The operator can re-run a prior successful workflow
run from the Actions history (which rebuilds and deploys that earlier commit), dispatch the workflow
for an earlier approved commit, revert the bad commit on `main` and dispatch again after review, or
disable GitHub Pages in repository settings to unpublish the site immediately. Uploaded workflow
artifacts are retained only for a short default period, so rollback should not rely on an expired
stored artifact; re-running the workflow rebuilds from the selected commit.

## Release gate, license and approvals

Release gate #55 covers release verification, license notices, release notes and the readiness
checklist. No release or tag is created by this task, and live publishing waits for gate #55 and
separate user approval. 0xViz remains under the MIT No Attribution license in
[LICENSE](../../../LICENSE), with third-party notices preserved in
[THIRD_PARTY_NOTICES.md](../../../THIRD_PARTY_NOTICES.md) and the chart attribution described in
[TradingView Lightweight Charts](../../../THIRD_PARTY_NOTICES.md#tradingview-lightweight-charts).
The current build does not copy `LICENSE` or `THIRD_PARTY_NOTICES.md` into `dist/`; if the hosted
site must serve those notice files directly, adding them is a separate approved change and is not
done here. The deployment must not replace or remove the repository license and notice files.

The following user approvals are required before any corresponding action:

1. **Organization and repository transfer/rename:** creating or changing the `0xViz` organization or
   repository, transferring `0xAnre/0xViz` to `0xViz`, and renaming it to `0xviz.github.io`.
2. **Pages settings enablement:** enabling GitHub Pages with **Source: GitHub Actions**, enabling
   **Enforce HTTPS**, restricting `github-pages` environment deployment branches and any optional
   required reviewers.
3. **First live deployment:** dispatching the manual workflow on the approved commit after the
   pre-deploy checklist and release gate #55 are satisfied, followed by post-deploy verification.
4. **Later go-live and automatic deployment:** approving each later publication, and separately
   approving any change from manual-only dispatch to an automatic `push`-to-`main` trigger.
5. **Custom domain or DNS changes:** not assumed for `https://0xviz.github.io`; any custom domain,
   DNS or certificate change needs separate explicit approval.

No agent performs repository transfer or rename, organization changes, Pages enablement, workflow
dispatch, live publishing, release creation or merge on the user's behalf.

## Related documentation and current status

- [README](../../../README.md#supported-distribution-paths) — distribution paths overview.
- [User guide: hosting and self-hosting](../../user-guide/hosting.md#static-hosting) — production
  build, static hosting and no client-side routes.
- [Local installation](../../user-guide/installation.md#requirements) — Node.js and local build
  requirements.
- [Development guide](../README.md#checks-before-a-pull-request) — scripts and required checks.
- [Contributing](../../../CONTRIBUTING.md) — conventions, license and secrets policy.
- [Third-party notices](../../../THIRD_PARTY_NOTICES.md#tradingview-lightweight-charts) and
  [LICENSE](../../../LICENSE) — MIT-0 and third-party attribution.

The user-facing distribution documentation in
[docs/user-guide/README.md](../../user-guide/README.md#official-web-app) and
[docs/user-guide/hosting.md](../../user-guide/hosting.md) is not edited by this preparation task and
continues to state that no official hosting target is selected or published; updating those pages
belongs to a separately approved documentation change once the hosting decision is published.
