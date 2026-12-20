# Plugin Platform

A host application with a plugin system: a React shell, a NestJS API and MongoDB, with two demo plugins.

- **Notes**: create and list short notes.
- **Audit Trail**: records "note created" events and shows the latest 20. It reacts to Notes through an event bus; Notes never imports Audit code.

Any plugin can be enabled or disabled at runtime from the UI. The state is saved on the server. A disabled plugin renders no UI and runs no backend logic. If one plugin fails, the shell and the other plugin keep working.

> Status: backend, plugins, web shell, tests and CI are done and pass locally. **Not done yet:** deploy workflows, live URLs, and a check against a real MongoDB Atlas cluster in a browser.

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

## Demo flow

1. Open the site. Notes and Audit are active and a few sample items exist (seed).
2. Notes: create a note. It appears in the list.
3. Audit: a new "Note created" event is at the top (last 20 shown).
4. Plugins page: disable Audit. Its menu item and UI disappear. Creating a note still works, with no error.

## Deployment, live URLs, costs and teardown

Not done yet. The owner has no AWS account, so the planned target is the fallback allowed by the brief: web on Vercel, API on Render, database on MongoDB Atlas M0. This README will state that plainly, list the live URLs, what keeps billing, and the exact teardown steps once deployed.

## Known limits

- Backend plugins run in the host process. Errors are contained (try/catch, circuit breaker) but this is not a security sandbox.
- Plugin UIs run in the page context, isolated by Shadow DOM and a separate React root, not by an iframe.
- Each plugin UI bundle ships its own React.
- The Mongo adapters and the seed script are not covered by automated tests.
