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
│   └── opencode.json              # loads every plugin and the skills catalogue
├── .editorconfig
├── .node-version
├── biome.json                     # formatter and linter
├── commitlint.config.mjs          # commit-msg validation
├── docs/adr/                      # architecture decision records and template
├── packages/
│   ├── core/                      # shared runtime for the plugin suite
│   └── gui-shared/                # canonical helpers vendored into Desktop GUI plugins
├── plugins/                       # one package per plugin (server and Desktop GUI)
├── scripts/
│   ├── build.mjs                  # esbuild plugin bundles
│   ├── check-gui.mjs              # esbuild check for Desktop GUI entries
│   ├── check-manifests.mjs        # plugin manifest and config consistency check
│   ├── check-release.mjs          # release metadata, tag and published version guard
│   ├── check-tla.mjs              # pinned TLC model check for specs/SkillGate.tla
│   └── sync-gui-shared.mjs        # syncs canonical GUI helpers into self-contained plugins
├── specs/                         # formal TLA+ models and TLC configuration
├── package.json                   # workspace scripts and shared dev tooling
├── pnpm-workspace.yaml            # workspace globs, catalog and release-age policy
├── tsconfig.base.json             # shared TypeScript compiler options
├── types/
│   └── desktop-gui.d.ts           # ambient Desktop GUI runtime declarations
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
    "../plugins/terminal",
    "../plugins/vscode",
    "../plugins/links",
    "../plugins/pull-requests",
    "../plugins/issues",
    "../plugins/repository",
    "../plugins/desktop-sidebar"
  ]
}
```

The paths are relative to the config file, so `.opencode/opencode.json` resolves to the
`plugins/*` directories at the repository root. Keep `require` first: it owns the
prompt/context approval. Keep `doctor` after `policy` and `path` so it can read the
options they register during setup. The remaining server and Desktop GUI packages follow
`doctor` in this order: `usage`, `git`, `terminal`, `vscode`, `links`, `pull-requests`,
`issues`, `repository`, `desktop-sidebar`. Desktop sidebar-header buttons sort by their
GUI slot `order` values (Terminal 20, VS Code 30, Links 40, Pull requests 48, Issues 49,
Repository 50). Each package ships either a server part or a Desktop GUI part; one config
entry loads the part it declares.

For each server plugin, OpenCode:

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

Desktop plugins export `"./gui-experimental"` pointing at `./plugin.toml` at the package
root, with `entry = "gui/init.ts"`. Desktop loads GUI plugins from the active local
project `opencode.json(c)` after approval, compiles the TypeScript entry directly and
reads no files outside the plugin folder. A GUI part therefore imports pure logic from
`../src/logic.ts`, which must stay free of Node built-ins and `Intl` (the Desktop plugin
runtime is not Node). Seven packages export `"./gui-experimental"`: `terminal`, `vscode`,
`links`, `pull-requests`, `issues`, `repository` and `desktop-sidebar`. Pure logic lives in
`src/logic.ts` (unit tested in `test/logic.test.ts`); `desktop-sidebar` splits its helpers
into section modules under `src/` re-exported through `src/logic.ts` and tested per
section. Seven GUI packages (`terminal`, `vscode`, `pull-requests`, `issues`,
`repository`, `desktop-sidebar` and `links`) import a generated `src/desktop.ts` barrel
and generated `src/desktop/*.ts` helper modules copied from
`packages/gui-shared/src/desktop.ts` and `packages/gui-shared/src/desktop/*.ts` for shared
pure helpers such as remote parsing, the timeout budget, action-slot registration and
external-open safety; `pnpm sync:gui-shared` generates the copies and `pnpm check:gui`
fails when one is out of date. Keeping committed
copies inside each plugin folder preserves the
Desktop self-containment rule; never edit a generated copy by hand. The GUI code stays
self-contained in its plugin folder because Desktop reads only that folder.

The Desktop parts live in the session side sidebar. `plugins/desktop-sidebar` contributes
one `Sidebar` panel with Context usage, Session Tokens, Skills, GitHub details and cards
for the other open pull requests stacked together, and selects it automatically when the
sidebar opens so the info is visible without extra clicks. The current branch's PR is
shown in GitHub and omitted from the cards; clicking another card runs `gh pr checkout`
for that pull request so the current branch changes and the GitHub section refreshes for
it. Terminal, VS Code, Links, Pull requests, Issues and Repository contribute direct
action buttons in `session.panel.end` (the sidebar header after the tabs), sorted by their
GUI slot `order` values (20, 30, 40, 48, 49 and 50), so one click launches the action
instead of opening a nested panel or menu. Each `plugin.toml` declares only the
capabilities it needs (`process` for Terminal, VS Code, repository, pull requests, issues
and the sidebar; none for links).

Editing a loaded plugin's source requires `pnpm build` and `opencode reload` for server
parts. Desktop reloads GUI source on save or from Settings › Extensions › Plugins. Adding
or removing a plugin directory requires a service restart.

Plugins run inside the OpenCode server or the Desktop window, according to their part.
They can use `ctx` to read skills, sessions, tools and configuration, but server parts do
not receive the HTTP server or the Desktop UI; Desktop parts use the Rune UI API and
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
- A Desktop GUI part must stay self-contained in `gui/` (plus pure helpers in
  `src/logic.ts`), avoid Node built-ins and `Intl`, use semantic theme tokens, and declare
  every privileged capability in `plugin.toml`. It must not log prompts, paths,
  credentials or file content.

### Desktop GUI actions and server tool gates

Server plugins (`require`, `policy`, `path`, `doctor`, `usage`, `git`) run in the OpenCode
server and enforce hooks on model tool calls. Desktop GUI actions run in the Desktop
window through services such as `Process.RunAsync` and `System.OpenExternal` and do not
pass through those server tool hooks. For example, the `gh pr checkout <number>` card
action in `plugins/desktop-sidebar` bypasses the `require`, `policy`, `path` and `git`
gates. This is by design: those gates guard model tool calls, not human-initiated Desktop
UI actions, and the git gate is a guardrail, not a security boundary. Do not assume a
Desktop GUI action is gated by a server hook or rely on those hooks to enforce it.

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
uses `https://raulmoracode.github.io/raulmoracode-skills/`. If the catalog cannot resolve
the `raulmoracode-mode` content, `require` fails closed for mutating file tools and
`subagent`/`task` launches, injects a fallback warning into context, and records no
approval.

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
reports discarded invalid options and recorded advisory failures as `[warn]` diagnostics for
its location, then reports the active plugins and policy mode. It reads the options and
diagnostics registered by the other server plugins in `packages/core`; load it after
`policy` and `path` so those options exist. Desktop GUI-only plugins run in the Desktop
process outside `/doctor` and surface discarded option entries in a warning toast instead.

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

## terminal

`plugins/terminal` is a Desktop GUI-only plugin. It contributes a direct terminal icon
button (`icons/terminal.svg`) to the Desktop session sidebar header (`session.panel.end`),
in slot order 20, immediately to the left of the VS Code button. Clicking it focuses an
existing iTerm2 session whose current working directory and git branch match the session
folder and current branch, reuses the startup window when iTerm2 was not running, and
opens a new iTerm2 window (default profile, setting a branch session variable and then
`cd <quoted path>`) when no matching branch session exists, with
AppleScript via `osascript`, falling back to macOS Terminal with `open -a Terminal
<path>` when the iTerm2 command returns non-ok, through `Process.RunAsync` with a
10-second total timeout budget shared across both launch attempts; non-git or detached
folders keep folder-only matching, and untagged sessions do not match a known branch. It
shows a generic error toast when the folder is missing or both launches fail. It declares
the `process` capability and holds a per-session, per-directory busy guard while launching.
Target path resolution, launch arguments and fallback ordering, button labels and error
formatting are pure functions in `src/logic.ts`, unit tested in `test/logic.test.ts`.

## vscode

`plugins/vscode` is a Desktop GUI-only plugin. It contributes a direct VS Code icon button
(`icons/vscode.svg`) to the Desktop session sidebar header (`session.panel.end`), so one
click opens the session folder in Visual Studio Code on macOS. It prefers the `code` CLI
through `Process.RunAsync` and falls back to `open -a "Visual Studio Code" <path>` when
the CLI is missing or returns a non-ok result; a rejected `Process.RunAsync` call is
reported as an error toast instead of trying the fallback. It shows an error toast when
the folder cannot be resolved or both launches fail. It declares the `process` capability.
Target path resolution and error formatting are pure functions in `src/logic.ts`, unit
tested in `test/logic.test.ts`.

## links

`plugins/links` is a Desktop GUI-only plugin. It contributes one direct icon button per
configured link to the Desktop session sidebar header (`session.panel.end`) and opens
each URL with `System.OpenExternal`. `options.links` is a list of `{ label, url }`
entries; only absolute `http:` and `https:` URLs without credentials are accepted,
invalid entries and duplicate URLs are dropped, and at most ten links render. Without the
option it keeps the three default buttons: the skills catalogue, the OpenCode console and
the GitHub profile. An explicit empty array hides the buttons. The default links use the
local `icons/book.svg`, `icons/opencode.svg` and `icons/person.svg` marks; other links
use `arrow-up-right`. It declares no capabilities. Normalization, defaults and URL
validation are pure functions in `src/logic.ts`, unit tested in `test/logic.test.ts`.

## repository

`plugins/repository` is a Desktop GUI-only plugin. It contributes a direct repository
icon button to the Desktop session sidebar header (`session.panel.end`). Clicking it
resolves the session folder's repository from `git remote get-url origin`, falling back
to `gh repo view --json url`, then opens the normalized web URL with
`System.OpenExternal`. The remote parser converts SSH, `ssh://`, `git://` and HTTPS
remotes to `https://host/owner/repo`, strips credentials, `.git` suffixes and trailing
slashes, and rejects non-web and invalid remotes. It shows a toast when no web remote is
found or the launch fails, and declares the `process` capability. Remote parsing, the
`gh` fallback and error formatting are pure functions in `src/logic.ts`, unit tested in
`test/logic.test.ts`.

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
declares the `process` capability, and shares pure helpers split by section under `src/`
(barrel `src/logic.ts`) covered by tests. Its GUI code stays self-contained for the
Desktop plugin folder. The package stays one plugin while organizing its internals into
section modules (`usage`, `skills`, `github` and `pull-requests`) for both pure helpers
and GUI code.

## Packages and dependencies

- Every directory under `plugins/` is a workspace package.
- `pnpm-workspace.yaml` defines a catalog for shared versions. Plugins reference the
  catalog with `catalog:` instead of repeating ranges.
- `minimumReleaseAge: 1440` delays newly published versions by one day as a supply-chain
  safeguard.
- TypeScript and Node types are root development dependencies. Server plugins declare
  the OpenCode plugin SDK (`@opencode/plugin`) as an optional peer dependency, with a
  matching dev dependency for typecheck and build; OpenCode provides the runtime copy,
  and the optional peer keeps npm/pnpm from installing the SDK tree for consumers.
  `packages/core` declares the same shape because it imports SDK types. Desktop GUI-only
  packages rely on the Desktop runtime and declare no SDK dependency.
- `packages/gui-shared` is a private canonical source for pure Desktop GUI helpers that
  self-contained plugin folders cannot import from a shared package at runtime, including
  remote parsing, timeout budgets, shared repository/launch action slots and safe
  external-open handling. `scripts/sync-gui-shared.mjs` writes the generated
  `src/desktop.ts` barrel and `src/desktop/*.ts` module copies and `pnpm check:gui`
  rejects drift.
- The root package stays private. Plugin packages are versioned and published
  independently, and every published plugin declares `repository` metadata (`type`, the
  repository URL and its `plugins/<name>` directory) so npm provenance binds the package
  to this repository. `scripts/check-release.mjs` enforces that metadata.

## Shared core

`packages/core` owns the state and parsers that more than one plugin needs:

- Per-session loaded skills, approval flags and plugin flags.
- A cached skill catalog and the `## Composition` parser.
- Glob matching and tool input normalization.
- Git and GitHub command classification.
- A plugin option registry, a bounded credential-redacted diagnostics registry scoped by
  `locationScope(ctx)` for `/doctor`, and a mock context for tests.

OpenCode can host several location runtimes (projects or workspaces) in one server
process, and every plugin bundle shares the core runtime on `globalThis`. Per-location
state such as the plugin option and diagnostic registries is keyed by the plugin
instance's `ctx.location` (project ID, workspace ID and directory), while per-session state
is keyed by the globally unique session ID because a plugin instance can receive events
for sessions outside its own location. Diagnostics and discarded option warnings are
non-blocking: plugins keep their documented fail-open behavior and `/doctor` reports the
recorded entries for its own location as `[warn]` lines.

Server plugins that use shared code depend on `@raulmoracode/opencode-core` as a workspace
dev dependency. The core is private and bundled into each server plugin at build time, so
published plugins do not carry a separate runtime dependency on it. The dependency
direction is always plugins -> core; the core never imports a plugin.

## Tooling

Biome is the formatter and linter. `pnpm lint` checks the repository, `pnpm lint:fix`
applies safe fixes and `pnpm format` rewrites formatting. `pnpm typecheck` checks the
workspace including `plugins/*/gui` against `types/desktop-gui.d.ts`, `pnpm test` runs
the Vitest suite, `pnpm check:gui` bundles every `plugins/*/gui/init.ts` with esbuild
for the browser without writing output and verifies the generated GUI shared helpers are
synced from `packages/gui-shared/src/desktop.ts` and
`packages/gui-shared/src/desktop/*.ts`, `pnpm check:manifests` validates plugin
manifests, entrypoints, `files`, Desktop `plugin.toml` files, unique plugin ids and the
`.opencode/opencode.json` plugin list, `pnpm check:release` validates published plugin
versions and `repository` metadata, and `pnpm build` bundles the plugins. `pnpm check`
runs all seven. `pnpm check:tla` runs TLC on `specs/SkillGate.tla` after downloading the
pinned TLA+ tools v1.8.0 jar into `node_modules/.cache` and verifying its SHA-256
checksum; it accepts `JAVA_BIN` (Java 21+) and `TLA2TOOLS_JAR` overrides and is not part
of `pnpm check` because Java is an optional local prerequisite, but CI and the release
workflow run it as a separate step after setting up Java 21.
`node scripts/check-release.mjs [<plugin>-v<semver> | --plugin <name>]`
validates every published plugin and, when given a `<plugin>-v<semver>` tag or
`--plugin <name>`, selects one published plugin and requires its version to match the
tag; `--print-package` prints only the selected npm package name.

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
   after `policy` and `path`, and place the new server or Desktop GUI package after
   `doctor`. For a Desktop GUI part, add `plugin.toml` at the package root,
   `gui/init.ts` and the `./gui-experimental` export.
4. Add `repository` metadata (`type`, `url` and `directory`), a typecheck script,
   install, build and run `pnpm check`.
5. Open an issue, branch and pull request through `git-workflow`.

## CI/CD

CI sets up Temurin Java 21 and runs `pnpm install --frozen-lockfile`, `pnpm lint`,
`pnpm typecheck`, `pnpm test`, `pnpm check:gui`, `pnpm check:manifests`,
`pnpm check:release`, `pnpm check:tla` and `pnpm build` on every pull request and on
`main`. The workflow is `.github/workflows/ci.yml`.

Releases are per-plugin and tag-driven. A `<plugin>-v<semver>` tag (for example
`require-v0.1.0`) runs `scripts/check-release.mjs <tag>` so the tag must match the
selected plugin's `package.json` version and repository metadata, then runs `pnpm check`
and `pnpm check:tla` with Temurin Java 21 and publishes only that plugin to npm with
provenance. A manual dispatch chooses the plugin directory and validates it with
`--plugin <name>`; setting `dry_run` runs `pnpm publish --dry-run --provenance` without
writing to npm. The private `packages/core` is bundled into each plugin and is not
published. Publishing requires the `NPM_TOKEN` repository secret. The workflow is
`.github/workflows/release.yml`. The native macOS `pnpm check:desktop` smoke check is
local-only: it is not part of `pnpm check`, the release workflow or Linux CI.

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

`CHANGELOG.md` follows Keep a Changelog and is updated by hand. The plugins now use
independent versioning and per-plugin release tags; Changesets is the next tool to
consider if changelog maintenance becomes noisy.

### Desktop sidebar info stays in one panel plugin

`plugins/desktop-sidebar` owns Context usage, Session Tokens, Skills, GitHub details and
other open pull request cards in one panel because Desktop GUI plugins are self-contained
and expose no nested composition mechanism. See
[ADR-0001](docs/adr/0001-consolidated-desktop-sidebar-panel.md) for the alternatives and
trade-offs.
