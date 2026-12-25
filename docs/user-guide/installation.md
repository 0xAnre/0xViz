# Local Installation

A local installation runs 0xViz in your browser from a checkout on your machine. There is no
mandatory 0xViz account or application server, exchange access is read-only, and no credentials or
environment variables are required.

## Requirements

- Node.js 22.18 or newer with npm (recommended, and needed for the documented test scripts, which
  run `.ts` files directly using Node's built-in TypeScript type stripping). Vite 8 itself requires
  Node.js 20.19+ or 22.12+ for the dev server and production build.
- A modern browser with WebSocket support.
- Git, if you clone the repository.

## Install from a clean checkout

1. Obtain the project from GitHub, for example:

   ```sh
   git clone https://github.com/0xAnre/0xViz.git
   cd 0xViz
   ```

2. Install the exact dependencies recorded in `package-lock.json`:

   ```sh
   npm ci
   ```

3. Start the development server:

   ```sh
   npm run dev
   ```

   Open the URL printed by Vite in your browser. Vite's default is `http://localhost:5173/`. Stop
   the server with `Ctrl+C`.

To run a production build locally instead:

```sh
npm run build
npm run preview
```

`npm run build` type-checks the code and writes static files to `dist/`. `npm run preview` serves
that build locally; Vite's default URL is `http://localhost:4173/`.

## Updating a local installation

1. Update your checkout from GitHub: switch to `main` and fast-forward pull
   (`git switch main`, then `git pull --ff-only`), or pull the branch you track.
2. Reinstall dependencies with `npm ci` so `node_modules` matches the current `package-lock.json`.
3. Run `npm run dev` again, or rebuild with `npm run build` and restart `npm run preview`.

Saved layouts live in your browser's `localStorage` for the origin you use, so updating the code
keeps the same browser layout as long as the scheme, host and port stay the same. Review merged
changes on GitHub for behavior changes. `npm run dev` and `npm run preview` are local tools; see
[Hosting and self-hosting](hosting.md) for serving a built copy to others.
