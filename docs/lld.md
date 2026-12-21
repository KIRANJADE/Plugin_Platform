# Low-Level Design: Plugin Platform

Status: draft written before implementation. Names and thresholds are the intended design and will be reconciled with the code at the end.

## 1. Module boundaries and forbidden imports

| From                  | May import                                                        | May not import                                 |
| --------------------- | ----------------------------------------------------------------- | ---------------------------------------------- |
| `apps/web`            | `@platform/plugin-sdk`                                            | `apps/api`, `plugins/*` source                 |
| `apps/api`            | `@platform/plugin-sdk`, plugin entry via manifest `backend.entry` | `apps/web`                                     |
| `plugins/*`           | `@platform/plugin-sdk`, own files, approved public npm packages   | `apps/**`, another plugin, DB drivers directly |
| `packages/plugin-sdk` | nothing internal                                                  | everything else                                |

Notes may not import anything from Audit, and the reverse. Enforced with ESLint `no-restricted-imports` (or the boundaries plugin, owner to choose) and a lint-rule test. CI fails on violation.

## 2. Manifest schema

```ts
interface PluginManifest {
  id: string; // /^[a-z][a-z0-9-]{1,31}$/
  name: string; // 1..60 chars
  version: string; // semver
  apiVersion: string; // e.g. "1.x"
  description?: string; // max 200
  ui: { entry: string }; // URL path to ESM bundle
  backend: { entry: string }; // module path resolved by the host loader
  permissions: string[]; // see section 7
  publishedEvents: string[];
  subscribedEvents: string[];
}
```

Validation rules: unknown fields stripped, `publishedEvents` must each be covered by an `events:publish:<name>` permission, `subscribedEvents` by `events:subscribe:<name>`, `ui.entry` must start with `/plugins/`. Schema library is an open owner decision.

## 3. Contracts (in `plugin-sdk`)

### Backend

```ts
interface PluginContract {
  onActivate(ctx: PluginContext): Promise<void>;
  onDeactivate(): Promise<void>;
}

interface PluginContext {
  logger: PluginLogger; // tagged with pluginId
  storage: StorageHandle; // own collection namespace only
  events: {
    publish(name: string, payload: unknown): Promise<void>;
    subscribe(name: string, handler: (payload: unknown) => Promise<void>): void;
  };
  registerRoute(route: RouteDefinition): void;
  config: ReadonlyConfig; // own keys only
}

interface RouteDefinition {
  method: 'GET' | 'POST';
  path: string; // relative to /api/plugins/:id
  handler(req: PluginRequest): Promise<PluginResponse>;
  validate?(input: unknown): unknown; // throws ValidationError
}
```

Nothing else is exposed on `ctx`.

### Frontend

```ts
interface PluginUiModule {
  mount(container: HTMLElement, hostApi: HostApi): void;
  unmount(container: HTMLElement): void;
}
interface HostApi {
  pluginId: string;
  http: ScopedHttp; // only /api/plugins/<pluginId>/
  notify(message: string, level: 'info' | 'error'): void;
  reportError(error: unknown): void; // plugin tells the host its UI crashed
}
```

`PLATFORM_API_VERSION` and error codes live in `plugin-sdk` as constants/enums (no magic strings).

## 4. Backend module responsibilities

| Module       | Class                                                                                      | Responsibility                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Registry     | `PluginRegistry`, `ManifestLoader`, `ManifestValidator`, `PluginStatePort` + Mongo adapter | Know which plugins exist and their state; load and validate manifests; persist state                  |
| Lifecycle    | `PluginLifecycleService`                                                                   | install, activate, deactivate, uninstall; idempotent transitions                                      |
| PluginRouter | `PluginRouterController`, `PluginGuard`                                                    | Single dispatcher for `/api/plugins/:id/*`; checks exists/active/permission; try/catch; error mapping |
| EventBus     | `EventBus`                                                                                 | publish/subscribe; permission check; per-delivery isolation                                           |
| Permission   | `PermissionService`, `PermissionEvaluator` (strategy)                                      | Evaluate manifest permissions, default deny                                                           |
| Storage      | `StoragePort`, `MongoStorageAdapter`                                                       | Namespaced collections: `<pluginId>_<name>`                                                           |
| Health       | `HealthService`, `HealthController`                                                        | Aggregate per-plugin status                                                                           |
| Common       | logger, `AllExceptionsFilter`, config, validation pipe, request-id middleware              | Cross-cutting                                                                                         |

Layering: controller → service → port/adapter. Controllers hold no business logic. Response DTOs are explicit and expose only fields the client needs.

## 5. API contracts

All under `/api`.

| Method | Path                   | Success                                                   | Errors                                                    |
| ------ | ---------------------- | --------------------------------------------------------- | --------------------------------------------------------- |
| GET    | `/plugins`             | 200 list of `{id, name, version, state, health, uiEntry}` | 500                                                       |
| GET    | `/plugins/:id`         | 200 detail                                                | 404                                                       |
| POST   | `/plugins/:id/enable`  | 200 detail                                                | 404, 409 `PLUGIN_INCOMPATIBLE`                            |
| POST   | `/plugins/:id/disable` | 200 detail                                                | 404                                                       |
| ANY    | `/plugins/:id/*`       | plugin response                                           | 404, 409 `PLUGIN_DISABLED`, 503 `PLUGIN_FAILED`, 403, 400 |
| GET    | `/health`              | 200 overall + per-plugin                                  | n/a                                                       |

Plugin routes: `GET/POST /plugins/notes/notes`, `GET /plugins/audit/events?page&pageSize&search`. Both list routes return `{ items, total, page, pageSize, totalPages }`.

Error shape for every error:

```json
{
  "error": {
    "code": "PLUGIN_DISABLED",
    "message": "Plugin is disabled",
    "pluginId": "notes",
    "details": null,
    "requestId": "..."
  }
}
```

| Code                | HTTP |
| ------------------- | ---- |
| VALIDATION_ERROR    | 400  |
| PERMISSION_DENIED   | 403  |
| PLUGIN_NOT_FOUND    | 404  |
| PLUGIN_DISABLED     | 409  |
| PLUGIN_INCOMPATIBLE | 409  |
| PLUGIN_FAILED       | 503  |
| INTERNAL_ERROR      | 500  |

`requestId` is added to the shape from the brief so errors can be matched to logs. `RATE_LIMITED` (429) is added for the throttler; it is not in the brief's code list. No stack traces or paths are ever returned.

Input limits: note title 1..100 chars, body 1..2000 chars, request body max 16 KB, unknown fields stripped.

## 6. Sequences

Register, enable, disable, render UI, API call and publish/consume follow HLD section 6. Additional detail:

```mermaid
sequenceDiagram
  participant C as Client
  participant L as LifecycleService
  participant P as Plugin
  participant S as StatePort
  C->>L: enable(id)
  L->>L: state failed/disabled/installed? incompatible -> 409
  L->>P: onActivate(ctx)
  alt onActivate throws
    L->>S: save failed + lastError
    L-->>C: 503 PLUGIN_FAILED
  else ok
    L->>S: save active, failureCount=0
    L-->>C: 200
  end
```

Double enable or double disable returns the current state without side effects.

```mermaid
sequenceDiagram
  participant Shell
  participant Host as PluginHost (web)
  participant Bundle as Plugin ESM bundle
  Shell->>Host: render(plugin active)
  Host->>Bundle: import(manifest.ui.entry)
  alt import fails
    Host-->>Shell: fallback card + retry
  else loaded
    Host->>Bundle: mount(shadowRootContainer, hostApi)
    alt mount throws
      Host-->>Shell: fallback card (ErrorBoundary)
    end
  end
  Shell->>Host: plugin disabled
  Host->>Bundle: unmount(container)
```

## 7. Permission model

Format: `storage:own`, `http:routes`, `events:publish:<event>`, `events:subscribe:<event>`. Default deny. The `ctx` facade calls `PermissionService.assert(pluginId, permission)` before every capability. A miss throws `PERMISSION_DENIED`, is logged with `pluginId`, and returns 403 on an HTTP path. Permissions come only from the validated manifest.

## 8. Compatibility rules

Host exposes `PLATFORM_API_VERSION` (integer major) and supports a range (initially major 1 only). A manifest `apiVersion` such as `1.x` is compatible when its major is in range. Otherwise state `incompatible`: not activated, reason in `/health`, badge in the UI. No crash.

## 9. Failure handling

- Every plugin route handler and every event delivery runs in try/catch. Errors are logged with `pluginId` and request id and counted.
- **Circuit breaker**: after **N = 3 consecutive failures** (configurable constant) the plugin becomes `failed`, its routes return 503 `PLUGIN_FAILED` and it receives no events. A success resets the counter. `enable` on a `failed` plugin resets the counter and re-runs `onActivate`.
- Event delivery failure never fails the publisher: the publisher's request still succeeds.
- Disabled subscribers are skipped silently.
- UI: ErrorBoundary per plugin plus loader handling for bundle load failure, mount throw, bad data and disable mid-session.

## 10. Data model

| Collection     | Shape                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------- |
| `plugins`      | `{ _id: pluginId, version, apiVersion, state, enabled, failureCount, lastError, updatedAt }` |
| `notes_items`  | `{ _id, title, body, createdAt }`                                                            |
| `audit_events` | `{ _id, type, payload, at }`, index on `at` descending                                       |

Seed script is idempotent: both plugins active, a few notes and audit events (upserts keyed by fixed ids).

## 11. Logging and health format

Log line (JSON): `{ "level", "time", "msg", "pluginId?", "requestId?" }`. Never log request bodies, connection strings or tokens.

`GET /health`:

```json
{
  "status": "ok",
  "plugins": [{ "id": "notes", "state": "active", "failureCount": 0, "lastErrorAt": null, "reason": null }]
}
```

Overall `status` is `degraded` when any plugin is `failed` or `incompatible`.

## 12. Configuration handling

Validated at boot with a zod schema from environment variables (`PORT`, `NODE_ENV`, `MONGODB_URI`, `CORS_ORIGINS`, `PLATFORM_API_VERSION`, `LOG_LEVEL`, optional `MONGODB_DB` and `PLUGINS_DIR`; web: `VITE_API_BASE_URL`). A local `.env` is read with Node's built-in `process.loadEnvFile` (no dotenv). Missing required values stop the process with a clear message that does not print values. Only `.env.example` is committed.

## 13. Frontend structure

As in the brief: `app/`, `shell/`, `plugins/` (loader, mount host, error boundary, status badge), `features/plugin-admin/`, `shared/`. Every data screen handles loading, empty, error and success. Components stay under about 100 lines; logic lives in hooks.

## 14. Testing map

See the brief section 12. Registry/lifecycle, event flow, API, circuit breaker and UI loader each get positive and negative cases, plus a lint-rule test for forbidden imports. Test tooling is an open owner decision.

## 15. As built (API, reconciled)

- Manifests for both plugins also list `http:routes` (the brief's example omitted it, but route registration needs it under default deny).
- `apps/api/src/core` is framework-free TypeScript (ports and adapters); `compose.ts` wires it. NestJS only provides HTTP: `PluginsController` (list/detail/enable/disable), `PluginRouterController` (single catch-all dispatcher), `HealthController`, a global exception filter, request-id middleware, helmet, CORS allow-list, 16 KB body limit and `@nestjs/throttler`.
- Backend plugins are loaded from `<PLUGINS_DIR>/<name>/<entry>/dist/index.js` (default: the repo `plugins/` folder), so plugins must be built before the API starts (`npm run build`).
- The circuit breaker marks a plugin `failed`; routes stay registered in memory but the dispatcher and bus refuse calls for any non-active state. Re-enable cleans up and re-activates.
- Tests: core unit tests live next to the code (`apps/api/src/core/*.test.ts`) with in-memory fakes; integration tests that use the real plugins and manifests live in `tests/integration` (the API itself is forbidden from importing plugins).
- The Mongo adapters (`apps/api/src/adapters/mongo-*.ts`) and `seed.ts` are not covered by automated tests and need a live Atlas connection to verify.

## 16. As built (web, reconciled)

- Contract change: `HostApi.reportError(error)` was added to the brief's `HostApi`. A plugin owns its own React root, so a crash inside it never reaches a host error boundary; the plugin roots are created with `onUncaughtError: hostApi.reportError`, and the host then shows the failure card with a retry.
- `usePluginMount` loads the bundle with a dynamic `import()` (entry must start with `/plugins/`, the loaded module must export `mount` and `unmount`), mounts it in a Shadow DOM and unmounts it outside React's commit phase. It handles: bundle fails to load, mount throws, runtime crash reported by the plugin, and disable mid-session (the plugin page stops rendering the host once the plugin list says it is not active).
- `PluginErrorBoundary` wraps each plugin page for render errors in the host wrapper itself.
- `createScopedHttp` only allows paths that start with `/` and contain no `..`, `//` or scheme, and always prefixes `/plugins/<own id>`.
- State: server state in `@tanstack/react-query` (plugin list and health, refetched every 10 s and after every toggle); UI-only state (sidebar, toasts) in a zustand store; the HTTP client is provided through React context, not a global.
- Styling: SCSS modules in the shell; each plugin imports its SCSS with `?inline` and renders it as a `<style>` inside its own shadow root.
- Plugin UI bundles are built with Vite library mode into `apps/web/public/plugins/<id>/index.js` (git-ignored, rebuilt by `npm run build`), so the web host serves `/plugins/<id>/index.js` from its own origin. Each bundle contains its own React.
- Routes: `/` dashboard, `/plugin/:pluginId` plugin page (only for `active` plugins), `/plugins` admin page.
- Not verified yet: running the shell against the real API and Atlas in a real browser. Component behaviour is covered by jsdom tests and the built bundles are mounted in jsdom.

## 17. Dashboard widgets and plugin routes (added later)

- Plugin pages now live at `/plugin/:pluginId` (was `/plugin/:pluginId`).
- `PluginUiModule` has two optional exports, `mountWidget(container, hostApi)` and `unmountWidget(container)`. The dashboard mounts the widget of every active plugin in its own Shadow DOM and shows nothing for plugins without one. The host never imports plugin code or knows a plugin by name. The Notes plugin ships a "latest 3 notes" widget this way.
- `HostApi.openPlugin()` lets a widget open its own plugin page. It cannot navigate anywhere else.
- `formatDateTime` in the SDK formats dates as `DD, MMM YYYY , hh:mm A` (viewer's time zone) for both plugin tables.
- Shell: the sidebar is full height on desktop and a slide-in drawer (with backdrop, closes on Escape, link click or backdrop click) below 860px.

## 18. Pagination and search (added later)

- Both list routes take `?page` (default 1), `?pageSize` (default 10, max 50) and `?search` (max 100 characters). Bad values fall back to defaults and large values are clamped. `parsePageQuery`, `skipOf` and `toPage` live in the SDK so both plugins behave the same.
- Search is a case-insensitive "contains" match on `title` and `body` (Notes) and `payload.title` and `payload.body` (Audit). It uses MongoDB only: the text is regex-escaped, so it can never act as a pattern or an operator. No new package or service was added.
- Plugins do not get raw database filters. `StorageHandle.find` accepts `skip` and `search: { text, fields }`, and `count` was added. The host checks them: integer `skip`, `limit` from 1 to 100, at most 5 field names, and no `$` operators in field names.
- Sorting adds `_id` as a tie-breaker so pages never repeat or skip a row when timestamps are equal.
- Known limit: a regex search cannot use an index, so it scans the collection. That is fine for this size. For large data, an Atlas Search index or a text index would replace it behind the same `search` option.
- UI: both plugin tables have a search box (300 ms debounce, resets to page 1), Previous / Next, a rows-per-page selector (10, 20, 50), and a "no results" message. The Notes dashboard widget asks for `page=1&pageSize=3`.

## 19. Notes create, edit and delete (added later)

**Routes** (all under `/api/plugins/notes`): `GET /notes` (page and search), `POST /notes`, `GET /notes/:id`, `PUT /notes/:id`, `DELETE /notes/:id`. `DELETE` returns `200 {deleted:true,id}` because the web client treats an empty body as an error. A missing note returns `404 NOT_FOUND` (new error code). Edits use the same validation as create and keep `createdAt`.

**Route parameters.** A plugin route path may contain `:name` segments. The runtime matches them (`matchPath`, ids limited to `[A-Za-z0-9_-]{1,64}`) and the dispatcher passes them as `req.params`. Methods allowed: GET, POST, PUT, DELETE (also in CORS).

**Storage.** The plugin storage facade gained `findOne`, `updateOne` and `deleteOne`. Ids and patch keys are validated (no `$` operators, no `_id` in a patch, 1 to 20 keys); the namespace rule is unchanged, so a plugin only touches its own collections.

**Events.** Notes now publishes `note.created`, `note.updated` and `note.deleted` (same payload: noteId, title, body, at). Audit subscribes to all three and shows an Event column. Publishing never fails the request: if the bus errors, the note change still succeeds. Events recorded before this change show as Created.

**Swagger.** Plugin routes are dynamic, so `addPluginPaths` adds them to the OpenAPI document at startup from each active plugin's route list and `docs` (summary, query, body example). Only plugins active at startup are listed; restart the API to refresh. Swagger is on when `ENABLE_SWAGGER=true` (or NODE_ENV is not production).

**UI.** The Notes page has Edit and Delete buttons per row. Edit reuses the form modal, prefilled. Delete opens a "Delete this note?" modal with Cancel and Delete. The dashboard widget stays read only.

## 20. Login, JWT and refresh tokens (added later)

**Why.** Before this, anyone with the URL could use the app and switch plugins off. Now every API route needs a signed-in user.

**Parts (API, `apps/api/src/auth`).**

- `AuthService`: login, refresh, logout, verify. Uses `@nestjs/jwt`. Tokens are HS256, signed with two different secrets, and carry a `typ` claim (`access` or `refresh`) so one cannot be used as the other.
- `AuthStorePort` with a Mongo adapter (`auth_users`, `auth_refresh_tokens`) and an in-memory fake for tests. Plugins cannot reach these collections.
- Passwords: salted `scrypt` (Node built-in). Login with an unknown user still does one hash check, so the two failure cases look the same in time and in message.
- `AuthGuard` is a global guard after the rate limiter. Routes marked `@Public()` skip it: login, refresh, logout and `/health`.
- The first admin user is created on start from `ADMIN_USERNAME` and `ADMIN_PASSWORD`. An existing user is never changed.

**Tokens.**

- Access token: 24 hours (`JWT_ACCESS_TTL_SECONDS`, 60 to 86400), returned in the JSON body and sent as `Authorization: Bearer`.
- Refresh token: 7 days (`JWT_REFRESH_TTL_SECONDS`), returned in the JSON body and sent back in the body of `POST /auth/refresh`. Only its id (`jti`) is stored on the server, never the token.
- Rotation: each refresh token works once. Using an old one is treated as theft and revokes all sessions of that user.
- Browser storage: both tokens and the user are saved under one key. "Remember me" ticked: `localStorage`; unticked: `sessionStorage`. No cookies, so no cross-site cookie problems between Vercel and Render, and no proxy is needed.
- Trade-off: scripts running on the page can read these tokens (XSS). The app renders no untrusted HTML and plugin UIs run in a Shadow DOM, but an `httpOnly` cookie would be safer. Chosen by the owner for simplicity.

**Routes.** `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`. Login is limited to 10 tries a minute per client. New error code `UNAUTHORIZED` (401). CORS allows only the listed origin and the `Authorization` header.

**Web.**

- `authStore` (zustand): `signedIn` or `signedOut`, read from storage when the app starts, so a saved login opens the dashboard at once. A `storage` event listener keeps other tabs in step.
- `createSessionService`: login, logout, and a single shared refresh (a Web Lock across tabs plus a re-read of storage, because two refreshes at once would look like token reuse). Nothing is refreshed on page load.
- The HTTP client adds the token, and only on a 401 refreshes once and repeats the call. Calls to `/auth/*` are never repeated. Plugin UIs use the same client, so they get this for free and never see the token.
- `ProtectedRoute` wraps the shell: it sends signed-out users to `/login`, then back to the page they wanted (only in-app paths are accepted).
- `LoginPage`: react-hook-form with a zod schema (username 3 to 50 characters, password 8 to 128, both required), errors under each field, one general message for a wrong login, show or hide password, and a disabled button while sending. No OAuth, sign up or forgot password.

**Limits.** One admin user and no user management. Tabs refreshing at the same moment are serialised with Web Locks; a browser without them could trigger the reuse rule in rare cases. A long Render cold start can time out the first request.
