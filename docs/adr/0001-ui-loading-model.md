# ADR 0001: UI loading model

Status: accepted (2026-12-19)

## Context

The shell must render plugin UIs that are added without editing shell code, and a broken plugin UI must not break the shell or other plugins. Styles must not leak in either direction.

## Options

| Option                                                                                             | Isolation | Complexity | Notes                                                                                                        |
| -------------------------------------------------------------------------------------------------- | --------- | ---------- | ------------------------------------------------------------------------------------------------------------ |
| A. Build-time lazy import (`React.lazy` of known paths)                                            | Low       | Low        | Shell must know every plugin at build time, so adding a plugin edits host code. Violates the goal            |
| B. Module Federation                                                                               | Medium    | High       | Shared dependencies and runtime remotes are powerful but heavy config and version coupling for a 3-day slice |
| C. iframe per plugin                                                                               | Highest   | Medium     | Strong isolation, but awkward sizing, routing, theming and host API (postMessage protocol)                   |
| D. Runtime ESM bundle with `mount(container, hostApi)` in a Shadow DOM and own React root (chosen) | Good      | Low-medium | Dynamic `import()` of the manifest entry, no host rebuild per plugin                                         |

## Decision

Option D. Each plugin UI is built as a separate ESM bundle exporting `mount` and `unmount`. The shell loads it with dynamic `import(manifest.ui.entry)`, mounts it into a Shadow DOM host element with its own React root, and wraps the whole thing in an Error Boundary and loader error handling. The plugin talks to the host only through `HostApi`.

## Trade-offs

- **Gain**: no host change to add a plugin (OCP); style isolation via Shadow DOM; crash containment per root; simple contract; works with plain Vite builds.
- **Cost**: each plugin bundles its own React, so bundles are larger and React versions can differ; global CSS and theming do not pass into the shadow root, so shared design tokens need explicit injection (future work).
- **Gives up**: iframe-level security isolation (plugin JS still runs in the page context), and shared dependency deduplication that Module Federation offers.

## Consequences

Plugin UI builds must emit an ESM bundle to a path served by the host (`/plugins/<id>/index.js`). Styling choice must be compatible with Shadow DOM (styles injected into the shadow root).
