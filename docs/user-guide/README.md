# 0xViz User Guide

0xViz is a browser-first workspace for crypto market data. Everything runs in the browser: the
browser connects directly to exchanges and independent data sources, exchange access is read-only,
and no mandatory 0xViz account or application server is involved.

## Supported distribution paths

| Path | Status | How it runs and updates |
| --- | --- | --- |
| [Official Web App](#official-web-app) | Planned; target not selected | Open the site in a browser without installation. |
| [Local Installation](installation.md) | Available now | Run from a local checkout; the owner manages updates. |
| [Self-Hosted](hosting.md#self-hosting) | Available now | Serve the production build from the owner's server and address. |

All three paths run in the browser without a mandatory 0xViz account or application server.
Hosting and deployment target decisions are kept open: this repository does not select an official
hosting target, ship target-specific configuration, or perform deployment.

### Official Web App

The official web app is a planned distribution path: open a site in a browser without installing
anything, with updates applied when changes are deployed. Its hosting target and deployment
implementation are not decided yet, and no official site is published from this repository.

## Installation and updates

- [Local installation](installation.md) covers requirements, installing from a clean checkout,
  running the app and updating a local copy.
- [Hosting and self-hosting](hosting.md) covers the production build, static hosting, self-hosting
  and updating a hosted copy.

## Using the app

The current build provides:

- a Canvas where Containers can be placed and resized, with the layout saved in the browser;
- a top toolbar with the 0xViz brand;
- a Capabilities panel listing registered modules from static metadata (for example the KPI Card
  Tool and the Binance USD-M Connector).

Settings are stored only in the browser's `localStorage` under the `0xviz-layout` key. There is no
account, server-side storage or device sync: clearing site data resets the saved layout, and a
different origin (scheme, host or port) starts with its own empty state.

Connectors are designed to fetch public market data directly from the browser; the current codebase
includes the Binance USD-M connector module. Exchange access is read-only and requires no API keys.
AI is an optional planned boundary, documented in the
[AI integration boundary](../extensions/ai-boundary.md); no AI chatbox, provider integration or
key flow exists in the current build.

## Related documentation

- [Development guide](../development/README.md)
- [Architecture](../architecture/README.md)
- [Extension SDK](../extensions/README.md)
- [Contributing](../../CONTRIBUTING.md)
