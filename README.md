# raulmoracode-plugins

[![CI](https://github.com/raulmoracode/raulmoracode-plugins/actions/workflows/ci.yml/badge.svg)](https://github.com/raulmoracode/raulmoracode-plugins/actions/workflows/ci.yml)

A pnpm workspace of OpenCode plugins.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — workspace layout, runtime model and decisions.
- [docs/adr/README.md](docs/adr/README.md) — architecture decision records.
- [CONTRIBUTING.md](CONTRIBUTING.md) — setup, checks, commits and pull requests.
- [SECURITY.md](SECURITY.md) — private vulnerability reporting.
- [CHANGELOG.md](CHANGELOG.md) — notable changes.

## Install

Requires OpenCode 2.0 or newer. Desktop GUI plugins also require OpenCode Desktop and
target plugin contract `1.22`.

Add published packages to the `plugins` array in your project or global
`opencode.json(c)`. A string enables a package without options; an object adds `options`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "@raulmoracode/opencode-require",
    "@raulmoracode/opencode-policy",
    "@raulmoracode/opencode-path",
    "@raulmoracode/opencode-doctor",
    "@raulmoracode/opencode-usage",
    "@raulmoracode/opencode-git"
  ],
  "skills": ["https://raulmoracode.github.io/raulmoracode-skills/"]
}
```

Keep `require` first and `doctor` after `policy` and `path`; place other server and
Desktop GUI packages after `doctor`. Configure options with an object entry:

```json
{
  "plugins": [
    "@raulmoracode/opencode-require",
    {
      "package": "@raulmoracode/opencode-policy",
      "options": { "mode": "block" }
    }
  ]
}
```

Desktop GUI plugins use the same `plugins` array:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "@raulmoracode/opencode-terminal",
    "@raulmoracode/opencode-vscode",
    "@raulmoracode/opencode-links",
    "@raulmoracode/opencode-pull-requests",
    "@raulmoracode/opencode-issues",
    "@raulmoracode/opencode-repository",
    "@raulmoracode/opencode-desktop-sidebar"
  ]
}
```

OpenCode Desktop loads GUI plugins from the active local project `opencode.json(c)` after
approval or from global configuration. `opencode plugin add <package>` installs a package
plugin and adds it to the global configuration. Pin a version with `@<version>` when
needed.

The skills catalog is required for the policy gates: `raulmoracode-mode` for `require`
and `policy`, `git-workflow` and `git-safe` for `git`, and any domain skills referenced by
`path` rules. Without a readable catalog, `require` fails closed for file changes and
subagent launches.

Requirements and limits:

- `terminal` and `vscode` support macOS only.
- `terminal`, `vscode`, `links`, `pull-requests`, `issues`, `repository` and
  `desktop-sidebar` are Desktop GUI plugins. `terminal`, `vscode`, `pull-requests`,
  `issues`, `repository` and `desktop-sidebar` declare the `process` capability; `links`
  declares none.
- Desktop GUI actions (including `desktop-sidebar` `git`/`gh` launches) run in the
  Desktop window and do not pass through the server hooks from `require`, `policy`, `path`
  or `git`; those hooks guard model tool calls and are not a security boundary.
- `desktop-sidebar` needs `git` and an authenticated `gh` for GitHub details and pull
  request cards.
- The project is pre-1.0. Releases are versioned independently per plugin, and no support
  SLA is promised.

For repository development setup, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Layout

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
│   ├── core/                      # shared runtime, bundled into each server plugin
│   └── gui-shared/                # canonical GUI helpers vendored into GUI plugins
├── plugins/                       # one package per plugin (server and Desktop GUI)
├── scripts/
│   ├── build.mjs                  # esbuild bundles for the plugins
│   ├── check-desktop.mjs          # native macOS Desktop plugin-index smoke check
│   ├── check-gui.mjs              # esbuild check for Desktop GUI entries
│   ├── check-manifests.mjs        # plugin manifest and config consistency check
│   ├── check-release.mjs          # release metadata, tag and published version guard
│   ├── check-tla.mjs              # pinned TLC model check for specs/SkillGate.tla
│   └── sync-gui-shared.mjs        # syncs canonical GUI helpers into GUI plugins
├── specs/                         # formal TLA+ models and TLC configuration
├── package.json                   # workspace scripts and shared tooling
├── pnpm-workspace.yaml            # workspace globs, catalog and release-age policy
├── tsconfig.base.json             # shared TypeScript settings
└── types/                         # ambient Desktop GUI runtime declarations
```

Each directory under `plugins/` is an independent plugin package. A server plugin's
`package.json` `exports["."]` points at `dist/index.js`; `scripts/build.mjs` produces
that bundle from `src/index.ts` and embeds `packages/core`. OpenCode loads the export
when the directory or published package is listed in `plugins` in `opencode.json`. A Desktop GUI part exports
`./gui-experimental` pointing at the package-root `plugin.toml` with a `gui/init.ts`
entry. GUI-only packages export only `./gui-experimental` and are not bundled.

## Plugins

| Plugin                                        | Package                                  | ID                           | Purpose                                                                                          |
| --------------------------------------------- | ---------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------ |
| [`require`](plugins/require/)                 | `@raulmoracode/opencode-require`         | `raulmoracode.require`       | Requires the `raulmoracode-mode` skill before file changes or subagent launches.                 |
| [`policy`](plugins/policy/)                   | `@raulmoracode/opencode-policy`          | `raulmoracode.policy`        | Enforces one orchestrator, the support budget and the subagent depth limit.                      |
| [`path`](plugins/path/)                       | `@raulmoracode/opencode-path`            | `raulmoracode.path`          | Requires a domain skill before editing files that match a glob.                                  |
| [`doctor`](plugins/doctor/)                   | `@raulmoracode/opencode-doctor`          | `raulmoracode.doctor`        | Validates the skill catalog and plugin configuration through `/doctor`.                          |
| [`usage`](plugins/usage/)                     | `@raulmoracode/opencode-usage`           | `raulmoracode.usage`         | Records local skill usage and recent tool errors through `/usage`.                               |
| [`git`](plugins/git/)                         | `@raulmoracode/opencode-git`             | `raulmoracode.git`           | Requires `git-workflow` for git changes and `git-safe` for destructive ones.                     |
| [`terminal`](plugins/terminal/)               | `@raulmoracode/opencode-terminal`        | `raulmoracode-terminal`      | Opens the session folder in iTerm2 (falling back to Terminal) from the Desktop sidebar header.   |
| [`vscode`](plugins/vscode/)                   | `@raulmoracode/opencode-vscode`          | `raulmoracode-vscode`        | Opens the session folder in Visual Studio Code from the Desktop sidebar header.                  |
| [`links`](plugins/links/)                     | `@raulmoracode/opencode-links`           | `raulmoracode-links`         | Opens external links from the Desktop sidebar header.                                            |
| [`pull-requests`](plugins/pull-requests/)     | `@raulmoracode/opencode-pull-requests`   | `raulmoracode-pull-requests` | Opens the project pull requests page from the Desktop sidebar header.                            |
| [`issues`](plugins/issues/)                   | `@raulmoracode/opencode-issues`          | `raulmoracode-issues`        | Opens the project issues page from the Desktop sidebar header.                                   |
| [`repository`](plugins/repository/)           | `@raulmoracode/opencode-repository`      | `raulmoracode-repository`    | Opens the project repository from the Desktop sidebar header.                                    |
| [`desktop-sidebar`](plugins/desktop-sidebar/) | `@raulmoracode/opencode-desktop-sidebar` | `raulmoracode-sidebar`       | Shows context, tokens, skills, GitHub PR/issue details and open PR cards in the Desktop sidebar. |

Desktop GUI parts live in the session side sidebar: [`desktop-sidebar`](plugins/desktop-sidebar/)
shows context, tokens, skills, GitHub details and cards for the other open pull requests
together in one panel that opens automatically; clicking a card switches to that pull
request's branch and updates the GitHub section. `terminal`, `vscode`, `links`,
`pull-requests`, `issues` and `repository` add direct action buttons to the sidebar
header, in that order from their GUI slot `order` values (20, 30, 40, 48, 49 and 50). See
each package's `README.md`.

## Adding a plugin

1. Create `plugins/<name>/` with a `package.json`:

   ```json
   {
     "name": "@raulmoracode/opencode-<name>",
     "version": "0.1.0",
     "type": "module",
     "license": "MIT",
     "repository": {
       "type": "git",
       "url": "https://github.com/raulmoracode/raulmoracode-plugins.git",
       "directory": "plugins/<name>"
     },
     "exports": { ".": "./dist/index.js" },
     "files": ["dist"],
     "scripts": { "typecheck": "tsc --project tsconfig.json" },
     "peerDependencies": { "@opencode/plugin": "catalog:" },
     "peerDependenciesMeta": { "@opencode/plugin": { "optional": true } },
     "devDependencies": {
       "@opencode/plugin": "catalog:",
       "@raulmoracode/opencode-core": "workspace:*"
     }
   }
   ```

2. Add the same `tsconfig.json` the existing plugin uses, a `README.md`, an
   `AGENTS.md` and the plugin in `src/index.ts` with `Plugin.define`.

3. Add the directory to the `plugins` array in
   [`.opencode/opencode.json`](.opencode/opencode.json). Paths are relative to that config
   file. Keep `require` first and keep `doctor` after `policy` and `path`; the other
   server and Desktop GUI packages follow `doctor` (currently `usage`, `git`, `terminal`,
   `vscode`, `links`, `pull-requests`, `issues`, `repository` and `desktop-sidebar`). The
   Desktop sidebar-header buttons sort by their GUI slot `order` values: Terminal (20),
   VS Code (30), Links (40), Pull requests (48), Issues (49) and Repository (50).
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
check (including the generated shared-helper sync check), the plugin manifest check, the
release metadata check and the plugin build. `pnpm check:tla` runs TLC on
`specs/SkillGate.tla` using the pinned TLA+ tools v1.8.0 jar downloaded and
checksum-verified into `node_modules/.cache`; it requires Java 21+ (or `JAVA_BIN`) and is
not part of `pnpm check`, but CI and the release workflow run it as a separate step.
`pnpm check:desktop` is a
separate native macOS smoke check, not part of `pnpm check` or Linux CI, that loads every
Desktop GUI plugin through the installed OpenCode Desktop app and validates its plugin
index. Run `pnpm build` alone after changing a server plugin source file, then reload
OpenCode. Edit shared Desktop GUI helpers in `packages/gui-shared/src/desktop.ts` and run
`pnpm sync:gui-shared`.

OpenCode reloads project config and local files when watched files change. Use
`opencode reload` after changing a server plugin. Desktop reloads GUI source on save or
from Settings › Extensions › Plugins. Adding or removing a plugin directory needs a
service restart so the loader discovers the new path.
