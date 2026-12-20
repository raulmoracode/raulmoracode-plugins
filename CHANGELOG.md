# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- OpenCode Desktop GUI parts (`./gui-experimental`): `desktop-sidebar` combines Context
  usage, Session Tokens, Skills and GitHub in one session-sidebar panel that opens
  automatically with the sidebar; `vscode`, `links` and `repository` add direct action
  buttons to the sidebar header, with local SVG icons for VS Code, book, OpenCode, person,
  issue and pull request;
  the GitHub panel also shows pull-request/issue titles, checks, merge/review status,
  change size, commits ahead/behind, the PR/issue number and separate PR/Issue tag rows
  using their GitHub colors.
  A `Pull requests` section below GitHub hides the current branch's PR card and lists the
  remaining open pull requests as simple title cards; selecting a card runs
  `gh pr checkout <number>` to switch to that pull request's branch and refreshes the
  sidebar's branch and GitHub details so the existing GitHub section shows that branch's
  PR information.
  The parts declare only the `process` capability where git/gh/VS Code launches need it.
  A separate `pull-requests` Desktop plugin adds a direct icon button to the sidebar header
  that opens the project pull requests page.
  A separate `issues` Desktop plugin adds a direct icon button to the sidebar header that
  opens the project issues page.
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
- `git` plugin requiring `git-workflow` for git changes and `git-safe` for destructive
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
  a hover state and an opening label, and is listed below the context and tokens blocks
  and above the branch block.

### Fixed

- Server plugins now share one core runtime (session store and plugin option registry)
  across bundles, so `doctor` sees `policy`/`path` options and session state is consistent.
- `policy` reserves pending skill admissions, validates prompt-selected skills, excludes
  every orchestrator from primary/support counts, and ignores invalid numeric options.
  Its admission protocol is modeled in `specs/SkillGate.tla`.
- `require` only approves a session when the orchestrator skill content resolves, catches
  catalog failures with a fallback warning and deduplicates concurrent context injection.
- `git` command classification now catches destructive `restore`/`checkout`/delete
  refspecs, wrapper prefixes and subshell/command-substitution bypasses; gate errors no
  longer echo raw arguments and reminders retry after a failed write.
- `path` checks every file in `apply_patch` payloads, fails open on catalog failures and
  registers invalid rule diagnostics for `doctor`.
- `usage` deduplicates cold-start loads, serializes reports with pending writes, applies
  retention on report, retries failed skill writes and redacts secrets from error messages.
- `doctor` reports invalid path rules and never throws if sending the report fails.
- Composition parsing now rejects malformed syntax/values and ignores YAML outside
  `## Composition`; catalog reads deduplicate, validate responses and fail open.
- TUI sidebar plugins fail closed when the session directory or loaded project root is
  unknown, normalize `.` and `..` before project scoping, and make their clickable
  controls focusable with `Return`/`Space` activation.
- `tokens` TUI plugin stores its open state per session under `view:<sessionID>`.
- `branch` TUI plugin caches only successful results, refreshes on `vcs.branch.updated`
  and `session.execution.succeeded`, clears stale state before loading and ignores stale
  responses.
- `repository` TUI plugin rejects Windows drive paths before SCP remote parsing, so
  `C:/...` paths are not misread as a host named `c`.
- `vscode`, `links` and `repository` TUI launchers time out and kill stuck child
  processes, clear busy state in `finally`, show generic launch errors, and `vscode`
  rejects relative subpaths that escape the session directory.
- `skills` TUI plugin resets its list on `session.execution.started` and resets turns
  when the latest user message has no string `id`.
- `context` TUI plugin clamps negative money formatting to `$0.00`.
- `repository` README now documents the error toast for a missing session folder and the
  warning toasts for a missing remote or platform opener.
- The `vscode` Desktop button falls back to `open -a "Visual Studio Code"` when the `code`
  CLI rejects or fails, and tolerates missing process output fields instead of throwing.
- The `desktop-sidebar` plugin retries missing branch/repository data, queues refreshes
  instead of dropping them, ignores stale refresh results, releases loaders and
  subscriptions on errors or disposal, and keeps the pull-request switch lock through the
  refresh. It shows loading/unknown issue states and unavailable failed queries instead of
  `open`/`detached`/`None`, validates GitHub action links before opening them, and does
  not hide fork pull-request cards by branch name alone.
- The `desktop-sidebar` GitHub remote parser strips credentialed HTTPS userinfo and SSH
  ports and matches `.git` case-insensitively; the `issues` and `pull-requests` URL
  builders reject credential-bearing repository URLs.
- The `desktop-sidebar` GitHub panel hides its whole section, including the branch row,
  when the current branch's pull request is merged, leaving only the open pull request
  cards.
- The `desktop-sidebar` plugin refreshes the GitHub details, linked issue and open pull
  request cards after a successful session execution, so PR changes and tags appear
  without closing and reopening the sidebar.
- The `desktop-sidebar` plugin refreshes GitHub data after a GUI hot reload during a
  branch switch through the pull request cards, so the PR details, changes and tags
  recover without closing and reopening the sidebar.
- The `git` plugin requires the catalog skill `git-safe` (not `safe-git`) for destructive
  commands.
- `policy` blocks a second orchestrator regardless of which orchestrator loaded first.
- `doctor` detects malformed `## Composition` blocks regardless of heading case.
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

- Session-store reads no longer create entries or refresh idle expiry; pending skill
  reservations are released when a gate rejects or `execute.after` settles.
- `vscode` TUI plugin probes the `code` CLI asynchronously instead of blocking with
  `spawnSync`, and `context` TUI plugin keeps threshold and usage-selection math in its
  tested logic module.
- The `desktop-sidebar` plugin persists seeded skill state, resets it on a new user turn,
  and no longer overrides a user-selected panel on the first sidebar observation after a
  hot reload.
- `pnpm check` now includes the Desktop GUI bundle check (`pnpm check:gui`), CI runs the
  GUI check and build, and the release workflow runs `pnpm check` before publishing.
- The `desktop-sidebar` GitHub panel only shows the `Open pull request` and `Open issue`
  buttons when the active branch has the matching link; the `Create pull request` and
  `No linked issue` placeholders were removed.
- TUI and Desktop sidebar skill lists show skill names without the leading `→` marker.
- TUI plugins load from their package entries in `.opencode/opencode.json`; the
  `.opencode/plugins/**` wrapper packages were removed so the same entry serves the
  server, TUI and Desktop GUI parts without duplicate plugins.
- The `links` column sits directly below the VS Code action, with no gap between the
  sidebar blocks.
- The fixed-link `catalogue`, `console` and `github` TUI plugins were consolidated into
  the configurable `links` plugin.
- `branch` TUI plugin uses distinct Nerd Font glyphs for the branch, pull request and
  issue, with a `BR`/`PR`/`MG`/`CL`/`#`/`OK` text fallback.
- Documentation now matches the 16-plugin suite, the esbuild bundle step, the service
  restart needed for a new plugin directory, and the CI/release check set.
- Documentation now matches the current plugin configuration schema, package entrypoints
  and shipped plugin behavior.

[Unreleased]: https://github.com/raulmoracode/raulmoracode-plugins/commits/main
