# @raulmoracode/opencode-core

Shared runtime for the plugins in this repository. The package is private and bundled
into each server plugin that imports it at build time.

## Rules

- Keep the public API small. Add a helper only when at least two plugins need it.
- Do not import any plugin package. The dependency direction is plugins -> core.
- Keep state per session ID. Never share approval or loaded-skill state across sessions.
  Per-session state is keyed by the globally unique session ID because a plugin instance
  can receive events for sessions outside its own location.
- Scope per-location registries (plugin options and diagnostics) with `locationScope(ctx)`.
  OpenCode can host several location runtimes (projects or workspaces) in one server
  process, and every plugin bundle shares the core state on `globalThis`; an unscoped key
  lets one location overwrite another's options or diagnostics.
- Keep shared state in the runtime object (`src/runtime.ts`); do not replace it with a
  module-local Map or Set, because each server plugin bundles its own copy of core.
- Reading session state must use the non-creating `peek` path. Only writes create entries
  and refresh the 24-hour idle expiry.
- Reserve pending skills synchronously before awaited policy checks and release the
  reservation when the gate rejects or the tool call settles.
- Fail open when skill metadata is missing, malformed or the catalog request fails. The
  plugins must not block work because a skill does not have a composition block.
- Record discarded options and advisory failures with `recordDiagnostic` using
  `locationScope(ctx)` instead of swallowing them silently. Keep the registry bounded,
  deduplicated and free of credentials; `/doctor` reports entries for its own location as
  `[warn]` lines without changing fail-open behavior.
- Do not perform network or filesystem work at module load time.
- Add a unit test under `test/` for every parser or state transition.

## Checks

```sh
pnpm --filter @raulmoracode/opencode-core typecheck
pnpm test
```
