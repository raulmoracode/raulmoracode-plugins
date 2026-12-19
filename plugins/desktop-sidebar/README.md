# desktop-sidebar

OpenCode Desktop plugin that shows the sidebar plugins' live session info together in one
panel, so opening the session sidebar shows it directly without selecting tabs or
clicking cards.

## What it shows

- Context usage: progress bar, percentage, used tokens, context window and session cost.
- Session Tokens: total tokens, cost and per-model rows (up to 10 plus `+N more`).
- Skills: the skills activated in the current (or latest) turn, remaining visible after the
  turn stops until a new turn starts; `ignore` and `showOrchestrator` options apply.
- GitHub: branch, pull request number/state/title, checks summary, merge/review status,
  change size, commits ahead/behind the base branch, issue number/state/title and
  separate `PR tags` and `Issue tags` rows rendered in their GitHub label colors. When a
  pull request is selected from the `Pull requests` panel, the GitHub section loads that
  pull request's details instead of the current branch's PR and shows its head/base
  branch (`PR branch`). Action
  buttons open the pull request (or open GitHub's
  compare page to create one when no PR is selected or exists) and the linked issue using
  the local `icons/pull-request.svg` and `icons/issue.svg` icons.

The panel is selected automatically whenever the session side sidebar opens (the collapsible
preview sidebar), and stays available as a tab. Direct VS Code, link and Repository action
buttons come from their own plugins in the sidebar header (`session.panel.end`).

## How it works

- Reads the routed session through `Sessions.Get`, `Models`, `Server.Resource` and
  `Process.RunAsync` (git/gh); links open with `System.OpenExternal`.
- Reads pull request metadata (title, draft, mergeability, review decision, checks,
  additions/deletions, files, commits, refs, labels), compares base...head with the GitHub
  compare API for ahead/behind counts and reads issue state/title/labels. For the
  current branch it uses `gh pr list`; when a pull request is selected from the `Pull
  requests` panel it reads it with `gh pr view` for the matching repository.
- Follows the host `Live.Changed` signal from `Contracts.Use` for the
  `raulmoracode-pull-requests.selection` contract (`Get()`, `Current()` and
  `Changed.Connect`) to switch the displayed pull request and its linked issue; the
  provider re-publishes the contract on each selection change. Ignores a selection from
  another repository and disconnects contract listeners on disposal.
- Follows skill events (`session.skill.activated`, `session.execution.started`,
  `session.execution.succeeded`) and `vcs.branch.updated`.
- A small loop watches `Layout.RegionOpen` so a closed→open transition selects this panel
  when it is not already visible and refreshes the cached GitHub data.
- Declares the `process` capability for git/gh launches; GUI code avoids Node built-ins
  and `Intl`.

## Package

- Name: `@raulmoracode/opencode-desktop-sidebar`
- Plugin ID: `raulmoracode-sidebar`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Pure helpers live in `src/logic.ts` and are unit tested in `test/logic.test.ts`.
