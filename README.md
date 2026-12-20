# raulmoracode-plugins

[![CI](https://github.com/raulmoracode/raulmoracode-plugins/actions/workflows/ci.yml/badge.svg)](https://github.com/raulmoracode/raulmoracode-plugins/actions/workflows/ci.yml)

A pnpm workspace of OpenCode plugins.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — workspace layout, runtime model and decisions.
- [CONTRIBUTING.md](CONTRIBUTING.md) — setup, checks, commits and pull requests.
- [SECURITY.md](SECURITY.md) — private vulnerability reporting.
- [CHANGELOG.md](CHANGELOG.md) — notable changes.

## Layout

```text
.
├── .github/                       # CI, release and Dependabot configuration
├── .opencode/
│   └── opencode.json              # loads every plugin part and the skills catalogue
├── .editorconfig
├── .node-version
├── biome.json                     # formatter and linter
├── commitlint.config.mjs          # commit-msg validation
├── packages/core/                 # shared runtime, bundled into each plugin
├── plugins/                       # one package per plugin (server, TUI and GUI)
├── scripts/
│   ├── build.mjs                  # esbuild bundles for the plugins
│   └── check-gui.mjs              # esbuild check for Desktop GUI entries
├── package.json                   # workspace scripts and shared tooling
├── pnpm-workspace.yaml            # workspace globs, catalog and release-age policy
└── tsconfig.base.json             # shared TypeScript settings
```

Each directory under `plugins/` is an independent plugin package. A server plugin's
`package.json` `exports["."]` points at `dist/index.js`; `scripts/build.mjs` produces
that bundle from `src/index.ts` and embeds `packages/core`. OpenCode loads the export
when the directory is listed in `plugins` in `opencode.json`. A TUI part exports `./tui`
(`dist/tui.tsx`, copied without bundling) and a Desktop GUI part exports
`./gui-experimental` pointing at the package-root `plugin.toml` with a `gui/init.ts`
entry. GUI-only packages export only `./gui-experimental` and are not bundled.

## Plugins

| Plugin                                        | ID                           | Purpose                                                                                          |
| --------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------ |
| [`require`](plugins/require/)                 | `raulmoracode.require`       | Requires the `raulmoracode-mode` skill before file changes or subagent launches.                 |
| [`policy`](plugins/policy/)                   | `raulmoracode.policy`        | Enforces one orchestrator, the support budget and the subagent depth limit.                      |
| [`path`](plugins/path/)                       | `raulmoracode.path`          | Requires a domain skill before editing files that match a glob.                                  |
| [`doctor`](plugins/doctor/)                   | `raulmoracode.doctor`        | Validates the skill catalog and plugin configuration through `/doctor`.                          |
| [`usage`](plugins/usage/)                     | `raulmoracode.usage`         | Records local skill usage and recent tool errors through `/usage`.                               |
| [`git`](plugins/git/)                         | `raulmoracode.git`           | Requires `git-workflow` for git changes and `git-safe` for destructive ones.                     |
| [`context`](plugins/context/)                 | `raulmoracode.context`       | Shows context usage, window and cost in the TUI sidebar.                                         |
| [`tokens`](plugins/tokens/)                   | `raulmoracode.tokens`        | Shows token totals and per-model breakdown in the TUI sidebar.                                   |
| [`vscode`](plugins/vscode/)                   | `raulmoracode.vscode`        | Opens the session folder in Visual Studio Code from the TUI sidebar and Desktop sidebar header.  |
| [`links`](plugins/links/)                     | `raulmoracode.links`         | Opens external links from the TUI sidebar and Desktop sidebar header.                            |
| [`repository`](plugins/repository/)           | `raulmoracode.repository`    | Opens the project repository from the TUI sidebar and Desktop sidebar header.                    |
| [`pull-requests`](plugins/pull-requests/)     | `raulmoracode-pull-requests` | Opens the project pull requests page from the Desktop sidebar header.                            |
| [`issues`](plugins/issues/)                   | `raulmoracode-issues`        | Opens the project issues page from the Desktop sidebar header.                                   |
| [`skills`](plugins/skills/)                   | `raulmoracode.skills`        | Lists the skills activated for the current turn in the TUI sidebar.                              |
| [`branch`](plugins/branch/)                   | `raulmoracode.branch`        | Shows the current branch with PR and issue links in the TUI sidebar.                             |
| [`desktop-sidebar`](plugins/desktop-sidebar/) | `raulmoracode-sidebar`       | Shows context, tokens, skills, GitHub PR/issue details and open PR cards in the Desktop sidebar. |

Desktop GUI parts live in the session side sidebar: [`desktop-sidebar`](plugins/desktop-sidebar/)
shows context, tokens, skills, GitHub details and cards for the other open pull requests
together in one panel that opens automatically; clicking a card switches to that pull
request's branch and updates the GitHub section. `vscode`, `links`, `pull-requests`,
`issues` and `repository` add direct action buttons to the sidebar header, in that order
from their GUI slot `order` values (30, 40, 48, 49 and 50). See each package's
`README.md`.

## Adding a plugin

1. Create `plugins/<name>/` with a `package.json`:

   ```json
   {
     "name": "@raulmoracode/opencode-<name>",
     "version": "0.1.0",
     "type": "module",
     "exports": { ".": "./dist/index.js" },
     "files": ["dist"],
     "license": "MIT",
     "scripts": { "typecheck": "tsc --project tsconfig.json" },
     "dependencies": { "@opencode/plugin": "catalog:" },
     "devDependencies": { "@raulmoracode/opencode-core": "workspace:*" }
   }
   ```

2. Add the same `tsconfig.json` the existing plugin uses, a `README.md`, an
   `AGENTS.md` and the plugin in `src/index.ts` with `Plugin.define`.

3. Add the directory to the `plugins` array in
   [`.opencode/opencode.json`](.opencode/opencode.json). Paths are relative to that config
   file. Keep `require` first and keep `doctor` after `policy` and `path`; the other
   server, TUI and Desktop GUI packages follow `doctor` (currently `usage`, `git`,
   `context`, `tokens`, `vscode`, `links`, `repository`, `pull-requests`, `issues`,
   `skills`, `branch` and `desktop-sidebar`). The TUI sidebar blocks render in that
   package order, while the Desktop sidebar-header buttons sort by their GUI slot `order`
   values: VS Code (30), Links (40), Pull requests (48), Issues (49) and Repository (50).
   For a Desktop GUI part add `plugin.toml`, `gui/init.ts` and the `./gui-experimental`
   export. A GUI-only package exports only `./gui-experimental` and omits the `"."`
   server entrypoint.

4. Install, build and run the checks:

   ```sh
   pnpm install
   pnpm build
   pnpm check
   ```

## Development

```sh
pnpm install
pnpm check
```

`pnpm check` runs Biome, the workspace type check, the tests, the Desktop GUI bundle
check and the plugin build. Run `pnpm build` alone after changing a plugin source file,
then reload OpenCode.

OpenCode reloads project config and local plugin files when watched files change.
Use `/reload` in the TUI or `opencode reload` after changing a plugin. Adding or removing
a plugin directory needs a service restart so the loader discovers the new path.
