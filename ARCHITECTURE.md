# Architecture

## Purpose

This repository hosts OpenCode plugins as independent packages in one pnpm
workspace. The goal is to keep each plugin small, testable and publishable without
copying shared tooling into every project that uses it.

## Repository layout

```text
.
├── .opencode/opencode.json        # loads local plugins from this workspace
├── plugins/
│   └── require/                   # one package per plugin
│       ├── AGENTS.md              # agent instructions for this plugin
│       ├── package.json           # package metadata and OpenCode entrypoint
│       ├── README.md              # user-facing behavior and installation
│       ├── src/index.ts           # server-side plugin implementation
│       └── tsconfig.json
├── package.json                   # workspace scripts and shared dev tooling
├── pnpm-workspace.yaml            # workspace globs, catalog and release-age policy
├── tsconfig.base.json             # shared TypeScript compiler options
├── packages/
│   └── core/                      # shared runtime for the plugin suite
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
  "plugins": ["../plugins/require"]
}
```

The path is relative to the config file, so `.opencode/opencode.json` resolves to
`plugins/require` at the repository root.

For each plugin, OpenCode:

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
import would reach the loader raw. `scripts/build.mjs` detects `exports["./tui"]` and
copies the whole `src/` directory, renaming `index.tsx` to `tui.tsx`.

Plugins run inside the OpenCode server. They can use `ctx` to read skills, sessions,
tools and configuration, but they do not receive the HTTP server or the terminal UI.

## Plugin responsibilities

Each plugin owns one behavior and stays independent from the others:

- It must not import another plugin package.
- It should keep shared code in its own package until a second consumer proves the
  abstraction is real.
- It must not require secrets at load time. Read credentials only when an action needs
  them and keep them out of logs, prompts and errors.
- It must be cheap to load. Do network or filesystem work inside a hook or an explicit
  action, not in `setup`, unless the behavior needs it at startup.

## require

`plugins/require` enforces the `raulmoracode-mode` skill:

- The `prompt` hook prefixes every prompt with `@raulmoracode-mode` unless the prompt
  already selects the skill.
- The `context` hook injects the skill content into child sessions that bypass the
  prompt hook.
- The `execute.before` tool hook rejects `write`, `edit`, `apply_patch`, `subagent` and
  `task` calls until the session has loaded the skill.
- Approved sessions are tracked in memory, per session ID.

The skill itself must be available from the configured skills catalog. This repository
uses `https://raulmoracode.github.io/raulmoracode-skills/`.

## policy

`plugins/policy` enforces the orchestrator composition:

- one orchestrator skill per session;
- no nested subagents when `max-depth` is 1;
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
other plugins in `packages/core`.

## usage

`plugins/usage` keeps a local usage log in `ctx.storage` and registers `/usage`. It records
prompt-selected skills, successful `skill` tool calls and tool errors, deduplicates skill
events per session and trims the log by retention and size. It never records prompt text,
file content or credentials.

## git

`plugins/git` adds a persistent session instruction and gates `shell` commands. Read-only
git is allowed by default; mutating git and `gh` commands require `git-workflow`; destructive
commands also require `safe-git`. The parser lives in `packages/core` and handles `git -C`,
chained commands and common `gh` namespaces. It is a guardrail, not a security boundary.

## context

`plugins/context` is a TUI plugin. It appends a context-usage block to the sidebar:

- a 24-cell bar and the percentage used;
- consumed tokens, model context window and session cost.

It reads the latest assistant message with token data and the active model metadata. The
view lives in `src/index.tsx`; the calculations live in `src/logic.ts` and are unit
tested. It does not use `packages/core`.

## skills

`plugins/skills` is a TUI plugin. It appends the skills activated for the current chat
turn to the sidebar. It seeds from the latest user message and `SessionMessageSkill`
entries, follows `session.skill.activated` live, resets on `session.execution.started`
and supports an `ignore` option. The reducer lives in `src/logic.ts` and is unit tested.

## Packages and dependencies

- Every directory under `plugins/` is a workspace package.
- `pnpm-workspace.yaml` defines a catalog for shared versions. Plugins reference the
  catalog with `catalog:` instead of repeating ranges.
- `minimumReleaseAge: 1440` delays newly published versions by one day as a supply-chain
  safeguard.
- TypeScript and Node types are root development dependencies. The OpenCode plugin SDK is
  declared by each plugin because it is part of that package's public surface; OpenCode
  provides the runtime copy.
- The root package stays private. Plugin packages can be published independently.

## Shared core

`packages/core` owns the state and parsers that more than one plugin needs:

- Per-session loaded skills, approval flags and plugin flags.
- A cached skill catalog and the `## Composition` parser.
- Glob matching and tool input normalization.
- Git and GitHub command classification.
- A plugin option registry and a mock context for tests.

Plugins depend on `@raulmoracode/opencode-core` as a workspace dev dependency. The core
is private and bundled into each plugin at build time, so published plugins do not carry
a separate runtime dependency on it. The dependency direction is always plugins -> core;
the core never imports a plugin.

## Tooling

Biome is the formatter and linter. `pnpm lint` checks the repository, `pnpm lint:fix`
applies safe fixes and `pnpm format` rewrites formatting. `pnpm typecheck` checks the
workspace, `pnpm test` runs the Vitest suite and `pnpm build` bundles the plugins.
`pnpm check` runs all four.

`.node-version` pins the Node version used locally and in CI. `.editorconfig` and
`.vscode/settings.json` keep editors aligned with the same rules.

Husky runs commitlint on the `commit-msg` hook. The configuration is
`commitlint.config.mjs`; it accepts the 16 workflow prefixes and limits the header to 100
characters.

## Adding a plugin

1. Create `plugins/<name>/` with the package layout described in the README.
2. Add an `AGENTS.md` that explains the plugin's behavior, entrypoint and invariants.
3. Add the directory to `.opencode/opencode.json`.
4. Add a typecheck script, install, and run `pnpm typecheck`.
5. Open an issue, branch and pull request through `git-workflow`.

## CI/CD

CI runs `pnpm install --frozen-lockfile`, `pnpm lint` and `pnpm typecheck` on every pull
request and on `main`. The workflow is `.github/workflows/ci.yml`.

Releases are tag-driven. A `v*` tag or a manual dispatch runs the same checks and publishes
the workspace packages to npm with provenance. Publishing requires the `NPM_TOKEN`
repository secret. The workflow is `.github/workflows/release.yml`.

Dependabot checks npm dependencies and GitHub Actions weekly. It opens grouped minor and
patch updates and keeps major updates separate.

## Decisions

### Turborepo is deferred

A pnpm workspace with recursive scripts is enough for one plugin package. Turborepo earns
its complexity when there are several packages with expensive build or test tasks and the
CI cache saves real time. Revisit when the workspace has multiple plugins and the check
job becomes the bottleneck.

### Shared runtime is now justified

The plugin suite has several consumers for session state, skill metadata and tool input
parsing. Keeping that logic in each plugin would desynchronize state and produce
conflicting gates, so `packages/core` is now the shared runtime. Keep its API small; add a
helper only when at least two plugins need it.

### Manual changelog

`CHANGELOG.md` follows Keep a Changelog and is updated by hand. Changesets are a better fit
once several packages are published on independent release cycles.
