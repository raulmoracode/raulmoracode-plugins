# AGENTS.md

## Project

This repository is a pnpm workspace of OpenCode plugins. Each directory under `plugins/`
is an independent package with its own `package.json`, `README.md`, `AGENTS.md` and
`src/index.ts`.

Read [ARCHITECTURE.md](ARCHITECTURE.md) before changing the workspace layout or the plugin
loading model. Read [CONTRIBUTING.md](CONTRIBUTING.md) before preparing a change.

## Rules

- Every committed change goes through issue, branch and pull request. Use the
  `git-workflow` flow and never commit directly to `main`.
- Run `pnpm typecheck` before opening a pull request. If a check cannot run, say so.
- Use pnpm. Do not run npm or yarn installs in this repository.
- Keep plugin packages independent. Do not import one plugin from another.
- Do not add secrets, tokens, customer data or internal hostnames to code, docs, prompts or
  tests.
- Prefer the existing conventions over new abstractions. A shared runtime package is
  justified only when a second plugin needs it.
- Update `CHANGELOG.md` for user-visible changes.
- Update the plugin's `AGENTS.md` when its behavior, entrypoint or invariants change.

## Checks

```sh
pnpm install --frozen-lockfile
pnpm typecheck
```

`opencode plugin list` should show the local plugin after a change. Use
`opencode reload` or `/reload` to reload the server.
