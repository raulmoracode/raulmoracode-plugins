# AGENTS.md

## Project

This repository is a pnpm workspace of OpenCode plugins. Each directory under `plugins/`
is an independent package with its own `package.json`, `README.md`, `AGENTS.md` and its
source entrypoints (`src/index.ts` and/or `gui/init.ts`). Shared runtime code lives in
`packages/core`.

Read [ARCHITECTURE.md](ARCHITECTURE.md) before changing the workspace layout or the plugin
loading model. Read [CONTRIBUTING.md](CONTRIBUTING.md) before preparing a change.

## Rules

- Every committed change goes through issue, branch and pull request. Use the
  `git-workflow` flow and never commit directly to `main`.
- Route plugin code changes through `raulmoracode-mode` and apply the relevant catalog
  skills: load `code` for every implementation change, use `tla-plus` for concurrent or
  stateful designs where a formal check is warranted, and use `git-workflow` for the
  issue, branch and pull request flow. Record the checks that actually ran in the pull
  request.
- Run `pnpm check` before opening a pull request. If a check cannot run, say so.
- Use pnpm. Do not run npm or yarn installs in this repository.
- Keep plugin packages independent. Do not import one plugin from another.
- Put shared dependency versions in the `catalog` section of `pnpm-workspace.yaml`, not in
  individual package manifests.
- Do not bypass `minimumReleaseAge`. Add an exclusion only with a concrete reason.
- Do not add secrets, tokens, customer data or internal hostnames to code, docs, prompts or
  tests.
- Commit messages are validated by commitlint. Use one of the 16 workflow prefixes and keep
  the header at most 100 characters.
- Put shared server runtime code in `packages/core`; put shared Desktop GUI pure helpers
  in `packages/gui-shared` and vendor them with `pnpm sync:gui-shared`. Do not duplicate
  helpers across plugins or edit generated `src/desktop.ts` copies by hand.
- Update `CHANGELOG.md` for user-visible changes.
- Update the plugin's `AGENTS.md` when its behavior, entrypoint or invariants change.

## Checks

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` runs lint, typecheck, tests, the Desktop GUI bundle check, manifest
validation, release metadata validation and the plugin build. `pnpm check:tla` runs TLC
on `specs/SkillGate.tla` with the pinned, checksum-verified TLA+ tools v1.8.0 jar; it
requires Java 21+ (set `JAVA_BIN` to override or `TLA2TOOLS_JAR` for an existing jar) and
is not part of `pnpm check`, but CI and the release workflow run it as a separate step
after setting up Java 21.
`pnpm check:desktop` is a separate native macOS plugin-index smoke check that requires
OpenCode Desktop; it is not part of `pnpm check` or Linux CI. `opencode plugin list`
should show all configured plugins. Editing a loaded server plugin needs `pnpm build` and
`opencode reload`; Desktop reloads GUI source on save or from Settings › Extensions ›
Plugins. Adding a new plugin directory needs a service restart.
