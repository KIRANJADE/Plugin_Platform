# High-Level Design: Plugin Platform

Status: draft written before implementation. Sections marked _(planned)_ describe intent and will be reconciled with the code at the end.

## 1. Context and goals

A host application (React shell + NestJS API) that loads independent plugins. A plugin ships a UI bundle and a backend module and can be enabled or disabled at runtime without changing host code.

Goals

- Adding a plugin means adding a folder and a manifest. No host code change (Open/Closed).
- Host and plugins depend on a shared contract package, never on each other (Dependency Inversion).
- One failing plugin must not take down the shell or another plugin.
- Enable/disable state is persisted on the server.

Two demo plugins: **Notes** (create/list short notes) and **Audit Trail** (records "note created" and shows the last 20 events). Audit reacts to Notes through an event bus; Notes never imports Audit code.

Out of scope: marketplace, billing, sandboxing beyond crash isolation, multi-region, design system. See Future work.

## 2. Actors

| Actor           | Needs                                                        |
| --------------- | ------------------------------------------------------------ |
| End user        | Use Notes and Audit in the shell                             |
| Admin (same UI) | Enable/disable plugins, see health                           |
| Plugin author   | Build against `@platform/plugin-sdk` only                    |
| Reviewer        | Run locally or open the live demo and follow the seeded flow |

## 3. Component overview

```mermaid
flowchart LR
  subgraph Browser
    Shell[React Host Shell]
    PH[PluginHost + ErrorBoundary + Shadow DOM]
    NUI[Notes UI bundle]
    AUI[Audit UI bundle]
    Shell --> PH --> NUI
    PH --> AUI
  end
  subgraph NestJS Host
    Reg[PluginRegistry]
    Life[PluginLifecycleService]
    Perm[PermissionService]
    Bus[EventBus]
    Router[PluginRouter /api/plugins/:id/*]
    Health[HealthService]
    Notes[Notes plugin]
    Audit[Audit plugin]
  end
  DB[(MongoDB Atlas)]
  Shell -- HTTP --> Router
  Router --> Life --> Reg
  Router --> Notes
  Notes -- publish note.created --> Bus
  Bus -- deliver --> Audit
  Reg --> DB
  Notes --> DB
  Audit --> DB
```

Layers

- `apps/web` (shell) and `apps/api` (host) never import each other.
- `packages/plugin-sdk` is the only shared code: types, manifest schema, constants, error codes.
- `plugins/*` import only `@platform/plugin-sdk`.

## 4. Plugin manifest (summary)

Fields: `id`, `name`, `version` (semver), `apiVersion`, `ui.entry`, `backend.entry`, `permissions[]`, `publishedEvents[]`, `subscribedEvents[]`, optional `description`. Validated with a schema on load; an invalid manifest is rejected with a clear error and never crashes the host. Full schema in the LLD.

## 5. Lifecycle

```mermaid
stateDiagram-v2
  [*] --> installed: register (manifest valid, apiVersion ok)
  [*] --> incompatible: apiVersion unsupported
  installed --> active: enable
  active --> disabled: disable
  disabled --> active: enable
  active --> failed: circuit breaker opens
  failed --> active: enable (counter reset)
  active --> uninstalled: uninstall
  disabled --> uninstalled: uninstall
```

Uninstall removes the registry entry. Plugin data is **kept** unless an explicit purge flag is used, so an accidental uninstall does not destroy user data.

## 6. Main flows

1. **Register**: on boot the host reads manifests, validates, checks `apiVersion`, stores state in `plugins`.
2. **Enable**: `POST /api/plugins/:id/enable` → `onActivate(ctx)` → routes and subscriptions registered → state `active` saved.
3. **Disable**: `POST /api/plugins/:id/disable` → `onDeactivate()` → routes and subscriptions removed → state `disabled` saved. The UI unmounts the plugin.
4. **Render UI**: shell fetches the list; for each `active` plugin it dynamically imports the bundle and mounts it in an isolated container.
5. **API call**: dispatcher checks plugin exists, is `active`, permission ok, then calls the handler inside try/catch.
6. **Publish/consume**: `ctx.events.publish` → bus checks permission → delivers to active subscribers, each delivery isolated.

### Notes → Audit sequence

```mermaid
sequenceDiagram
  participant U as User (Notes UI)
  participant R as PluginRouter
  participant N as Notes plugin
  participant B as EventBus
  participant A as Audit plugin
  participant DB as MongoDB
  U->>R: POST /api/plugins/notes/notes
  R->>R: plugin active? permission? input valid?
  R->>N: handler
  N->>DB: save note
  N->>B: publish note.created
  B->>B: check events:publish:note.created
  B->>A: deliver (try/catch)
  A->>DB: insert audit_events
  N-->>R: 201 note
  R-->>U: success
  Note over B,A: If Audit throws or is disabled the note is still saved and the user still gets success. Failure is logged and counted.
```

## 7. Non-functional design

| Concern            | Approach                                                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Failure isolation  | try/catch per handler and per event delivery; circuit breaker; UI Error Boundary; separate React roots                                            |
| Permissions        | Facade checks the manifest permission before every capability call; default deny; 403 `PERMISSION_DENIED` and a log entry                         |
| Compatibility      | Host supports an `apiVersion` range; out of range → `incompatible`, not activated, reason shown in health and UI                                  |
| Logging            | Structured JSON logs with `pluginId`, request id, level; no secrets or personal data                                                              |
| Health             | `GET /health` with overall status and per-plugin state, last error time, failure count; drives the header indicator and the platform health check |
| Config and secrets | Environment variables only; `.env.example` committed; real values in GitHub Secrets and host secret store                                         |
| Style isolation    | Shadow DOM per plugin UI                                                                                                                          |
| Data isolation     | Namespaced collections per plugin; a plugin only receives its own storage handle                                                                  |
| Security basics    | helmet, CORS allow-list from env, input validation, body size limit, basic rate limit                                                             |
| Error contract     | One error shape for every error; no stack traces or internal paths in responses                                                                   |

## 8. Deployment view _(planned)_

Owner has no AWS account, so the approved fallback is used: **web on Vercel, API on Render**, MongoDB Atlas M0. The AWS target from the brief (S3 + CloudFront, App Runner) is documented as an alternative and is not tested. This will be stated plainly in the README.

```mermaid
flowchart LR
  GH[GitHub Actions] -->|deploy-web| V[Vercel static hosting]
  GH -->|deploy-api| RD[Render web service]
  V --> Browser
  Browser -->|/api| RD
  RD --> Atlas[(MongoDB Atlas M0)]
```

## 9. Limits

- Single API instance; no multi-tenant scale-out.
- Backend plugins run in-process and share the Node process and memory. This gives crash isolation (caught errors, circuit breaker), not a security sandbox. A plugin that blocks the event loop or exhausts memory affects the host.
- Frontend isolation is by Shadow DOM and separate React roots, not iframes. Plugin JavaScript still runs in the page context.
- Plugins are trusted code shipped with the repo; there is no remote plugin install.
- Free-tier hosts may cold start.

## 10. Future work

Marketplace and remote install, billing, stronger sandboxing (worker threads, separate processes, iframes), multi-region, a design system for plugin UIs.
