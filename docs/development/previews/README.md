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

Docs-only or non-browser changes may record `Preview: N/A` with a concrete reason. The build
workflow ignores documentation-, Markdown- and `.github`-only changes by path, so visual/source PRs
receive previews automatically without a manual classification step.

## Mechanics

The tracked workflows are
[`.github/workflows/pr-preview.yml`](../../../.github/workflows/pr-preview.yml) (unprivileged build)
and
[`.github/workflows/pr-preview-publish.yml`](../../../.github/workflows/pr-preview-publish.yml)
(privileged publication and cleanup).

- On `opened`, `synchronize` or `reopened`, the unprivileged `pull_request` build workflow runs a
  fresh runner with read-only repository permissions, no repository secrets and no npm cache. It
  checks out the PR's exact head SHA, runs `npm ci`, builds `dist/` with Vite base
  `/0xviz-previews/pr-<number>/<head-sha>/`, validates the static files, and uploads only `dist/` as
  a short-lived artifact. Documentation-only and workflow-only changes are ignored by path, and
  fork PRs run through this same unprivileged build path.
- The privileged publish workflow is defined on the default branch and runs from `workflow_run`
  completion, `pull_request_target` close events or manual dispatch; PR-controlled code never runs
  in it. Its publish job runs on a fresh runner, downloads only the artifact from the recorded build
  run, verifies artifact provenance and the expected artifact name, validates the static files, and
  revalidates the live PR state and head SHA immediately before every push attempt. It writes only
  `pr-<number>/<head-sha>/` plus the `pr-<number>/index.html` redirect and `preview-meta.json` in
  the preview repository.
- Every push replaces the whole `pr-<number>/` directory, so the stable PR URL resolves to the
  current head and superseded-head artifacts are not left behind.
- The publish workflow updates the PR description with a current `Preview:` line and maintains one
  workflow-owned marker comment containing the preview URL, deployed head SHA, artifact path,
  workflow run link and retention/cleanup owner; duplicate bot marker comments are removed. Tester
  and Reviewer evidence can point at the same head.
- On `closed` with `merged == true`, the cleanup job revalidates that the PR is merged before every
  push attempt and removes only `pr-<number>/` in the preview repository; the serialized record job
  then writes the retired status to the PR description and workflow-owned marker comment. A PR
  closed without merging keeps its preview until the user explicitly requests cleanup.
- Manual `workflow_dispatch` on the publish workflow takes a merged `pr_number` and retires its
  preview for rollout recovery. The build workflow intentionally has no manual dispatch of
  untrusted PR heads; it runs only from `pull_request` events with paths that can affect the app.
- Publication and cleanup do not use cancelling concurrency; they serialize validated mutations at
  the preview repository via git push compare-and-swap retries, revalidating live PR state before
  each push. A rejected push is retried from the latest `origin/main` with the mutation reapplied,
  and a publication is reconciled if the PR merged or moved during the push (closed-unmerged
  previews are retained). Status writes run in a separate per-PR serialized record job (with a
  `queue: max` pending queue) that revalidates live PR state/head before reconciling the PR
  description and owned marker comments; only the cleanup path writes retired status, and duplicate
  bot marker comments are removed. The workflows do not run on a schedule, timer or external
  webhook.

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
