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
`packages/core` into the plugin; only `@opencode/plugin` stays external. Desktop GUI-only
packages export only `./gui-experimental` and are not bundled.

Desktop GUI parts export `./gui-experimental` pointing at the package-root
`plugin.toml` with `entry = "gui/init.ts"`. The Desktop runtime is not Node: avoid
`node:*` built-ins and `Intl` in the code the GUI imports, use semantic theme tokens and
Desktop services, declare required capabilities in `plugin.toml`, and keep the GUI part
self-contained in the package folder. Pure helpers live in `src/logic.ts` and are covered
by the existing tests. Shared pure helpers come from `packages/gui-shared/src/desktop.ts`
and are vendored into each consumer plugin's `src/desktop.ts` with
`pnpm sync:gui-shared`; edit the canonical file and never a generated copy.

After changing a server plugin's source, run `pnpm build` and `opencode reload`. Desktop
reloads changed GUI files on save or from Settings › Extensions › Plugins.

## Checks

Run the repository checks before opening a pull request:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm check:gui
pnpm check:manifests
pnpm check:release
pnpm build
```

`pnpm check` runs all seven. `pnpm check:manifests` validates every plugin manifest, its
`files` and entrypoints, Desktop `plugin.toml` files and the `.opencode/opencode.json`
plugin list. `pnpm check:desktop` is a separate native macOS smoke check, not part of
`pnpm check` or Linux CI: it requires OpenCode Desktop and loads each GUI plugin through
the app's `--plugin-index`, validating the plugin, contract and panel/slot entries. It
honors `OPENCODE_DESKTOP_BIN` and `OPENCODE_DESKTOP_TIMEOUT_MS`. `pnpm check:release`
validates published plugin versions and `repository` metadata. Biome uses the shared
`biome.json`; run `pnpm lint:fix` to apply safe fixes.

`pnpm check:tla` runs TLC on `specs/SkillGate.tla`, downloading the pinned TLA+ tools
v1.8.0 jar into `node_modules/.cache` and verifying its SHA-256 checksum first. It needs
Java 21 or newer on `PATH` (set `JAVA_BIN` to override, or `TLA2TOOLS_JAR` to use an
existing jar without downloading). Java is an optional local prerequisite, so
`pnpm check:tla` is not part of `pnpm check`; CI and the release workflow set up Temurin
Java 21 and run it as a separate step.

## Adding a plugin

1. Create `plugins/<name>/` with `package.json`, `tsconfig.json`, `README.md`,
   `AGENTS.md` and the source entrypoint for its part (`src/index.ts` for a server
   plugin, `gui/init.ts` plus `src/logic.ts` for a Desktop GUI-only package).
2. Point `exports["."]` at `dist/index.js` for a server plugin; the build produces it
   from `src/index.ts`. Desktop GUI-only packages export only `./gui-experimental`.
3. Give every published plugin a `repository` object with `type: "git"`, the repository
   URL and `directory: "plugins/<name>"` for npm provenance. Server plugins declare
   `@opencode/plugin` with `catalog:` as an optional `peerDependencies` entry (marked
   `optional: true` in `peerDependenciesMeta`) and as a `devDependencies` entry for
   typecheck and build; server plugins that use shared code add
   `@raulmoracode/opencode-core` as a workspace dev dependency.
4. Add the directory to `plugins` in `.opencode/opencode.json`. Keep `require` first and
   `doctor` after `policy` and `path`; add other server and Desktop GUI packages after
   `doctor` (see `.opencode/opencode.json` for the current order). Desktop
   sidebar-header buttons sort by their GUI slot `order` values (Terminal 20, VS Code 30,
   Links 40, Pull requests 48, Issues 49, Repository 50, in that order).
5. Run `pnpm install`, `pnpm build`, `pnpm check` and verify the plugin with
   `opencode plugin list`. A new plugin directory needs a service restart before the
   loader discovers it.

Keep one behavior per plugin. Do not import another plugin package; put shared server
code in `packages/core` and shared Desktop GUI helpers in `packages/gui-shared`.

A Desktop GUI-only package adds `plugin.toml` at the package root, `gui/init.ts` and
`"./gui-experimental": "./plugin.toml"` to `exports`, and includes `gui`, `plugin.toml`
and `src` (or `src/logic.ts` plus any generated `src/desktop.ts`) in `files`. It declares
no `@opencode/plugin` dependency. Its
`tsconfig.json` includes `gui` and the shared `types/desktop-gui.d.ts` so
`pnpm typecheck` checks GUI code under strict settings, and `pnpm check:gui` validates
the GUI bundle. Desktop discovers GUI plugins from the active
local project `opencode.json(c)` (they appear under Settings › Extensions › Plugins) and
contributes to the session side sidebar (`AddPanel` or the `session.panel.end` slot).
`plugins/desktop-sidebar` owns the combined info panel and the action packages
(`terminal`, `vscode`, `links`, `pull-requests`, `issues`, `repository`) own the direct
sidebar-header buttons, ordered by their GUI slot `order` values.

Desktop GUI actions run in the Desktop window through Desktop services and do not pass
through the server tool hooks (`require`, `policy`, `path`, `git`). Do not assume a GUI
action is gated by those hooks or rely on them to enforce it; those hooks guard model
tool calls, and the git gate is a guardrail, not a security boundary. On macOS, verify
loading with `pnpm check:desktop`, an automated plugin-index smoke check that requires
OpenCode Desktop; actual UI interaction may still need the Desktop app.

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

Each plugin is versioned and released independently. Published versions and tags are
immutable. The accountable release owner is `raulmoracode`.

### Pre-tag verification

Before tagging a plugin release, start from a clean, updated `main` whose exact commit
passed CI:

1. Update `CHANGELOG.md` and the affected plugin's version in
   `plugins/<name>/package.json` (and `plugin.toml` for a Desktop GUI plugin).
2. Run the local checks:

   ```sh
   git switch main
   git pull --ff-only
   pnpm install --frozen-lockfile
   pnpm check
   pnpm check:tla
   ```

   With Java 21+ available for `pnpm check:tla`. On macOS, also run
   `pnpm check:desktop` and smoke-test the Desktop UI: Sidebar panel sections
   (Context, Tokens, Skills, GitHub, PR cards) and the Terminal, VS Code, Links,
   Pull requests, Issues and Repository header buttons.
3. Verify the release metadata:
   `node scripts/check-release.mjs <name>-v<version>`.
4. Inspect the 13 package tarballs with
   `pnpm --filter @raulmoracode/opencode-<name> pack --pack-destination <tmp>` and confirm
   each contains `LICENSE`, `README.md` and the expected entrypoint files.
5. Dry-run the release workflow for one server plugin and one GUI plugin, for example:

   ```sh
   gh workflow run release.yml -f plugin=require -f dry_run=true
   gh workflow run release.yml -f plugin=links -f dry_run=true
   ```

   Confirm the verify job runs `pnpm check` and `pnpm check:tla`, the artifact uploads
   and extracts, and `publish --dry-run` succeeds without publishing to npm.

`pnpm check:desktop` is a separate native macOS smoke check with OpenCode Desktop, not
part of `pnpm check`, the release workflow or Linux CI. `pnpm check:tla` is run by CI and
the release workflow with Temurin Java 21; Java is an optional local prerequisite.

### Publishing

1. Tag the verified commit with an annotated tag named `<name>-v<version>` and push it:

   ```sh
   git tag -a require-v0.1.0 -m "require v0.1.0"
   git push origin require-v0.1.0
   ```
2. Publish one pilot plugin first (`require-v0.1.0`), watch the release workflow, check
   npm metadata and provenance, then install it in a clean temporary directory with the
   documented OpenCode configuration and skills catalog. Confirm `opencode plugin list`
   shows the expected plugin ID and the behavior works.
3. If the pilot fails, fix forward with a PR before continuing; never move tags or
   reuse a published version.
4. Tag and publish the remaining plugins on the same verified commit. For each tag, wait
   for the release workflow to succeed, verify `npm view`, and create the GitHub Release
   using the plugin's block from `CHANGELOG.md`.
5. Verify a clean install of all 13 packages, `opencode plugin list`, and on macOS the
   seven Desktop GUI plugins from a clean project.
6. Record the release in `docs/releases/<version>.md` through a docs PR: commit SHA,
   date, tags, versions, CI/release run URLs, npm integrity data, local check results and
   the rollback pointer.

The release workflow validates the tag and repository metadata, runs `pnpm check`
(lint, typecheck, tests, GUI check, manifest check, release check and build) plus
`pnpm check:tla` with Temurin Java 21, and publishes only that plugin to npm using the
`NPM_TOKEN` repository secret. The private `packages/core` is bundled into each server
plugin and is not published. A manual dispatch takes a plugin directory name, validated
by `scripts/check-release.mjs --plugin` (the plugin list lives only in
`.opencode/opencode.json` and `plugins/`); set `dry_run` to validate and pack without
publishing. Publishing uses npm provenance, so every published plugin declares its
`repository` metadata (`type`, `url` and `directory`).

### Rollback

Never rewrite history, move or delete a tag, force-push, or publish the same version
twice. If a published plugin has a defect:

1. Land the fix through a normal PR and bump only the affected plugin to the next patch
   version (`package.json`, plus `plugin.toml` for a Desktop GUI plugin), update
   `CHANGELOG.md`, tag `<plugin>-v<next-patch>` and publish through the release workflow.
2. Deprecate the bad version so consumers see the warning:

   ```sh
   npm deprecate @raulmoracode/opencode-<plugin>@<bad> "Known issue; use <good>"
   ```
3. Update the affected GitHub Release with a warning and a link to the fixed version.
4. If `NPM_TOKEN` compromise is suspected, revoke and rotate the token in npm, update
   the `NPM_TOKEN` GitHub secret, and audit recent release workflow runs.
5. `npm unpublish` is only an explicit owner decision, within npm's unpublish window,
   and must be recorded because it breaks existing lockfiles. It is never the routine
   rollback path.
6. Verify `npm view` shows the expected version, install in a clean directory, and
   confirm `opencode plugin list`; record the incident and the replacement version.

## Security

Do not open a public issue for a vulnerability. Follow [SECURITY.md](SECURITY.md).
