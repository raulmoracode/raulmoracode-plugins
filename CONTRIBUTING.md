# Contributing

## Setup

Requirements:

- Node.js from `.node-version`
- pnpm 12 or newer

```sh
pnpm install
pnpm check
```

OpenCode loads the local plugins through `.opencode/opencode.json`. Server plugins export
`dist/index.js`, which `scripts/build.mjs` produces with esbuild. The build bundles
`packages/core` into the plugin; only `@opencode/plugin` stays external. GUI-only packages
such as `desktop-sidebar` export only `./gui-experimental`.

TUI plugins export `dist/tui.tsx` and also `dist/index.js` as a no-op server entrypoint.
The UI source is copied without bundling, so the plugin must be self-contained and must not
import `packages/core`. A package that only exports `./tui` is rejected by the loader.
Their TUI parts load from the package entries in `.opencode/opencode.json`; no per-project
wrappers are needed.

Desktop GUI parts export `./gui-experimental` pointing at the package-root
`plugin.toml` with `entry = "gui/init.ts"`. The Desktop runtime is not Node: avoid
`node:*` built-ins and `Intl` in the code the GUI imports, use semantic theme tokens and
Desktop services, declare required capabilities in `plugin.toml`, and keep the GUI part
self-contained in the package folder. The pure helpers in `src/logic.ts` are shared with
the TUI part when there is one and covered by the existing tests.

After changing a server or TUI source, run `pnpm build` and `opencode reload` (or `/reload`
in the TUI). Desktop reloads changed GUI files on save or from Settings › Extensions ›
Plugins.

## Checks

Run the repository checks before opening a pull request:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm check:gui
pnpm build
```

`pnpm check` runs all five. Biome uses the shared `biome.json`; run `pnpm lint:fix` to
apply safe fixes.

## Adding a plugin

1. Create `plugins/<name>/` with `package.json`, `tsconfig.json`, `README.md`,
   `AGENTS.md` and the source entrypoint for its parts (`src/index.ts` for a server
   plugin, `src/index.tsx` for a TUI plugin, `gui/init.ts` plus `src/logic.ts` for a
   GUI-only package).
2. Point `exports["."]` at `dist/index.js` for a server or TUI plugin; the build produces
   it from `src/index.ts`. GUI-only packages export only `./gui-experimental`.
3. Server and TUI plugins declare `@opencode/plugin` with `catalog:`; server plugins that
   use shared code add `@raulmoracode/opencode-core` as a workspace dev dependency.
4. Add the directory to `plugins` in `.opencode/opencode.json`. Keep `require` first and
   `doctor` after `policy` and `path`; add other server, TUI and Desktop GUI packages after
   `doctor` (see `.opencode/opencode.json` for the current order). The TUI sidebar blocks
   follow that package order; Desktop sidebar-header buttons sort by their GUI slot
   `order` values (VS Code 30, Links 40, Pull requests 48, Issues 49, Repository 50, in
   that order).
5. Run `pnpm install`, `pnpm build`, `pnpm check` and verify the plugin with
   `opencode plugin list`. A new plugin directory needs a service restart before the
   loader discovers it.

Keep one behavior per plugin. Do not import another plugin package; put shared code in
`packages/core`.

A TUI plugin uses `src/index.tsx`, exports `{ "./tui": "./dist/tui.tsx" }`, and is copied
instead of bundled. It must not import `packages/core`. Declare `@opentui/core`,
`@opentui/solid` and `solid-js` as catalog `peerDependencies` and catalog
`devDependencies` so the published package declares its host requirements and the
typecheck resolves.

A Desktop GUI part adds `plugin.toml` at the package root, `gui/init.ts` and
`"./gui-experimental": "./plugin.toml"` to `exports`, and includes `gui`, `plugin.toml`
and `src/logic.ts` in `files`. Desktop discovers GUI plugins from the active local
project `opencode.json(c)` (they appear under Settings › Extensions › Plugins) and
contributes to the session side sidebar (`AddPanel` or the `session.panel.end` slot).
`plugins/desktop-sidebar` owns the combined info panel and the action packages
(`vscode`, `links`, `pull-requests`, `issues`, `repository`) own the direct sidebar-header
buttons, ordered by their GUI slot `order` values. Verify loading with
`opencode-desktop --plugin-dir <folder> --plugin-index` and
the Desktop app. Without `opencode-desktop` on `PATH`, run
`/Applications/OpenCode.app/Contents/MacOS/OpenCode`.

## Commits

Use Conventional Commits and one of the workflow prefixes:

```text
feat, fix, hotfix, bugfix, chore, refactor, docs, test, style, perf, build, ci,
revert, release, spike, experiment
```

Examples:

```text
feat: add the skill-policy plugin
fix: keep the session approval across prompts
docs: explain how to add a plugin
```

Husky runs commitlint on the `commit-msg` hook. A commit whose type is outside the list,
whose header exceeds 100 characters or whose format is invalid is rejected before it is
created.

## Pull requests

- Every change goes through an issue, a branch and a pull request. Do not commit directly
  to `main`.
- Name the branch `<prefix>/<issue-number>-<slug>`.
- Use `Closes #N` in the pull request body.
- Include what changed, why, the checks you ran, and any known limitation.
- Keep the pull request focused on one change. Do not mix formatting sweeps, dependency
  bumps and behavior changes.

The project follows the raulmoracode `git-workflow` flow. If a stage cannot run, stop and
report it instead of skipping it silently.

## Releases

Releases are driven by a `v*` tag. Before tagging:

1. Update `CHANGELOG.md` and the affected package versions.
2. Run `pnpm check`.
3. Tag the merge commit and push the tag.
4. The release workflow runs `pnpm check` (lint, typecheck, tests, GUI check and build)
   and publishes the public plugin packages to npm using the `NPM_TOKEN` repository
   secret. The private `packages/core` is bundled into each plugin and is not published.

Do not tag a commit that has not passed CI. A manual dispatch of the release workflow is
available for a deliberate re-run, but it publishes the current package versions.

## Security

Do not open a public issue for a vulnerability. Follow [SECURITY.md](SECURITY.md).
