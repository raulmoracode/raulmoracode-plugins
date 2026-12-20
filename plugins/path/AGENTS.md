# path

## What it does

This plugin maps file globs to skills and checks mutating file tools against the rules:

- `write`, `edit` and `apply_patch` are checked;
- `shell` and read-only tools are ignored;
- the first matching rule wins;
- a missing skill fails open with a warning, not a trap.

## Entrypoint

- Package: `@raulmoracode/opencode-path`
- Plugin ID: `raulmoracode.path`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)

## Invariants

- Resolve the tool path against `ctx.location.directory`; do not trust a relative path.
- Only gate `write`, `edit` and `apply_patch`. Do not guess paths from shell commands.
- For `apply_patch`, check every file mention in the patch payload (file add/update/delete
  and move targets), not a single path field.
- A rule that references an unknown skill must warn and allow, never block.
- Invalid or incomplete rules must not be silently dropped; register their diagnostics so
  `doctor` reports them. Discarded invalid `mode` values, failed warning writes and skill
  catalog failures are recorded with `recordDiagnostic` and `locationScope(ctx)` while
  keeping the fail-open behavior.
- `mode` defaults to `warn`. Blocking is opt-in.
- Successful skill loads are recorded in the core `execute.after` hook.
- Warnings use `ctx.session.instructions.entry.put`; a storage failure must not fail the
  write. Combine warnings for all rules matched by one tool call into one instruction so
  they cannot overwrite each other.

## Testing

```sh
pnpm test
pnpm build
opencode plugin list
opencode reload
```

`opencode plugin list` should report `raulmoracode.path` after a service restart.

## Change guidance

- Add a test for every new matcher or tool path.
- Validate new rules through the doctor plugin.
- Keep glob logic in `packages/core`, not in this plugin.
