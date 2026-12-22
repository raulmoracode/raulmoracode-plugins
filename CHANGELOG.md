# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `CONTRIBUTING.md` now documents the complete release preflight, dry-run and pilot
  sequence, clean-install verification, release record, and a fix-forward rollback
  procedure with `npm deprecate` and token-rotation steps.
- The root README now documents installing published plugins from npm, the required
  skills catalog, Desktop plugin requirements and limits, and plugin package names; plugin
  READMEs link to that canonical installation guide and show npm package entries.
- The release workflow runs the TLA+ model check (`pnpm check:tla`) with Java 21 before
  publishing, and the release documentation records that `pnpm check:desktop` is a
  local macOS-only smoke check.
- Every published plugin package now ships the root MIT `LICENSE`, `check:manifests`
  requires it in `package.json` `files` and verifies its content matches the repository
  root license.
- `pnpm check:tla` runs TLC on `specs/SkillGate.tla` using the pinned TLA+ tools v1.8.0
  jar downloaded into `node_modules/.cache` with SHA-256 verification (corrupted caches
  are replaced), with `JAVA_BIN` (Java 21+) and `TLA2TOOLS_JAR` overrides. CI sets up
  Temurin Java 21 and runs it as a separate check step; `pnpm check` remains usable
  without Java.
- `pnpm check:desktop` runs `scripts/check-desktop.mjs`, a native macOS smoke check that
  loads every Desktop GUI plugin through OpenCode Desktop's `--plugin-index` and validates
  the reported plugin, contract and panel/slot entries. It requires the installed app
  (`OPENCODE_DESKTOP_BIN` and `OPENCODE_DESKTOP_TIMEOUT_MS` override the binary and
  timeout) and stays separate from `pnpm check` and Linux CI.
- `terminal` scopes iTerm2 session matching to the current git branch: existing sessions
  are focused only when folder and branch match, switching branches/PRs opens a new
  branch-tagged iTerm2 session instead of focusing the previous branch's session, and
  non-git or detached folders keep folder-only matching.
- `desktop-sidebar` pull request cards refresh automatically when the open pull request
  list changes while the sidebar is visible; the manual refresh button was removed from
  the `Pull requests` section header.
- `desktop-sidebar` pull request cards show the pull request icon before the title and the
  pull request number (`#number`) at the far right of each card, keeping the title
  truncated and including the number in the accessible name.
- `usage` `/usage` report includes the count of retained tool errors per tool, sorted by
  descending count and then by tool name.
- `pnpm check:manifests` validates plugin manifests, entrypoints, packaged `files`,
  Desktop `plugin.toml` fields and unique plugin ids, plus the `.opencode/opencode.json`
  plugin list. `pnpm check:release` and `scripts/check-release.mjs` validate every
  published plugin's `repository` metadata and semantic version, select one plugin by
  `<plugin>-v<semver>` tag or `--plugin <name>`, and run in `pnpm check` and the release
  workflow.
- All published plugin manifests declare `repository` metadata (`type`, `url` and
  `directory`) so npm provenance binds each package to this repository.
- `doctor` reports discarded invalid option values and recorded advisory failures as
  `[warn]` diagnostics scoped to the current location, including invalid `policy`, `path`,
  `usage`, `git` and `doctor` options and catalog, storage, session-lookup and warning-write
  failures that keep fail-open behavior. Desktop-only `links` and `desktop-sidebar`
  options surface discarded entries in a warning toast because they run outside `/doctor`.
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
- The `desktop-sidebar` GitHub details show local octicon marks for branch, pull request, issue and merge, with updated issue and pull-request button icons.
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
- The `repository` Desktop plugin ships its local repository icon in `icons/github.svg`.
- The `terminal` Desktop plugin opens the session folder in a new iTerm2 window, falling
  back to macOS Terminal, from a direct sidebar-header button placed before VS Code.

### Changed

- Documentation now matches the current release metadata check, the six GUI plugins that
  vendor `src/desktop.ts`, per-session/per-directory busy guards, VS Code fallback
  behavior and `desktop-sidebar` loading states.
- `desktop-sidebar` GitHub section renders the Merge and Changes rows above Branch.
- `desktop-sidebar` GitHub Pull request and Issue rows keep their number/state beside the
  row label and right-align the bold title at the far right where the number used to sit.
- The `terminal` plugin focuses an existing iTerm2 session whose working directory matches
  the session folder instead of opening another window, and creates a new iTerm2 window
  only when no matching session exists.
- `desktop-sidebar` open PR and issue labels omit the `(open)` suffix (`#N`, or
  `#N (draft)` for drafts) while closed/loading/unknown states keep their suffix.
- Releases are per plugin: tags use `<plugin>-v<semver>`, the release workflow validates
  and publishes only the selected plugin, and manual dispatch accepts a plugin directory
  and a `dry_run` input that runs `pnpm publish --dry-run --provenance` without publishing.
- Published server plugins declare `@opencode/plugin` as an optional peer dependency
  with a matching dev dependency instead of a production dependency, so installing a
  plugin no longer pulls in the OpenCode SDK tooling tree.
- `desktop-sidebar` GitHub Branch row matches the bold, right-aligned, truncated title
  style of the other rows and collapses the branch name with an ellipsis when the sidebar
  narrows.
- Desktop GUI entries (`plugins/*/gui`) are included in each GUI package's strict
  TypeScript check through the shared ambient Desktop runtime declarations in
  `types/desktop-gui.d.ts`, so `pnpm typecheck` covers GUI code and `pnpm check:gui`
  still validates the bundles.
- The `repository` Desktop button uses the provided repository icon in `icons/github.svg`.
- The `desktop-sidebar` README documents the `ignore` and `showOrchestrator` options.
- `usage` redacts underscore-prefixed token/secret keys and Basic/Bearer authorization
  values in recorded tool errors.
- The `desktop-sidebar` GitHub details show pull request and issue titles in bold with
  the primary text color, and the branch name bold, right-aligned and truncated with an
  ellipsis when the sidebar narrows.
- The `links` Skills catalogue button uses the provided local `icons/book.svg` icon.
- The `links` GitHub profile button uses the provided local `icons/person.svg` profile icon.
- Session-store reads no longer create entries or refresh idle expiry; pending skill
  reservations are released when a gate rejects or `execute.after` settles.
- The `issues` Desktop plugin uses the local GitHub issue icon.
- The `desktop-sidebar` plugin persists seeded skill state, resets it on a new user turn,
  and no longer overrides a user-selected panel on the first sidebar observation after a
  hot reload.
- `pnpm check` now includes the Desktop GUI bundle check (`pnpm check:gui`), CI runs the
  GUI check and build, and the release workflow runs `pnpm check` before publishing.
- The `desktop-sidebar` GitHub panel only shows the `Open pull request` and `Open issue`
  buttons when the active branch has the matching link; the `Create pull request` and
  `No linked issue` placeholders were removed.
- The `desktop-sidebar` skill list shows skill names without the leading `→` marker.
- The `desktop-sidebar` `PR tags` and `Issue tags` rows show the local `icons/tag.svg`
  icon beside their labels.
- The `pull-requests` Desktop plugin uses the local GitHub pull-request icon.
- Documentation now matches the 13-plugin suite, the esbuild bundle step, the service
  restart needed for a new plugin directory, and the CI/release check set.
- Documentation now matches the current plugin configuration schema, package entrypoints
  and shipped plugin behavior.
- The `vscode` Desktop plugin uses the provided local Visual Studio Code logo in
  `icons/vscode.svg`.
- The `desktop-sidebar` `Checks`, `Commits` and `Changes` rows show the local
  `icons/check.svg`, `icons/commit.svg` and `icons/changes.svg` icons beside their labels.

### Removed

- The terminal-sidebar plugins (`context`, `tokens`, `skills`, `branch`) and
  terminal-sidebar entrypoints were removed; all remaining Desktop GUI plugins target
  OpenCode Desktop only.

### Fixed

- `policy`, `path` and `git` prompt hooks ignore malformed prompt events and invalid
  session IDs instead of crashing; the `git` context hook also ignores malformed events.
- `require` starts a fresh catalog load after each prompt invalidation so stale in-flight
  loads cannot overwrite the cache, and records diagnostics for malformed catalog
  responses while still failing closed.
- `doctor` validates that skill content is a string before trimming, reporting a
  per-entry error instead of aborting the report.
- `usage` rejects malformed stored events before building `/usage` reports and simplifies
  cold-load cache assignment.
- `specs/SkillGate.cfg` includes four support skills so the bounded model covers exceeding
  the support budget.
- `git` command classification no longer treats `--help`/`--version` option values as
  help, recognizes `gh api --method GET`/`-X GET` as read-only, handles absolute-path and
  `env -S`/`--split-string` wrapper prefixes, treats scoped/file `git config` reads,
  branch listing queries, and dry-run `git clean` correctly.
- `desktop-sidebar` blocks stale skill seeding when `session.execution.started` is the
  first event for a session, treats branch output with missing or non-string `stdout` as
  an unavailable query instead of crashing, rejects JSON arrays when parsing issue info so
  cached issue details survive malformed output, and drains queued keyed tasks after the
  active task rejects.
- `usage` removes the unused `TokenUsage` export and redundant session token total
  override.
- `issues` and `pull-requests` reject malformed repository URLs (unsupported schemes,
  credentials, queries, fragments, whitespace, traversal and missing owner/repo) before
  opening their pages, and `parseRemoteUrl` rejects unsupported URL schemes such as
  `file:` and `ftp:`.
- `terminal` names the iTerm2 branch session variable `user.RAULMORACODE_BRANCH` so the
  AppleScript getter/setter use a valid user-defined variable and branch-tagged sessions
  work instead of throwing AppleScript errors.
- `links` suppresses `OpenExternal` error toasts after the Desktop plugin is disposed.
- `desktop-sidebar` shows only skills active in the current execution, clears the list
  when the session becomes idle or execution completes/fails/is interrupted, guards
  against re-seeding a stale turn after execution starts, and sweeps inactive session
  state every 10 seconds.
- `policy` registers only normalized effective options instead of leaking an invalid raw
  `maxDepth`; `require` and `usage` hooks tolerate malformed events, and `require`
  recovers from synchronous catalog failures without poisoning its cached load.
- `git` command classification marks `git checkout` paths and `git switch` force/discard
  flags as destructive, handles shell command introducers, wrappers and attached
  redirections, treats bare `gh`/help as read-only, keeps credentials out of error
  labels, serializes reminders and registers normalized plugin options.
- `packages/core` shares one broadened credential redactor with `usage`, isolates
  diagnostics by exact location scope, and keeps usage history and skill deduplication
  reliable across storage failures and concurrent events.
- Core composition parsing strips backticked `supports` entries, session expiry is
  checked per session, unused public session state is removed, and `policy`, `require`
  and `doctor` follow their documented fail-open, prompt-skill and warning invariants.
- `desktop-sidebar` preserves cached GitHub data while refreshing, retries failed
  branch/repository directories, uses the authoritative session token total, renders
  unavailable/loading issue state, holds the pull-request switch lock through the
  derived refresh, prunes the issue cache and aligns option-toast documentation.
- `desktop-sidebar` GitHub refreshes re-read the current branch after session execution
  and branch updates, clear stale branch/PR cache after external branch switches or
  merges, sequence branch and card refreshes without an epoch race, and read the
  `vcs.branch.updated` directory from the event location.
- `desktop-sidebar` renders the `Merge`, `Checks` and `Commits` rows as `Unavailable` on
  failed GitHub queries, awaits rejected `System.OpenExternal` promises with an error
  toast, reports option diagnostics as a warning toast, and documents that seeded skill
  state stays in memory per session.
- Desktop action plugins handle disposal, preserve process failure causes, use generic
  toast messages, share labels and default link icons, and remove unused helpers;
  terminal comments and architecture docs describe focusing existing iTerm2 sessions.
- `links` awaits `System.OpenExternal` so rejected promises show the generic error toast,
  and reports invalid-option diagnostics with a warning toast.
- Check and release scripts fail on non-`ENOENT` errors, parse `-v` SemVer tags and
  trailing newlines, validate `plugin.toml` contract/entry, add parser tests, and
  workflows pin actions to commit SHAs and scope OIDC permissions to publishing.
- Desktop GUI plugins now vendor canonical `src/desktop.ts` copies from
  `packages/gui-shared` via `pnpm sync:gui-shared`, removing duplicated remote parsers;
  `pnpm check:gui` fails when a copy drifts. `terminal`, `vscode`, `pull-requests`,
  `issues` and `repository` share one total 10-second or 8-second timeout budget across
  sequential attempts, and action plugins await rejected `System.OpenExternal` promises.
- `desktop-sidebar` pull request cards keep the icon and `#number` visible while the title
  collapses with an ellipsis when the sidebar narrows.
- Core plugin option and diagnostic registries are scoped by `locationScope(ctx)` so
  multiple OpenCode locations in one server process do not overwrite each other; per-
  session state stays keyed by session ID.
- `vscode` path resolution now matches the macOS-only plugin contract: only absolute
  POSIX session directories are accepted, and the unused relative subpath and Windows
  path logic was removed.
- Removed unused `resolveToolPath`, `relativeToolPath` and `matchAnyGlob` helpers from
  `packages/core`.
- `terminal` and `vscode` declare `os = ["macos"]` in their manifests so Desktop does
  not load them on unsupported platforms.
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
- The `vscode` Desktop button falls back to `open -a "Visual Studio Code"` when the `code`
  CLI returns a non-ok result, reports a rejected `Process.RunAsync` call as an error
  toast instead of falling back, and tolerates missing process output fields instead of
  throwing.
- The `desktop-sidebar` plugin retries missing branch/repository data, queues refreshes
  instead of dropping them, ignores stale refresh results, releases loaders and
  subscriptions on errors or disposal, and keeps the pull-request switch lock through the
  refresh. It shows loading/unknown issue states and unavailable failed queries instead of
  `open`/`detached`/`None`, validates GitHub action links before opening them, and does
  not hide fork pull-request cards by branch name alone.
- The `terminal` plugin restricts path validation to POSIX absolute paths and rejects
  Windows drive and UNC paths, matching its macOS-only scope.
- The `vscode` plugin rejects relative session directories instead of resolving them
  against the Desktop process cwd.
- The `desktop-sidebar` shows `Unavailable` for Pull request, Merge, Checks and Commits
  when the branch query fails instead of `None`.
- The `desktop-sidebar` GitHub remote parser strips credentialed HTTPS userinfo and SSH
  ports and matches `.git` case-insensitively; the `issues` and `pull-requests` URL
  builders reject credential-bearing repository URLs.
- `desktop-sidebar` rejects `.`/`..` segments in GitHub repository names and PR/issue
  paths instead of building URLs or `gh --repo` arguments with them.
- The `desktop-sidebar` GitHub panel hides its whole section, including the branch row,
  when the current branch's pull request is merged, leaving only the open pull request
  cards.
- Cross-repository fork PR cards in `desktop-sidebar` run `gh pr checkout` even when the
  head branch name matches the current branch.
- The `desktop-sidebar` plugin refreshes the GitHub details, linked issue and open pull
  request cards after a successful session execution, so PR changes and tags appear
  without closing and reopening the sidebar.
- The `desktop-sidebar` plugin refreshes GitHub data after a GUI hot reload during a
  branch switch through the pull request cards, so the PR details, changes and tags
  recover without closing and reopening the sidebar.
- The `issues` and `pull-requests` plugins reject Windows drive paths such as
  `C:/repo/project` instead of treating them as SCP remotes.
- The `git` plugin requires the catalog skill `git-safe` (not `safe-git`) for destructive
  commands.
- `policy` blocks a second orchestrator regardless of which orchestrator loaded first.
- `doctor` detects malformed `## Composition` blocks regardless of heading case.
- `policy` now honors the orchestrator `max-depth` and supports a `maxDepth` override.
- The release workflow runs the test suite before publishing.
- `doctor` only treats line-start `## Composition` headings as composition blocks,
  matching the parser.
- `path` combines warnings for all rules matched by one tool call into a single
  instruction instead of overwriting earlier warnings.
- `policy` now honors `maxDepth: 0` instead of silently falling back to composition/default depth.
- `require` approves a session after a completed `raulmoracode-mode` skill load even when
  another plugin already marked that skill loaded.
- `git` command classification now treats bare `git stash`, `git bundle create`/
  `unbundle` and `git archive` writes as mutating, catches `push --mirror`/`--prune`,
  `worktree remove -f`, `branch -d -f`/`-df` and clustered checkout force flags as
  destructive, and keeps only `git bundle list-heads`/`verify` and `git archive --list`
  read-only.
- The `desktop-sidebar` merge icon path now matches the provided GitHub merge mark.

[Unreleased]: https://github.com/raulmoracode/raulmoracode-plugins/commits/main
