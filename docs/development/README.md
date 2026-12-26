# Development Guide

0xViz is a browser-first application built with React, TypeScript, Vite, Tailwind CSS, shadcn/ui and
React Grid Layout. It has no mandatory application backend: market data comes from connectors in
the browser and exchange access stays read-only.

## Setup

Requirements: Node.js 22.18 or newer with npm (tests run `.ts` files directly with Node's built-in
TypeScript type stripping; Vite 8 requires at least Node.js 20.19+ or 22.12+ for dev and build),
Git, and a modern browser. No environment variables, accounts or credentials are needed.

```sh
npm ci
npm run dev
```

`npm run dev` starts the Vite dev server (default `http://localhost:5173/`). Stop it with `Ctrl+C`.
Use `npm ci` so installed dependencies match `package.json` and `package-lock.json`.

## Package scripts

Commands match the scripts in [package.json](../../package.json):

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server with hot module replacement. |
| `npm run build` | Run `tsc --noEmit` then `vite build`; write production assets to `dist/`. |
| `npm run typecheck` | Run `tsc --noEmit` over the app sources. |
| `npm run preview` | Serve the built `dist/` locally with `vite preview` (default `http://localhost:4173/`). |
| `npm run test:connector` | Run deterministic connector checks with a mocked CCXT client; no network access. |
| `npm run test:visualizations` | Run deterministic visualization checks: geometry, SSR markup, theme tokens and dependency policy. |
| `npm run typecheck:connector` | Run the standalone strict `tsc` check for the connector and its test (flags in `package.json`). |

The package defines no aggregate `test` or `lint` script; run the relevant scripts above. The
production build and serving paths are described in
[Hosting and self-hosting](../user-guide/hosting.md).

## Project layout

| Directory | Responsibility |
| --- | --- |
| `app/` | Application startup, static module metadata and registry. |
| `canvas/` | Container placement, grid layout and layout persistence wiring. |
| `container/` | Shared Container frame and controls. |
| `connectors/` | Source-specific transport, reconnects and normalization. |
| `contracts/` | Module, Tool, Connector, Data, Candle, CandleSeries and Trade contracts. |
| `engine/` | Subscriptions, shared calculations and delivery of results. |
| `ui/` | Shared interface components, capabilities catalog and visualizations. |
| `workspace/` | Saved layouts, settings and compatibility validation. |
| `docs/` | User guide, development guide, architecture and extension docs. |

The target boundaries and dependency rules are in [Architecture](../architecture/README.md). Module
contracts and how to add a module are in the [Extension SDK](../extensions/README.md).

## Checks before a pull request

Run the checks relevant to your change: `npm run typecheck`, `npm run build`, and the test scripts
for affected areas (`npm run test:connector`, `npm run test:visualizations`,
`npm run typecheck:connector`). For documentation-only changes, run `git diff --check` and verify
that links and anchors resolve. Report exact commands and results rather than claiming unrun checks.

Browser-visible pull requests use the isolated hosted preview published by the preview workflows
[`pr-preview.yml`](../../.github/workflows/pr-preview.yml) (unprivileged build) and
[`pr-preview-publish.yml`](../../.github/workflows/pr-preview-publish.yml) (privileged publish and
cleanup). See [Pull request previews](previews/README.md) for the preview URL, evidence, retention
and cleanup policy.

Contribution rules, including read-only exchange access, dependency decisions and keeping secrets
and machine-specific paths out of the repository, are in [CONTRIBUTING.md](../../CONTRIBUTING.md).
