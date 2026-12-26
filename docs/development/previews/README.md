# Pull Request Previews

0xViz uses a separate public GitHub Pages repository for isolated pull request previews:

- Preview repository: [`0xAnre/0xviz-previews`](https://github.com/0xAnre/0xviz-previews)
- Preview site root: <https://0xanre.github.io/0xviz-previews/>
- Stable preview URL: `https://0xanre.github.io/0xviz-previews/pr-<number>/`
- Exact-head artifact: `https://0xanre.github.io/0xviz-previews/pr-<number>/<head-sha>/`

The preview host is a different origin from the production site at <https://0xviz.github.io> and
has its own Pages deployment. Preview publication and cleanup never modify the production workflow,
production Pages settings, or production output.

## Policy

Hosted previews are required for browser-visible pull requests. A local run cannot replace the
preview link when a hosted preview is required. Preview evidence is tied to the current PR head SHA;
older-head preview evidence is stale.

Preview URLs are public, matching the public open-source project. Do not put credentials, private
data or secrets in preview builds, URLs, comments or workflow logs. The preview deployment token is
stored only as the `PREVIEW_REPO_TOKEN` Actions secret in
[`0xViz/0xviz.github.io`](https://github.com/0xViz/0xviz.github.io).

Docs-only or non-browser changes may record `Preview: N/A` with a concrete reason; the preview
workflow still publishes a preview for every PR so visual PRs do not depend on a manual
classification step.

## Mechanics

The tracked workflow is [`.github/workflows/pr-preview.yml`](../../../.github/workflows/pr-preview.yml).

- On `opened`, `synchronize` or `reopened`, the protected base-branch workflow runs an
  unprivileged build job on a fresh runner without repository secrets. It checks out the PR's exact
  head SHA, runs `npm ci`, builds `dist/` with Vite base
  `/0xviz-previews/pr-<number>/<head-sha>/`, validates the static files, and uploads only `dist/` as
  a short-lived artifact.
- A separate privileged publish job on a fresh runner downloads and validates that artifact,
  revalidates the live PR state and head SHA immediately before publication, and writes only
  `pr-<number>/<head-sha>/` plus the `pr-<number>/index.html` redirect and `preview-meta.json` in the
  preview repository. PR code never runs in the privileged job.
- Every push replaces the whole `pr-<number>/` directory, so the stable PR URL resolves to the
  current head and superseded-head artifacts are not left behind.
- The workflow updates the PR description with a current `Preview:` line and maintains one marker
  comment containing the preview URL, deployed head SHA, artifact path, workflow run link and
  retention/cleanup owner. Tester and Reviewer evidence can point at the same head.
- On `closed` with `merged == true`, the cleanup job revalidates that the PR is merged and removes
  only `pr-<number>/` in the preview repository, then records the cleanup in the PR description and
  marker comment. A PR closed without merging keeps its preview until the user explicitly requests
  cleanup.
- `workflow_dispatch` takes `pr_number` and `operation`: `publish` builds and publishes the current
  head of an open PR; `cleanup` retires the preview path of an already merged PR for rollout
  recovery. Both use the same scoped preview-repository mechanism.
- Runs are serialized per PR with a per-PR concurrency group shared by publish and cleanup; stale
  publication or cleanup skips after live revalidation. Cross-PR preview repository writes retry
  with a rebase. The workflow does not run on a schedule, timer or external webhook. Fork PRs use
  the unprivileged build job without secrets and the same validated artifact publication path.

## Verification evidence

For a browser-visible PR:

1. Open the PR's `Preview:` link and confirm it resolves to the reviewed head SHA path.
2. Confirm the loaded JS/CSS is served from the same preview origin and `pr-<number>/<head-sha>/`
   path, not from production or root-relative `/assets/`.
3. Record the checks actually performed and their results, the verification time or workflow run
   reference, and any limitations. Deployment success alone is not preview verification.

Previews must not fall through to the production application. The preview repository keeps its own
root page and preview directories; it has no production application to fall through to.

## Setup and operations

The preview repository and GitHub Pages (`main` branch, root path) are provisioned separately from
production. One repository secret is required before automated preview publication can run:

1. Create a fine-grained personal access token scoped only to `0xAnre/0xviz-previews` with
   **Contents: Read and write** (metadata read is automatic).
2. Add it as the Actions secret `PREVIEW_REPO_TOKEN` in `0xViz/0xviz.github.io`:

   ```sh
   gh secret set PREVIEW_REPO_TOKEN --repo 0xViz/0xviz.github.io
   ```

If the secret is missing, the workflow stops with an explicit error, keeps existing previews in
place, and no production deployment is attempted. If preview publication fails, the preview link is
unavailable or stale and the PR is not merge-ready until the workflow succeeds at the current head.
Cleanup failures before removal keep the preview in place and must be reported as blockers rather
than bypassed by deleting unrelated paths. If removal succeeds but recording the retirement on the
PR fails, the preview is already removed and the failed run must be reported so the PR record can be
repaired.
