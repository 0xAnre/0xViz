# Hosting and Self-Hosting

This page covers building 0xViz for production, serving the build from static hosting or your own
server, and updating a hosted copy. All paths run in the browser without a mandatory 0xViz account or
application server. No hosting target is selected by this project, no deployment is performed here,
and no credentials are needed.

## Production build

From a checkout, with Node.js installed:

```sh
npm ci
npm run build
```

`npm run build` runs `tsc --noEmit` and `vite build`, then writes static browser assets to `dist/`.
There is no backend build step and no server-side runtime. Check the build locally with:

```sh
npm run preview
```

`npm run preview` serves `dist/` (default `http://localhost:4173/`) and is not a production server.

## Static hosting

The contents of `dist/` are plain static files (HTML, JS, CSS, fonts and other assets) and can be
served from any static file host or CDN over HTTPS. No application server, database or 0xViz
account is needed: data is fetched by the browser directly from exchanges and independent data
providers, and layouts are stored in each visitor's browser `localStorage`.

By default Vite builds with the base path `/`, so `dist/` works when served at a domain root. To
serve it under a URL subpath, set Vite's `base` option in `vite.config.ts` before building; no
subpath-specific configuration is included in the repository. The app has no client-side routes, so
no SPA rewrite rules are required; serve `index.html` and the generated assets.

## Self-hosting

Self-hosting means building 0xViz from your own checkout and serving `dist/` from a server and
address of your choice, such as any static-capable web server. The owner chooses the server,
address, TLS termination and any access controls; the repository ships no server configuration or
deployment target. Because all computation and data access happen in the browser, the web server
only serves static files and does not proxy exchange traffic or store user data.

Keep the posture unchanged when self-hosting: exchange access in the app stays read-only, and do not
put secrets or API credentials into static files, presets or layouts. Use HTTPS so the app is served
securely to visitors. No account system is required; do not add one as a prerequisite for using
0xViz.

## Updating a hosted copy

1. Update your checkout (`git switch main`, `git pull --ff-only`) or the branch you deploy.
2. Run `npm ci` so dependencies match the current lockfile.
3. Run `npm run build`.
4. Replace the previously served `dist/` contents with the new build on the same host and address.

There is no server-side application state to migrate: visitor layouts stay in each browser's
`localStorage` for the origin they used. Changing the origin (scheme, host or port) gives visitors a
fresh, empty layout. Preview the new build locally with `npm run preview` before publishing it to
your own host.
