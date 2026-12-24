# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.1] - 2026-12-24

### links

- Updated the default `Skills catalogue` button URL to
  `https://skills.raulmoracode.com/catalogue.html`.

### Repository

- Updated the skills catalog URL to `https://skills.raulmoracode.com/` in the
  repository configuration and installation documentation.

## [0.1.0] - 2026-12-22

First public release of all 13 plugins, each versioned independently.

### require

- Requires the `raulmoracode-mode` skill before file changes (`write`, `edit`,
  `apply_patch`) and `subagent`/`task` launches.
- Prefixes prompts with `@raulmoracode-mode` when missing, injects the orchestrator into
  child sessions, and prefixes subagent prompts.
- Fails closed when the skill or catalog is unavailable, records diagnostics for
  malformed catalog data, recovers from synchronous catalog failures, and restarts a
  fresh catalog load after each prompt invalidation.
- Approves a session after a completed `raulmoracode-mode` skill load even when another
  plugin already marked the skill loaded; tolerates malformed prompt and tool events.

### policy

- Enforces one orchestrator per session, the orchestrator `max-depth` (with `maxDepth`
  override, including `0`), and the support budget in `warn` or `block` mode.
- Treats the first non-orchestrator skill as primary and later ones as supports; excludes
  every orchestrator from primary/support counts.
- Reserves pending skill admissions synchronously before awaited checks, validates
  prompt-selected skills against loaded and pending skills, and releases reservations on
  rejection or settlement; the admission protocol is modeled in `specs/SkillGate.tla`.
- Registers only normalized effective options and records invalid option values,
  session-lookup failures and warning-write failures as diagnostics while fail-open
  behavior remains intact.

### path

- Maps glob rules to required skills for `write`, `edit` and every file in an
  `apply_patch` payload; uses the first matching rule per file.
- Warns by default or rejects with `mode: "block"`; fails open when a skill is unknown or
  the catalog fails, registers invalid rules as diagnostics, and combines warnings for
  all matched rules into one instruction.

### doctor

- Adds `/doctor`, an offline command validating duplicate skill IDs, missing content,
  malformed `## Composition` blocks (including case-insensitive headings), required
  skills, invalid `path` rules and rules referencing unknown skills.
- Reports discarded option values and advisory failures as `[warn]` diagnostics scoped by
  location, reports active plugins and policy mode, and never throws when sending the
  report fails.

### usage

- Records prompt-selected and tool-loaded skills plus recent tool errors in local
  `ctx.storage`, deduplicates skill events per session and skill, retries failed skill
  writes, and applies `retentionDays` and `maxEvents`.
- Adds `/usage` with per-skill counts, recent errors and retained tool errors grouped by
  tool count.
- Redacts credentials, URL userinfo, authorization values and common token/key patterns
  from stored errors; rejects malformed stored events and records storage failures as
  diagnostics without failing tool calls.

### git

- Adds a persistent session reminder and gates shell commands: read-only git is allowed by
  default, mutating git and `gh` commands require `git-workflow`, and destructive commands
  also require `git-safe`.
- Classifies chained commands, subshell and command substitutions, wrappers such as
  `sudo`/`env`/`time`/`command`, `git -C`, common `gh` namespaces, `restore`/`checkout`/
  delete refspecs, `stash`, `bundle`, `archive`, push mirrors/prunes and force flags.
- Keeps credentials and raw arguments out of error labels, retries failed reminders, and
  records discarded invalid options and failed reminder writes as diagnostics.

### terminal

- Adds a Desktop sidebar-header button (slot order 20) that opens the session folder in
  iTerm2, falling back to macOS Terminal, via `Process.RunAsync` with a shared 10-second
  timeout budget.
- Focuses an existing iTerm2 session only when folder and git branch match (tagged with
  `user.RAULMORACODE_BRANCH`), reuses the startup window when iTerm2 was not running, and
  opens a new default-profile window with `cd <quoted path>` otherwise; non-git or detached
  folders keep folder-only matching.
- Accepts absolute POSIX paths only, declares `process` and `os = ["macos"]`, uses a
  per-session/per-directory busy guard, handles disposal, and shows generic actionable
  errors instead of raw output.

### vscode

- Adds a Desktop sidebar-header button (slot order 30) that opens the session folder in
  Visual Studio Code.
- Prefers the `code` CLI and falls back to `open -a "Visual Studio Code"` only when the
  CLI is missing or returns non-ok; a rejected `Process.RunAsync` reports an error toast
  without retrying the fallback.
- Accepts absolute POSIX paths only, declares `process` and `os = ["macos"]`, uses a
  shared 10-second timeout budget, a per-session/per-directory busy guard, disposal
  handling and generic error toasts; ships `icons/vscode.svg`.

### links

- Adds direct external-link buttons to the Desktop sidebar header (slot order 40) using
  `System.OpenExternal`, declaring no capabilities.
- Ships default buttons for the skills catalogue (`book.svg`), OpenCode console
  (`opencode.svg`) and GitHub profile (`person.svg`), with `arrow-up-right` for other
  links.
- Accepts `options.links` entries with a required label (1-60 characters) and absolute
  credential-free `http:`/`https:` URL, drops invalid/duplicate entries and entries beyond
  the 10-link limit, supports an explicit empty array to hide buttons, and surfaces
  discarded options in a warning toast.
- Suppresses error toasts after disposal and awaits rejected `System.OpenExternal`
  promises with a generic error toast.

### pull-requests

- Adds a Desktop sidebar-header button (slot order 48) that resolves the project repository
  from `git remote get-url origin`, falls back to `gh repo view --json url`, and opens the
  pull requests page with `System.OpenExternal`.
- Rejects missing, invalid, Windows drive-path or credential-bearing repository URLs;
  uses `Process.RunAsync` with argument arrays and an 8-second shared timeout budget;
  declares `process`; handles disposal and busy state; shows generic error toasts; ships
  `icons/pull-request.svg`.

### issues

- Adds a Desktop sidebar-header button (slot order 49) that resolves the project repository
  (git origin, then `gh repo view`) and opens the issues page with `System.OpenExternal`.
- Rejects invalid, Windows drive-path or credential-bearing repository URLs; declares
  `process`; uses the shared timeout budget; handles disposal and busy state; shows
  generic error toasts; ships `icons/issue.svg`.

### repository

- Adds a Desktop sidebar-header button (slot order 50) that resolves the project repository
  from `git`/`gh` and opens it with `System.OpenExternal`; ships `icons/github.svg`.
- Converts SSH, `ssh://`, `git://` and HTTPS remotes to web URLs, strips credentials,
  `.git` suffixes and trailing slashes, rejects non-web/invalid remotes and dot segments,
  falls back to `gh repo view --json url`, and declares `process`.

### desktop-sidebar

- Adds one consolidated Desktop `Sidebar` panel (contract 1.22, `process` capability) with
  Context usage, Session Tokens, Skills, GitHub details and other open pull request cards;
  selects the panel automatically when the sidebar opens without overriding a user-picked
  panel after mount/hot reload.
- Shows PR/issue titles, checks, merge/review status, change size, commits ahead/behind,
  PR/issue numbers and tag rows with local icons; hides the whole GitHub section when the
  current branch's PR is merged; hides `Open pull request`/`Open issue` buttons when no
  matching link exists.
- Lists other open pull requests as cards with icon and `#number`, hides the current
  branch's PR, refreshes cards when the open list changes while visible (30-second poll,
  no manual refresh button), and runs `gh pr checkout <number>` on card selection to switch
  branches and refresh GitHub data.
- Preserves cached GitHub data while refreshing, retries failed branch/repository
  directories, clears stale branch/PR/issue caches after branch switches or merges,
  sequences branch and card refreshes without epoch races, and handles repeated
  session/branch/GitHub refresh events, disposal and stale results.
- Tracks only skills active in the current execution, resets on new turns, sweeps inactive
  session state every 10 seconds, persists seeded skill state, supports `ignore` and
  `showOrchestrator` options with warning-toast diagnostics, and shares pure helpers split
  by section in `src/`.

### Repository and tooling

- pnpm workspace with 13 independent plugin packages, shared runtime `packages/core`
  (bundled into server plugins) and vendored canonical GUI helpers from
  `packages/gui-shared` (`pnpm sync:gui-shared`, `pnpm check:gui`).
- esbuild plugin bundles in `dist/`; server plugins export `@opencode/plugin` as an
  optional peer dependency; Desktop GUI plugins export `./gui-experimental`.
- `pnpm check` runs lint, typecheck, Vitest, GUI check, manifest validation, release
  metadata check and build; `pnpm check:tla` runs the pinned/checksum-verified TLA+ tools
  v1.8.0 model check with Java 21; `pnpm check:desktop` is a native macOS plugin-index
  smoke check; CI and the release workflow run the TLA+ check, and the release workflow
  runs all checks before publishing.
- Per-plugin release metadata (`repository` and `version`), `<plugin>-v<semver>` tags,
  manual release dispatch with `dry_run`, npm provenance publishing, Dependabot updates,
  and a full release/rollback runbook in `CONTRIBUTING.md`.
- Every published plugin ships the root MIT `LICENSE`; `pnpm check:manifests` validates
  manifests, entrypoints, packaged files, `plugin.toml` fields, unique IDs, plugin order
  and the root-matching license; `pnpm check:release` validates repository metadata and
  versions.
- Root README installation guide and plugin README npm examples, Desktop requirements,
  limits and skills catalog guidance; plugin `AGENTS.md`, architecture docs, ADR-0001,
  security policy, code ownership, Biome, editor config, Node pinning, husky/commitlint
  and the shared dependency catalog.
- Removed the terminal-sidebar plugins (`context`, `tokens`, `skills`, `branch`) and
  terminal-sidebar entrypoints; all remaining Desktop GUI plugins target OpenCode Desktop.
- Added Core session state, skill composition parsing, glob matching, tool-input
  normalization, git/GitHub command classification, shared plugin options and bounded
  credential-redacted diagnostics scoped by location, plus a mock context and test suite.

[Unreleased]: https://github.com/raulmoracode/raulmoracode-plugins/commits/main
[0.1.1]: https://github.com/raulmoracode/raulmoracode-plugins/releases/tag/links-v0.1.1
[0.1.0]: https://github.com/raulmoracode/raulmoracode-plugins/releases
