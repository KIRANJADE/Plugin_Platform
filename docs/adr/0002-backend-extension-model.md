# ADR 0002: Backend extension model

Status: accepted (2026-12-19)

## Context

Backend plugins need to add API routes, store their own data, and react to events from other plugins, without the host importing plugin code directly and without plugins importing each other. A failing plugin must not stop the host or other plugins.

## Options

| Option                                                                                                  | Isolation                     | Complexity | Notes                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------- | ----------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| A. NestJS dynamic modules                                                                               | Low                           | Low        | Idiomatic, but plugins are wired at module graph build time, are hard to enable/disable at runtime, and invite direct imports of host internals |
| B. Separate deployables (one service per plugin)                                                        | Highest                       | High       | Real isolation, but needs service discovery, per-plugin deploy and auth; far beyond the scope and free-tier budget                              |
| C. In-process plugins behind a contract, a facade `ctx`, an event bus and one dispatcher route (chosen) | Medium (crash isolation only) | Low-medium | Runtime enable/disable, permission checks in one place                                                                                          |

## Decision

Option C. A plugin exports `onActivate(ctx)` and `onDeactivate()`. The host gives it a facade `PluginContext` exposing only logger, own storage, events, route registration and read-only config. Plugin HTTP APIs are served by one host dispatcher at `/api/plugins/:id/*`, which checks existence, state, permission and input, then calls the handler inside try/catch. Plugins talk to each other only by publishing and subscribing to named events on the bus.

## Trade-offs

- **Gain**: add or remove a plugin with a manifest and a folder; runtime enable/disable with persisted state; central permission checks (default deny); decoupled Notes and Audit; one process, one deploy, free-tier friendly.
- **Cost**: plugins share the Node process, memory and event loop. try/catch and a circuit breaker contain thrown errors but not infinite loops, memory exhaustion or malicious code.
- **Gives up**: a true sandbox and independent scaling per plugin.

## Consequences

Plugins are treated as trusted code reviewed with the repo. Stronger isolation (worker threads or processes) is listed as future work. The contract in `plugin-sdk` must stay stable and versioned through `apiVersion`.
