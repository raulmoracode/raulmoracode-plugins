# desktop-sidebar

OpenCode Desktop plugin that shows the sidebar plugins' live session info together in one
panel, so opening the session sidebar shows it directly without selecting tabs or
clicking cards.

## What it shows

- Context usage: progress bar, percentage, used tokens, context window and session cost.
- Session Tokens: total tokens, cost and per-model rows (up to 10 plus `+N more`).
- Skills: the skills activated in the current (or latest) turn, remaining visible after the
  turn stops until a new turn starts; `ignore` and `showOrchestrator` options apply.
- GitHub: branch, pull request number and state, issue number and state and a `Tags` row with the
  deduplicated labels from the pull request and issue rendered in their GitHub label
  colors, plus buttons to open each link using the local `icons/pull-request.svg` and
  `icons/issue.svg` icons.

The panel is selected automatically whenever the session side sidebar opens (the collapsible
preview sidebar), and stays available as a tab. Direct VS Code, link and Repository action
buttons come from their own plugins in the sidebar header (`session.panel.end`).

## How it works

- Reads the routed session through `Sessions.Get`, `Models`, `Server.Resource` and
  `Process.RunAsync` (git/gh); links open with `System.OpenExternal`.
- Follows skill events (`session.skill.activated`, `session.execution.started`,
  `session.execution.succeeded`) and `vcs.branch.updated`.
- A small loop watches `Layout.RegionOpen` so a closed→open transition selects this panel
  when it is not already visible.
- Declares the `process` capability for git/gh launches; GUI code avoids Node built-ins
  and `Intl`.

## Package

- Name: `@raulmoracode/opencode-desktop-sidebar`
- Plugin ID: `raulmoracode-sidebar`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Pure helpers live in `src/logic.ts` and are unit tested in `test/logic.test.ts`.
