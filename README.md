# 0xViz

0xViz is an open-source, browser-first workspace for crypto market data. It processes data and
renders widgets in the browser; the browser connects directly to exchanges and independent data
sources. Exchange access stays read-only, and using 0xViz requires no mandatory 0xViz account or
application server.

The project is under active development and features arrive slice by slice. The current build
provides the application shell, a Canvas with Container placement and saved workspace layouts, and
a capabilities catalog over registered module metadata. See the
[user guide](docs/user-guide/README.md) for what the current build includes.

## Supported distribution paths

0xViz supports three distribution paths. All three run in the browser without a mandatory 0xViz
account or application server.

| Path | Status | Access and updates |
| --- | --- | --- |
| Official Web App | Planned; hosting target and deployment not yet decided | Open the official site in a browser without installation; updates arrive when changes are deployed. No official site or deployment exists in this repository yet. |
| Local Installation | Available from source | Obtain the project from GitHub and run it locally; the owner manages updates. See [Local installation](docs/user-guide/installation.md). |
| Self-Hosted | Available from source | Serve the production build from a server and address of the owner's choice; the owner manages updates. See [Hosting and self-hosting](docs/user-guide/hosting.md). |

Hosting and deployment target decisions remain open: this repository selects no official hosting
target, applies no target-specific configuration, and performs no deployment or release publication.

## Quick start

Requirements: Node.js 22.18 or newer with npm (the documented test scripts run `.ts` files directly
with Node's built-in TypeScript type stripping, default from Node.js 22.18 and 23.6). Vite 8 itself
supports Node.js 20.19+ or 22.12+ for the dev server and production build.

```sh
npm ci
npm run dev
```

Open the dev server URL printed by Vite (default `http://localhost:5173/`). For a production build:

```sh
npm run build
npm run preview
```

`npm run build` type-checks the sources and writes static assets to `dist/`; `npm run preview`
serves that build locally (default `http://localhost:4173/`). No application server, account or
credentials are needed.

## Documentation

| Topic | Document |
| --- | --- |
| User guide: installation, usage, updates, hosting | [docs/user-guide/README.md](docs/user-guide/README.md) |
| Development setup, scripts and checks | [docs/development/README.md](docs/development/README.md) |
| Contributing | [CONTRIBUTING.md](CONTRIBUTING.md) |
| Architecture and module boundaries | [docs/architecture/README.md](docs/architecture/README.md) |
| Extension contracts and module metadata | [docs/extensions/README.md](docs/extensions/README.md) |

Third-party notices are recorded in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Keep
credentials and secrets out of metadata, presets, exported layouts and committed files.

## License

0xViz is released under the MIT No Attribution license; see [LICENSE](LICENSE).
