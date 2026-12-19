# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `desktop-sidebar` Desktop GUI panel combines Context usage, Session Tokens, Skills and
  branch/pull-request/issue info in one panel that opens automatically with the sidebar.
- `vscode` Desktop GUI part adds a direct VS Code icon button to the sidebar header
  (`session.panel.end`) using a local SVG icon.
- `links` Desktop GUI part adds one direct icon button per configured link to the sidebar
  header, with local SVG icons for the default links.
- `repository` Desktop GUI part adds a direct repository icon button to the sidebar
  header.
- pnpm workspace for OpenCode plugins.
- `require` plugin (formerly `require-orchestrator`), which requires the
  `raulmoracode-mode` skill before file changes and subagent launches.
- Repository documentation, security policy, code ownership and agent instructions.
- Biome, editor settings, a pinned Node version and a shared dependency catalog with a
  one-day minimum release age.
- Husky and commitlint validation for the 16 workflow prefixes.
- CI checks, tag-driven npm publishing and Dependabot updates.
- Shared plugin core with session state, skill composition parsing, path matching and git
  command classification, plus a Vitest test suite.
- esbuild plugin bundles in `dist/`, with the shared core bundled into each plugin.
- `policy` plugin for orchestrator uniqueness, the support budget and subagent depth.
- `path` plugin for glob-to-skill rules on mutating file tools.
- `doctor` plugin with an offline `/doctor` catalog and configuration check.
- `usage` plugin with a local skill/error log and a `/usage` summary.
- `git` plugin requiring `git-workflow` for git changes and `safe-git` for destructive
  operations.
- `context` TUI plugin showing the context bar, window and session cost in the sidebar.
- `tokens` TUI plugin with session token totals, cost and a per-model breakdown.
- `vscode` TUI plugin that opens the session folder in Visual Studio Code.
- `links` TUI plugin with a configurable column of external-link buttons.
- `repository` TUI plugin that opens the current project repository in the browser.
- `skills` TUI plugin listing the skills activated for the current chat turn.
- `branch` TUI plugin showing the current branch with PR and issue links.
- TUI plugin support in the build: `exports["./tui"]` is copied to `dist/tui.tsx` without
  bundling, with catalog entries for `solid-js`, `@opentui/core` and `@opentui/solid`.
- `branch` TUI plugin shows a merge glyph for a merged pull request, a closed glyph for a
  closed one, and a check glyph for a closed issue.
- `vscode` TUI plugin renders a bordered accent button with the Visual Studio Code icon,
  a hover state and an opening label, and is listed above the branch and Context blocks.

### Fixed

- TUI plugins expose a no-op server entrypoint; without it OpenCode rejected the package
  and the sidebar stayed empty.
- `skills` TUI plugin reads skill tool calls from assistant messages, scopes the list to
  the current turn and shows it only while the session is running, so it reflects the
  skills in use instead of accumulating a history.
- `skills` TUI plugin hides the `raulmoracode-mode` orchestrator by default; set
  `showOrchestrator: true` to show it.
- TUI sidebar plugins render only in sessions from the project that loaded them, so
  switching projects no longer shows another project's sidebar widgets.
- `policy` now honors the orchestrator `max-depth` and supports a `maxDepth` override.
- The release workflow runs the test suite before publishing.

### Changed

- TUI plugins load from their package entries in `.opencode/opencode.json`; the
  `.opencode/plugins/**` wrapper packages were removed so the same entry serves the
  server and TUI parts without duplicate plugins.
- The `links` column sits directly below the VS Code action, with no gap between the
  sidebar blocks.
- The fixed-link `catalogue`, `console` and `github` TUI plugins were consolidated into
  the configurable `links` plugin.
- `branch` TUI plugin uses distinct Nerd Font glyphs for the branch, pull request and
  issue, with a `BR`/`PR`/`#` text fallback.
- Documentation now matches the six-plugin suite, the esbuild bundle step, the service
  restart needed for a new plugin directory, and the CI/release check set.

[Unreleased]: https://github.com/raulmoracode/raulmoracode-plugins/commits/main
