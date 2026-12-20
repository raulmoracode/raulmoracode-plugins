# require

## What it does

This plugin enforces the `raulmoracode-mode` skill in OpenCode sessions. It is loaded from
`.opencode/opencode.json` and runs inside the OpenCode server.

It has three responsibilities:

1. **Prompt admission:** prefix every user prompt with `@raulmoracode-mode` unless the
   prompt already selects the skill.
2. **Child sessions:** inject the orchestrator content into the system context for
   sessions that did not pass through the prompt hook.
3. **Tool gate:** reject `write`, `edit`, `apply_patch`, `subagent` and `task` calls until
   the session has loaded the skill. Subagent prompts are also prefixed with the skill
   mention.

## Entrypoint

- Package: `@raulmoracode/opencode-require`
- Plugin ID: `raulmoracode.require`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Export: `Plugin.define({ id, setup })`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)

## Invariants

- The orchestrator skill ID is `raulmoracode-mode`. Do not hard-code a second skill ID
  without a migration plan.
- Approval and loaded-skill state live in the core session store. Do not add a second
  in-memory copy inside this plugin.
- The prompt hook must be idempotent: do not add the mention twice.
- The prompt hook only approves the session when the orchestrator skill content resolves;
  a missing skill or a failing catalog leaves the session unapproved and blocks writes.
- The tool gate must not block `skill` calls that load the orchestrator, or the session can
  never become approved.
- Approval happens after a successful `skill` load, from the prompt hook when the
  orchestrator content exists, or when the context hook injects the orchestrator. Do not
  approve on a failed load. Approval must not depend on the deduplicated loaded-skill
  tracker returning a new skill ID, because another plugin may have marked the
  orchestrator loaded earlier.
- The context hook catches catalog failures, injects a fallback warning and must not add
  the mandatory skill twice for concurrent context events.
- Refresh the cached orchestrator content on each prompt so a skill update is picked up on
  the next turn.
- The plugin must not require network access during `setup`.
- Errors must name the skill and the action the caller should take.
- **Fail closed when the catalog cannot resolve `raulmoracode-mode`:** a missing skill or
  a failing skill catalog leaves the session unapproved. The context hook injects the
  fallback warning, `skill` tool calls stay allowed so the orchestrator can be loaded, and
  mutating file tools (`write`, `edit`, `apply_patch`) and `subagent`/`task` launches are
  blocked with an error naming the skill and next action. Prompt admission still prefixes
  the prompt without approving. Fail-open is intentionally rejected because it would
  bypass the repository's mandatory workflow.
- Recovery is to make the catalog or `raulmoracode-mode` available, or load it with
  `skill({ id: "raulmoracode-mode" })`. Record a catalog failure with `recordDiagnostic`
  using `locationScope(ctx)` so `/doctor` can surface the reason while the gate stays
  closed.

## Testing

Unit tests use the mock context from `@raulmoracode/opencode-core/testing`:

```sh
pnpm test
pnpm build
opencode plugin list
opencode reload
```

Check that the plugin loads without errors and that `opencode plugin list` reports
`raulmoracode.require` after a service restart.

## Change guidance

- Keep the hook logic small and synchronous where possible.
- Read the current OpenCode plugin API before changing `ctx.skill.list()` or hook
  signatures. The current response shape is `{ data }`.
- Put shared helpers in `packages/core`, not in this plugin.
- Update the package `README.md` and the root `CHANGELOG.md` for user-visible changes.
