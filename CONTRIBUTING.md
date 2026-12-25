# Contributing to 0xViz

Thanks for helping improve 0xViz. The project is open source under the MIT No Attribution license;
contributions are made through GitHub Issues and pull requests against `main`.

## Before you start

Read the [README](README.md), the [architecture boundaries](docs/architecture/README.md), the
[Extension SDK](docs/extensions/README.md) and the [development guide](docs/development/README.md).
Keep 0xViz browser-first: no mandatory 0xViz account or application server, and exchange access
stays read-only.

## Development workflow

1. Use an existing GitHub Issue or open one describing the change, so scope and decisions are
   recorded before implementation. One Issue, one branch, one pull request targeting `main`.
2. Start your task branch from current `origin/main`.
3. Install dependencies from the lockfile with `npm ci`, then run `npm run dev` while developing.
4. Run the relevant checks listed in the [development guide](docs/development/README.md):
   `npm run typecheck`, `npm run build`, and the affected test scripts (`npm run test:connector`,
   `npm run test:visualizations`, `npm run typecheck:connector`).
5. Open a pull request against `main` with a clear description of what changed and the exact
   commands and results you ran. A maintainer reviews each pull request before merging.

## Code and documentation conventions

- Keep changes focused and minimal; match existing patterns and avoid unrelated refactors.
- Put imports at the top of the file. Do not hand-edit generated output such as `dist/`; change the
  source and rebuild.
- New dependencies need a recorded decision on the Issue and a licence check; prefer what the
  project already uses, and update [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) when required.
- Use English for project files. Keep machine-specific paths, usernames and temporary paths out of
  committed files, documentation and pull request text.
- Never commit secrets, tokens, API keys or credentials. Keep them out of metadata, presets,
  exported layouts and examples.
- Preserve the read-only exchange posture: connectors read public market data and never place
  orders or request write access.

## Adding a module or preset

Follow the [Extension SDK](docs/extensions/README.md): implement the existing contract in the
module's own directory, register plain metadata in `app/modules.ts`, and pass the existing
compatibility checks. Presets, templates and examples are configuration only; never install or
execute code from them, and never add source-specific branches to the engine, Canvas or unrelated
Tools. AI integration boundaries stay as described in the
[AI integration boundary](docs/extensions/ai-boundary.md) until a separate task defines more.

## Documentation changes

User-facing and contributor documentation lives in the [user guide](docs/user-guide/README.md) and
the [development guide](docs/development/README.md). Keep documented commands aligned with the
actual scripts in `package.json` and update the docs when behavior or scripts change. For
documentation-only changes, run `git diff --check` and verify that relative links and anchors
resolve.

## License

By contributing, you agree that your contributions are licensed under the MIT No Attribution license
in [LICENSE](LICENSE).
