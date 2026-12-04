# require-orchestrator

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

- Package: `@raulmoracode/opencode-require-orchestrator`
- Plugin ID: `raulmoracode.require-orchestrator`
- Entrypoint: `src/index.ts`
- Export: `Plugin.define({ id, setup })`

## Invariants

- The orchestrator skill ID is `raulmoracode-mode`. Do not hard-code a second skill ID
  without a migration plan.
- Approval is tracked per session ID in memory. Do not persist it across sessions.
- The prompt hook must be idempotent: do not add the mention twice.
- The tool gate must not block `skill` calls that load the orchestrator, or the session can
  never become approved.
- The plugin must not require network access during `setup`.
- Errors must name the skill and the action the caller should take.

## Testing

There is no unit test harness yet. Before opening a pull request:

```sh
pnpm typecheck
opencode plugin list
opencode reload
```

Check that the plugin loads without errors and that `opencode plugin list` reports
`raulmoracode.require-orchestrator`. If you change the hooks, test the prompt path and the
tool-gate path manually in a session.

## Change guidance

- Keep the hook logic small and synchronous where possible.
- Read the current OpenCode plugin API before changing `ctx.skill.list()` or hook
  signatures. The current response shape is `{ data }`.
- Update the package `README.md` and the root `CHANGELOG.md` for user-visible changes.
