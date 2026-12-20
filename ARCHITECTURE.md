# Architecture

## Purpose

This repository hosts OpenCode plugins as independent packages in one pnpm
workspace. The goal is to keep each plugin small, testable and publishable without
copying shared tooling into every project that uses it.

## Repository layout

```text
.
├── .github/                       # CI, release and Dependabot configuration
├── .opencode/
│   └── opencode.json              # loads every plugin part and the skills catalogue
├── .editorconfig
├── .node-version
├── biome.json                     # formatter and linter
├── commitlint.config.mjs          # commit-msg validation
├── packages/
│   └── core/                      # shared runtime for the plugin suite
├── plugins/                       # one package per plugin (server, TUI and GUI)
├── scripts/
│   ├── build.mjs                  # esbuild plugin bundles
│   └── check-gui.mjs              # esbuild check for Desktop GUI entries
├── package.json                   # workspace scripts and shared dev tooling
├── pnpm-workspace.yaml            # workspace globs, catalog and release-age policy
├── tsconfig.base.json             # shared TypeScript compiler options
├── ARCHITECTURE.md
├── CONTRIBUTING.md
└── README.md
```

## Runtime model

OpenCode loads a plugin from a directory listed in `plugins` in `opencode.json`.
The directory must contain a `package.json` with a `name` and an `exports` field.
This repository uses the explicit path in `.opencode/opencode.json`:

```json
{
  "plugins": [
    "../plugins/require",
    "../plugins/policy",
    "../plugins/path",
    "../plugins/doctor",
    "../plugins/usage",
    "../plugins/git",
    "../plugins/context",
    "../plugins/tokens",
    "../plugins/vscode",
    "../plugins/links",
    "../plugins/repository",
    "../plugins/pull-requests",
    "../plugins/issues",
    "../plugins/skills",
    "../plugins/branch",
    "../plugins/desktop-sidebar"
  ]
}
```

The paths are relative to the config file, so `.opencode/opencode.json` resolves to the
`plugins/*` directories at the repository root. Keep `require` first: it owns the
prompt/context approval. Keep `doctor` after `policy` and `path` so it can read the
options they register during setup. The remaining server, TUI and GUI packages follow
`doctor` in this order: `usage`, `git`, `context`, `tokens`, `vscode`, `links`,
`repository`, `pull-requests`, `issues`, `skills`, `branch`, `desktop-sidebar`. TUI
sidebar blocks render in that package order; Desktop sidebar-header buttons sort by their
GUI slot `order` values (VS Code 30, Links 40, Pull requests 48, Issues 49, Repository
50). Each package can ship a server part, a TUI part, a GUI part or a combination; one
config entry loads every part it declares.

For each plugin with a server entrypoint, OpenCode:

1. Reads the package `exports` map and imports the `.` server entrypoint.
2. Imports the default export created by `Plugin.define`.
3. Calls `setup(ctx)` and lets the plugin register hooks, tools, commands or
   transforms.
4. Calls the cleanup function returned by `setup`, if any, when the plugin unloads.

Server plugins export `dist/index.js`. `scripts/build.mjs` builds them with esbuild from
`src/index.ts`, bundles `packages/core` into the output and leaves `@opencode/plugin`
external. OpenCode's local loader resolves relative source imports but not arbitrary
workspace packages, so the build step is what makes the shared core available at
runtime.

TUI plugins export `dist/tui.tsx` instead. They are TypeScript and Solid JSX copied from
`src/index.tsx` without bundling, because OpenCode supplies `solid-js`, `@opentui/core`
and `@opentui/solid` at runtime. A TUI plugin must be self-contained: a `packages/core`
import would reach the loader raw. `scripts/build.mjs` copies `src/index.tsx` to
`dist/tui.tsx` and the other source files beside it.

A TUI package also exports `"."` as a no-op server entrypoint (`src/index.ts`, bundled to
`dist/index.js`). OpenCode's plugin loader rejects a package with no server or GUI
entrypoint before it reads `./tui`, so a TUI-only manifest never loads.

The TUI loads the TUI parts of the plugins its server loads, so the same project config
entries serve both the server and the terminal sidebar. No per-project wrappers are
needed. The TUI part of a plugin must be self-contained because the build copies it
without bundling.

Desktop plugins export `"./gui-experimental"` pointing at `./plugin.toml` at the package
root, with `entry = "gui/init.ts"`. Desktop loads GUI plugins from the active local
project `opencode.json(c)` after approval, compiles the TypeScript entry directly and
reads no files outside the plugin folder. A GUI part therefore imports pure logic from
`../src/logic.ts`, which must stay free of Node built-ins and `Intl` (the Desktop plugin
runtime is not Node). Six packages export `"./gui-experimental"`: `vscode`, `links`,
`repository`, `pull-requests`, `issues` and `desktop-sidebar`. The pure logic lives in
each package's `src/logic.ts` and is unit tested in `test/logic.test.ts`; the GUI copy in
`desktop-sidebar` is kept self-contained because Desktop reads only the plugin folder.

The Desktop parts live in the session side sidebar. `plugins/desktop-sidebar` contributes
one `Sidebar` panel with Context usage, Session Tokens, Skills, GitHub details and cards
for the other open pull requests stacked together, and selects it automatically when the
sidebar opens so the info is visible without extra clicks. The current branch's PR is
shown in GitHub and omitted from the cards; clicking another card runs `gh pr checkout`
for that pull request so the current branch changes and the GitHub section refreshes for
it. VS Code, Links, Pull requests, Issues and Repository contribute direct action buttons
in `session.panel.end` (the sidebar header after the tabs), sorted by their GUI slot
`order` values (30, 40, 48, 49 and 50), so one click launches the action instead of
opening a nested panel or menu. Each `plugin.toml` declares only the capabilities it
needs (`process` for VS Code, repository, pull requests, issues and the sidebar; none for
links).

Editing a loaded plugin's source requires `pnpm build` and `opencode reload` for the
server/TUI parts. Desktop reloads GUI source on save or from Settings › Extensions ›
Plugins. Adding or removing a plugin directory requires a service restart.

Plugins run inside the OpenCode server or the Desktop window, as the part dictates. They
can use `ctx` to read skills, sessions, tools and configuration, but the server parts do
not receive the HTTP server or the terminal UI; Desktop parts use the Rune UI API and
services instead.

## Plugin responsibilities

Each plugin owns one behavior and stays independent from the others:

- It must not import another plugin package.
- Put code shared by two or more plugins in `packages/core`; do not duplicate it across
  plugins.
- It must not require secrets at load time. Read credentials only when an action needs
  them and keep them out of logs, prompts and errors.
- It must be cheap to load. Do network or filesystem work inside a hook or an explicit
  action, not in `setup`, unless the behavior needs it at startup.
- A TUI plugin must scope its sidebar contribution to the project that loaded it. The TUI
  keeps the registration for the lifetime of the process, so rendering without a location
  check shows the widget in sessions from other projects.
- A Desktop GUI part must stay self-contained in `gui/` (plus pure helpers in
  `src/logic.ts`), avoid Node built-ins and `Intl`, use semantic theme tokens, and declare
  every privileged capability in `plugin.toml`. It must not log prompts, paths,
  credentials or file content.

## require

`plugins/require` enforces the `raulmoracode-mode` skill:

- The `prompt` hook prefixes every prompt with `@raulmoracode-mode` unless the prompt
  already selects the skill.
- The `context` hook injects the skill content into child sessions that bypass the
  prompt hook.
- The `execute.before` tool hook rejects `write`, `edit`, `apply_patch`, `subagent` and
  `task` calls until the session has loaded the skill.
- Approval and loaded-skill state live in the core session store, per session ID.

The skill itself must be available from the configured skills catalog. This repository
uses `https://raulmoracode.github.io/raulmoracode-skills/`.

## policy

`plugins/policy` enforces the orchestrator composition:

- one orchestrator skill per session;
- the `max-depth` from the orchestrator composition (default `1`), with a `maxDepth`
  option override; a subagent is rejected when its child would exceed that depth;
- the `support-limit` budget, warning by default and blocking in `mode: "block"`.

It reads composition metadata through `SkillCatalog`, records successful skill loads in
`execute.after`, and treats the first non-orchestrator skill as the primary skill.

## path

`plugins/path` maps globs to required skills. It checks `write`, `edit` and `apply_patch`,
uses the first matching rule, warns by default and blocks in `mode: "block"`. A rule that
references an unknown skill warns and allows the write so a bad configuration cannot trap
the session. Shell commands and read-only tools are not gated.

## doctor

`plugins/doctor` registers `/doctor`, an offline validation command. It checks duplicate
skill IDs, missing content, malformed composition blocks, required skills and path rules,
then reports the active plugins and policy mode. It reads the options registered by the
other plugins in `packages/core`; load it after `policy` and `path` so those options exist.

## usage

`plugins/usage` keeps a local usage log in `ctx.storage` and registers `/usage`. It records
prompt-selected skills, successful `skill` tool calls and tool errors, deduplicates skill
events per session and trims the log by retention and size. It never records prompt text,
file content or credentials.

## git

`plugins/git` adds a persistent session instruction and gates `shell` commands. Read-only
git is allowed by default; mutating git and `gh` commands require `git-workflow`; destructive
commands also require `git-safe`. The parser lives in `packages/core` and handles `git -C`,
chained commands and common `gh` namespaces. It is a guardrail, not a security boundary.

## context

`plugins/context` is a TUI plugin. It appends a context-usage block to the sidebar:

- a 24-cell bar and the percentage used;
- consumed tokens, model context window and session cost.

It reads the latest assistant message with token data and the active model metadata. The
view lives in `src/index.tsx`; the calculations live in `src/logic.ts` and are unit
tested. It does not use `packages/core`.

## tokens

`plugins/tokens` is a TUI plugin. It appends a collapsible session token summary to the
sidebar: total tokens and cost, plus per-model rows when expanded. It uses the upstream
session-tokens formula (`input + output + reasoning + cache.write`), deduplicates
messages by id and persists the open state in `context.storage.store`.

## vscode

`plugins/vscode` is a TUI plugin. It appends one clickable line to the sidebar that opens
the session folder in Visual Studio Code on macOS. It prefers the `code` CLI and falls
back to `open -a "Visual Studio Code"`. Path resolution and the launch plan are pure
functions in `src/logic.ts`; the plugin never builds a shell string.

## links

`plugins/links` is a TUI plugin. It renders a configurable column of external-link
buttons. `options.links` is a list of `{ label, icon?, url }` entries; only absolute
`http:` and `https:` URLs without credentials are accepted, invalid entries and duplicate
URLs are dropped, and at most ten links render. Without the option it keeps the three
default buttons: the skills catalogue, the OpenCode console and the GitHub profile. The
whole column is one slot claim with a per-link busy guard. Its Desktop GUI part adds one
direct action button per configured link to `session.panel.end`; it uses
`System.OpenExternal` and needs no process capability.

## repository

`plugins/repository` is a TUI plugin. It appends one clickable button that opens the
repository of the project containing the current session. It resolves the session
directory, reads `git remote get-url origin`, normalizes SSH, `git://` and HTTPS remotes to
a web URL, and falls back to `gh repo view --json url`. The parser strips credentials,
`.git` suffixes and trailing slashes, and is unit tested in `src/logic.ts`.

## skills

`plugins/skills` is a TUI plugin. It appends the skills activated for the current chat
turn to the sidebar. It seeds from the latest user message and skill message entries
(including completed `skill` tool calls), follows `session.skill.activated` live, rebuilds
the list when the latest user message changes, shows it only while the session is running,
and hides `raulmoracode-mode` unless `showOrchestrator` is set. It also supports an `ignore`
option. The reducer lives in `src/logic.ts` and is unit tested.

## branch

`plugins/branch` is a TUI plugin. It appends the current branch plus PR and issue links
to the sidebar. The branch comes from the VCS store; the issue number is parsed from
`<prefix>/<number>-<slug>` and the PR is resolved with `gh pr list --head`. It degrades
to dimmed icons when the repository, the PR or the tools are unavailable.

## desktop-sidebar

`plugins/desktop-sidebar` is a GUI-only package (`./gui-experimental`, contract `1.22`)
that contributes one `Sidebar` panel to the Desktop session side sidebar. It stacks
Context usage, Session Tokens, Skills and GitHub info in one scrollable panel and selects
it automatically on a closed→open transition of the side region. Below the GitHub section
it lists the repository's other open pull requests as simple title cards, hiding the
current branch's PR; clicking a card runs `gh pr checkout <number>` to switch to that
pull request's branch, then refreshes the branch and GitHub data so the existing GitHub
section shows that branch's PR details. It
uses `Sessions`, `Models`, `Server.Resource`, `Process.RunAsync` and `System.OpenExternal`,
declares the `process` capability, and shares pure helpers in `src/logic.ts` covered by
tests. Context, tokens, skills and branch stay as TUI-only packages; the feature areas
share the existing TUI pure-logic rules while the GUI copy is kept self-contained for the
Desktop plugin folder.

## Packages and dependencies

- Every directory under `plugins/` is a workspace package.
- `pnpm-workspace.yaml` defines a catalog for shared versions. Plugins reference the
  catalog with `catalog:` instead of repeating ranges.
- `minimumReleaseAge: 1440` delays newly published versions by one day as a supply-chain
  safeguard.
- TypeScript and Node types are root development dependencies. Server and TUI plugins
  declare the OpenCode plugin SDK because it is part of that package's public surface;
  OpenCode provides the runtime copy. TUI plugins also declare `@opentui/core`,
  `@opentui/solid` and `solid-js` as catalog `peerDependencies` and `devDependencies`,
  because OpenCode supplies them at runtime and the typecheck needs them locally.
  Desktop GUI-only packages rely on the Desktop runtime and declare no SDK dependency.
- The root package stays private. Plugin packages can be published independently.

## Shared core

`packages/core` owns the state and parsers that more than one plugin needs:

- Per-session loaded skills, approval flags and plugin flags.
- A cached skill catalog and the `## Composition` parser.
- Glob matching and tool input normalization.
- Git and GitHub command classification.
- A plugin option registry and a mock context for tests.

Server plugins that use shared code depend on `@raulmoracode/opencode-core` as a workspace
dev dependency. The core is private and bundled into each server plugin at build time, so
published plugins do not carry a separate runtime dependency on it. The dependency
direction is always plugins -> core; the core never imports a plugin.

## Tooling

Biome is the formatter and linter. `pnpm lint` checks the repository, `pnpm lint:fix`
applies safe fixes and `pnpm format` rewrites formatting. `pnpm typecheck` checks the
workspace, `pnpm test` runs the Vitest suite, `pnpm check:gui` bundles every
`plugins/*/gui/init.ts` with esbuild for the browser without writing output, and
`pnpm build` bundles the plugins. `pnpm check` runs all five.

`.node-version` pins the Node version used locally and in CI. `.editorconfig` and
`.vscode/settings.json` keep editors aligned with the same rules.

Husky runs commitlint on the `commit-msg` hook. The configuration is
`commitlint.config.mjs`; it accepts the 16 workflow prefixes and limits the header to 100
characters.

## Adding a plugin

1. Create `plugins/<name>/` with the package layout described in the README.
2. Add a `README.md` and an `AGENTS.md` that explain the plugin's behavior, entrypoint and
   invariants.
3. Add the directory to `.opencode/opencode.json`: keep `require` first, keep `doctor`
   after `policy` and `path`, and place the new server, TUI or GUI package after `doctor`.
   The config entry loads the server, TUI and GUI parts of the package in that order. For
   a Desktop GUI part, add `plugin.toml` at the package root, `gui/init.ts` and the
   `./gui-experimental` export.
4. Add a typecheck script, install, build and run `pnpm check`.
5. Open an issue, branch and pull request through `git-workflow`.

## CI/CD

CI runs `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`,
`pnpm check:gui` and `pnpm build` on every pull request and on `main`. The workflow is
`.github/workflows/ci.yml`.

Releases are tag-driven. A `v*` tag or a manual dispatch runs `pnpm check` (including the
GUI check and build) and publishes the public plugin packages to npm with provenance. The
private `packages/core` is bundled into each plugin and is not published. Publishing
requires the `NPM_TOKEN` repository secret. The workflow is
`.github/workflows/release.yml`.

Dependabot checks npm dependencies and GitHub Actions weekly. It groups npm minor and
patch updates into one pull request and keeps npm major updates separate; GitHub Actions
updates are opened individually.

## Decisions

### Turborepo is deferred

A pnpm workspace with recursive scripts is still enough for a small set of plugin
packages with a fast typecheck, test and esbuild step. Turborepo earns its complexity when
packages have expensive build or test tasks and the CI cache saves real time. Revisit when
the check job becomes the bottleneck.

### Shared runtime is now justified

The plugin suite has several consumers for session state, skill metadata and tool input
parsing. Keeping that logic in each plugin would desynchronize state and produce
conflicting gates, so `packages/core` is now the shared runtime. Keep its API small; add a
helper only when at least two plugins need it.

### Manual changelog

`CHANGELOG.md` follows Keep a Changelog and is updated by hand. Changesets are a better fit
once several packages are published on independent release cycles.
