# Plugin Platform

A host application with a plugin system: a React shell, a NestJS API and MongoDB, with two demo plugins.

- **Notes**: create, edit, delete and list short notes (Audit Trail records created, updated and deleted).
- **Audit Trail**: records "note created" events and shows the latest 20. It reacts to Notes through an event bus; Notes never imports Audit code.

Any plugin can be enabled or disabled at runtime from the UI. The state is saved on the server. A disabled plugin renders no UI and runs no backend logic. If one plugin fails, the shell and the other plugin keep working.

> Status: backend, plugins, web shell, tests and CI are done and pass locally and run against Atlas. Deployment config is ready; **live URLs are not filled in until the first deploy.**

## Docs

- [High-level design](docs/hld.md)
- [Low-level design](docs/lld.md)
- [ADR 0001: UI loading model](docs/adr/0001-ui-loading-model.md)
- [ADR 0002: Backend extension model](docs/adr/0002-backend-extension-model.md)
- [Decisions log (approved packages)](docs/decisions-log.md)

## Repository layout

```
apps/web          React + Vite shell
apps/api          NestJS host (framework-free core in src/core)
plugins/notes     manifest.json, ui/ (ESM bundle), api/ (backend module)
plugins/audit     manifest.json, ui/, api/
packages/plugin-sdk   shared contract: types, manifest schema, error codes
tests/integration     tests that use the real plugins and manifests
```

Plugins import only `@platform/plugin-sdk`. ESLint fails on forbidden imports (plugin to host, plugin to plugin, web to api).

## Run locally

Requires Node 22 or newer and a MongoDB database (Atlas M0 free tier works).

```bash
npm install
cp .env.example .env     # set MONGODB_URI; never commit .env
npm run build            # sdk, plugin backends, plugin UI bundles, api, web
npm run seed -w @platform/api
npm run start -w @platform/api     # API on http://localhost:3000
npm run dev -w @platform/web       # web on http://localhost:5173
```

Atlas: allow your current IP in Network Access. A rejected IP shows up as a TLS "alert number 80" error. URL-encode special characters in the password, or use an alphanumeric one.

Rebuild the plugin UI bundles after changing a plugin UI: `npm run build:plugins-ui`.

API docs (non-production): http://localhost:3000/api/docs

## Checks

```bash
npm run lint
npm run format:check
npm run typecheck
npm test            # builds the sdk and plugin bundles first, then runs all tests
npm run build
```

GitHub Actions (`.github/workflows/ci.yml`) runs the same steps on every push.

## Login

The whole app needs a login. Demo user: **Admin** / **Admin@1234** (created on first start; set `ADMIN_USERNAME` and `ADMIN_PASSWORD` to change it, and always change the password on a public deploy).

- The API needs `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (two different random strings of 32+ characters, for example `openssl rand -base64 48`). Without them it refuses to start.
- Sign in gives a short-lived access token (15 minutes, kept in browser memory) and a refresh token in an `httpOnly` cookie (7 days; a session cookie unless "Remember me" is ticked). The web app refreshes the access token by itself.
- Refresh tokens are used once and replaced. Signing out revokes the token.
- `GET /api/health` is public (the host uses it). Everything else returns 401 without a token. Swagger: use "Authorize" with the access token from `POST /api/auth/login`.

## Demo flow

1. Open the site. Notes and Audit are active and a few sample items exist (seed).
2. Notes: create a note. It appears in the list.
3. Audit: a new "Note created" event is at the top (last 20 shown).
4. Plugins page: disable Audit. Its menu item and UI disappear. Creating a note still works, with no error.

## Deployment, live URLs, costs and teardown

Target (the brief's fallback, because there is no AWS account): web on **Vercel**, API on **Render**, database on **MongoDB Atlas M0**. All three have a free tier. This is not AWS.

Config in the repo: `vercel.json` (web build and SPA routing) and `render.yaml` (API Blueprint). Secrets are never in the repo; they are set in each dashboard.

Steps, in this order:

1. **Atlas**: Network Access allows `0.0.0.0/0` (Render's free tier has no fixed IP). Keep your connection string private.
2. **Render**: New, Blueprint, pick this repo. It reads `render.yaml`. Set `MONGODB_URI` (your Atlas string), `ADMIN_PASSWORD` (your own) and `CORS_ORIGINS` (the Vercel URL, set after step 3; only needed if you call the API from another origin) and `TRUST_PROXY_HOPS` = `2`. Deploy, then note the API URL.
3. **Vercel**: Add New Project, import this repo, keep the root directory as the repo root (settings come from `vercel.json`). Add the environment variable `VITE_API_BASE_URL` = `/api`. `vercel.json` forwards `/api/*` to the Render API (change the address in it if your Render URL differs), so the browser sees one site and the login cookie is a normal first-party cookie. Deploy, then note the web URL.
4. **Render again**: set `CORS_ORIGINS` to the exact Vercel URL (no trailing slash) and redeploy.
5. **Data**: run `npm run seed -w @platform/api` once with `MONGODB_URI` set (it is optional sample data and safe to repeat).

Live URLs: _to be filled in after the first deploy._

Costs and limits: Vercel Hobby, Render Free and Atlas M0 are free. The Render free service sleeps after about 15 minutes idle, so the first request after a pause takes around a minute.

Teardown: delete the Render service, delete the Vercel project, then drop the database or the Atlas cluster.

Render creates `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` for you (from `render.yaml`). The browser talks only to the Vercel address, which forwards `/api/*` to Render, so the refresh cookie is first-party and also works in Safari and private windows. Set `TRUST_PROXY_HOPS=2` on Render (two proxies in front) so rate limits use the real client address.

## Known limits

- Backend plugins run in the host process. Errors are contained (try/catch, circuit breaker) but this is not a security sandbox.
- Plugin UIs run in the page context, isolated by Shadow DOM and a separate React root, not by an iframe.
- Each plugin UI bundle ships its own React.
- The Mongo adapters and the seed script are not covered by automated tests.
