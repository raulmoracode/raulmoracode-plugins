# git

## What it does

This plugin adds a persistent git policy reminder and gates shell commands:

- read-only git is allowed by default;
- mutating git and `gh` commands require `git-workflow`;
- destructive git commands also require `safe-git`;
- non-git shell commands are ignored.

## Entrypoint

- Package: `@raulmoracode/opencode-git`
- Plugin ID: `raulmoracode.git`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)

## Invariants

- Only inspect `shell` commands. Do not try to infer git use from other tools.
- Use the core `parseGitCommands`; do not add a second regex parser here.
- Read-only means the parser says read-only. Do not guess from the subcommand string.
- A destructive command requires both `git-workflow` and `safe-git`.
- The reminder uses `ctx.session.instructions.entry.put` once per session.
- Errors must name the command, the missing skill and the next action.
- This is a guardrail, not a security boundary; document shell indirection as a gap.

## Testing

```sh
pnpm test
pnpm build
opencode plugin list
opencode reload
```

`opencode plugin list` should report `raulmoracode.git` after a service restart.

## Change guidance

- Add parser cases in `packages/core/test/git-command.test.ts`.
- Add one plugin test per gate: read-only, mutating, destructive, `gh`, non-git.
- Keep the options documented in `README.md` and the root `CHANGELOG.md`.
