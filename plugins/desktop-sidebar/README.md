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
  separate `PR tags` and `Issue tags` rows rendered in their GitHub label colors. Pull
  request and issue titles are bold in the primary text color, and the branch name wraps
  in full within the row instead of truncating. Issue
  state shows `loading` or `unknown` until a state is known instead of assuming `open`,
  and failed branch or pull request queries show `Unavailable` instead of `detached` or
  `None`. The `Branch`, `Pull request`, `Issue` and `Merge` rows show the local
  `icons/branch.svg`, `icons/pull-request.svg`, `icons/issue.svg` and `icons/merge.svg`
  icons beside their labels, the `Checks`, `Commits` and `Changes` rows show the local
  `icons/check.svg`, `icons/commit.svg` and `icons/changes.svg` icons, and the `PR tags`
  and `Issue tags` rows show the local `icons/tag.svg` icon. When the current branch has
  a pull request or a linked
  issue, an `Open pull request` or `Open issue` button opens it in the browser using the
  local `icons/pull-request.svg` and `icons/issue.svg` icons; links are validated as GitHub
  `http`/`https` URLs without credentials before opening. Buttons are hidden when there
  is no active branch or the matching link does not exist. A merged pull request hides the
  whole GitHub section, including the branch row, leaving only the open pull request cards.
- Pull requests: the repository's other open pull requests listed as simple cards
  showing the pull request icon before the title on the left, its number (`#number`) at
  the far right, and a border color that reflects mergeable status (`Mergeable`,
  `Conflicts` or `Checking`). The cards appear below the GitHub section, hiding the
  current branch's PR card, with loading, empty, error and refresh states. Clicking a
  card runs `gh pr checkout <number>` to switch to that pull request's branch and
  refreshes the branch and GitHub details so the GitHub section shows that branch's
  information.

The panel is selected automatically whenever the session side sidebar opens (the collapsible
preview sidebar), and stays available as a tab. Direct Terminal, VS Code, link, Pull
requests, Issues and Repository action buttons come from their own plugins in the sidebar
header (`session.panel.end`).

## How it works

- Reads the routed session through `Sessions.Get`, `Models`, `Server.Resource` and
  `Process.RunAsync` (git/gh); links open with `System.OpenExternal`.
- Reads pull request metadata (title, draft, mergeability, review decision, checks,
  additions/deletions, files, commits, refs, labels), compares base...head with the GitHub
  compare API for ahead/behind counts and reads issue state/title/labels. For the
  current branch it uses `gh pr list`; open pull requests for the cards come from
  `gh pr list --state open --limit 100 --json number,title,headRefName,isCrossRepository,mergeable`.
  Cards map `mergeable` to `Mergeable`, `Conflicts` or `Checking` with semantic theme
  tokens and show it in the card border color and accessible name. Cross-repository
  (fork) pull requests are not hidden by branch name alone; only the current pull
  request number hides a fork card.
- Clicking an open pull request card runs `gh pr checkout <number>` through
  `Process.RunAsync` with an argument array, reports failures with a toast and refreshes
  the branch, repository, PR, issue and card data on success. A same-repository card whose
  head branch is already checked out refreshes its data instead; fork cards always run
  checkout. The switching lock stays held until the branch refresh finishes so another
  card cannot switch concurrently.
- Follows skill events (`session.skill.activated`, `session.execution.started`,
  `session.execution.succeeded`) and `vcs.branch.updated`, disconnecting subscriptions
  and cancelling timers on `ctx.Disposing`. Loaders ignore stale results after a newer
  refresh, retry queued loads, and always release their loading guards.
- A successful session execution refreshes the current pull request, linked issue and
  open pull request cards while the sidebar is open; the refresh button reloads the same
  data on demand and retries missing or failed branch/repository data.
- A small loop watches `Layout.RegionOpen` so a closed→open transition selects this panel
  when it is not already visible and refreshes the cached GitHub data. The first
  observation on mount or hot reload does not override a panel the user already selected.
- A short post-start reload refreshes the routed session's GitHub data after a GUI hot
  reload while the sidebar is open, so branch switches that reload the plugin still update
  the PR details and cards.
- Seeded skill state is persisted back to the per-session store, and a new user turn
  resets the list.
- Declares the `process` capability for git/gh launches; GUI code avoids Node built-ins
  and `Intl`.

## Options

```json
{
  "plugins": [
    {
      "package": "../plugins/desktop-sidebar",
      "options": {
        "ignore": ["code"],
        "showOrchestrator": true
      }
    }
  ]
}
```

- `ignore` (`string[]`, default `[]`): skill names to hide from the Skills section.
  Entries are trimmed and deduplicated; non-string and empty entries are ignored.
- `showOrchestrator` (`boolean`, default `false`): when `true`, includes the
  `raulmoracode-mode` orchestrator in the Skills section; otherwise it is hidden.

Invalid `ignore` entries and a non-boolean `showOrchestrator` value are discarded and
reported with a Desktop warning toast at plugin load. Because this is a Desktop GUI-only
plugin, those option diagnostics are not visible to the server `/doctor` command.

## Package

- Name: `@raulmoracode/opencode-desktop-sidebar`
- Plugin ID: `raulmoracode-sidebar`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Pure helpers live in `src/` split by section (`shared.ts`, `usage.ts`, `skills.ts`,
  `github.ts`, `pull-requests.ts`), with `src/logic.ts` as the barrel; they are unit
  tested per section under `test/`.
