# policy

## What it does

This plugin enforces the composition rules declared by `raulmoracode-mode`:

- one orchestrator skill per session;
- no nested subagents when `max-depth` is 1;
- a warning when the session exceeds `support-limit` (or a hard block in
  `mode: "block"`).

## Entrypoint

- Package: `@raulmoracode/opencode-policy`
- Plugin ID: `raulmoracode.policy`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)

## Invariants

- The first non-orchestrator skill is the primary; later non-orchestrator skills are
  supports.
- A missing composition block must fail open. Never block because metadata is absent.
- The support budget is advisory by default. Only `mode: "block"` makes it a hard gate.
- Depth is checked from the session's `parentID`, not from the tool input.
- Successful skill loads are recorded in the core `execute.after` hook, not `execute.before`.
- Warnings use `ctx.session.instructions.entry.put`; a storage failure must not fail the
  skill load.

## Testing

```sh
pnpm test
pnpm build
opencode plugin list
opencode reload
```

`opencode plugin list` should report `raulmoracode.policy`.

## Change guidance

- Add one test per gate and one for the fail-open path.
- Keep the plugin options in `README.md` and the root `CHANGELOG.md` in sync.
- Put shared parsing in `packages/core`, not in this plugin.
