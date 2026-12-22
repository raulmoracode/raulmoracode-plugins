# desktop-sidebar

OpenCode Desktop plugin that shows the sidebar plugins' live session info together in one
panel, so opening the session sidebar shows it directly without selecting tabs or
clicking cards.

## What it shows

- Context usage: progress bar, percentage, used tokens, context window and session cost.
- Session Tokens: total tokens, cost and per-model rows (up to 10 plus `+N more`).
- Skills: the skills activated during the currently active execution; the list clears when
  the execution finishes or the session becomes idle, a periodic sweep prunes inactive
  session state, and `ignore` and `showOrchestrator` options apply.
- GitHub: branch, pull request number/state/title, checks summary, merge/review status,
  change size, commits ahead/behind the base branch, issue number/state/title and
  separate `PR tags` and `Issue tags` rows rendered in their GitHub label colors. Pull
  request and issue titles are bold in the primary text color and right-aligned in their
  rows; the Pull request and Issue rows keep their number/state beside the row label
  while the bold title truncates at the far right where the number used to sit. Open PR
  and issue labels show just `#N` (drafts `#N (draft)`), while closed states keep their
  suffix. The branch name uses the same bold, right-aligned, truncated style so it
  collapses with an ellipsis when the sidebar narrows. The Merge and Changes rows appear
  above Branch. While the branch is loading, the Branch and Issue rows show `…`; once the
  branch is known, issue state shows `#N (loading)` or `#N (unknown)` until a state is
  known instead of assuming `open`, and failed branch or pull request queries show
  `Unavailable` instead of `detached` or `None`. The `Branch`, `Pull request`, `Issue`
  and `Merge` rows show the local `icons/branch.svg`, `icons/pull-request.svg`,
  `icons/issue.svg` and `icons/merge.svg` icons beside their labels, the `Checks`,
  `Commits` and `Changes` rows show the local `icons/check.svg`, `icons/commit.svg` and
  `icons/changes.svg` icons, and the `PR tags` and `Issue tags` rows show the local
  `icons/tag.svg` icon. When the current branch has a pull request or a linked issue, an
  `Open pull request` or `Open issue` button opens it in the browser using the local
  `icons/pull-request.svg` and `icons/issue.svg` icons; links are validated as GitHub
  `http`/`https` URLs without credentials before opening. Buttons are hidden when there
  is no active branch or the matching link does not exist. A merged pull request hides the
  whole GitHub section, including the branch row, leaving only the open pull request cards.
- Pull requests: the repository's other open pull requests listed as simple cards
  showing the pull request icon before the title on the left and its number (`#number`)
  at the far right. The title collapses with an ellipsis when the sidebar narrows while
  the icon and number stay visible. The cards appear below the GitHub section, hiding the
  current branch's PR card, with loading, empty and error states; while the sidebar is
  visible the open list is checked periodically and the cards update only when the list
  changes. There is no refresh button. Clicking a card runs `gh pr checkout <number>` to
  switch to that pull request's branch and refreshes the branch and GitHub details so the
  GitHub section shows that branch's information.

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
  `gh pr list --state open --limit 100 --json number,title,headRefName,isCrossRepository`.
  Cross-repository (fork) pull requests are not hidden by branch name alone; only the
  current pull request number hides a fork card.
- Clicking an open pull request card runs `gh pr checkout <number>` through
  `Process.RunAsync` with an argument array, reports failures with a toast and refreshes
  the branch, repository, PR, issue and card data on success. A same-repository card whose
  head branch is already checked out refreshes its data instead; fork cards always run
  checkout. The switching lock stays held until the full derived branch refresh finishes so
  another card cannot switch concurrently.
- Follows skill and execution state events (`session.skill.activated`, `session.status`,
  `session.idle`, `session.execution.started`, `session.execution.succeeded`,
  `session.execution.failed`, `session.execution.interrupted`) and `vcs.branch.updated`,
  disconnecting subscriptions and cancelling timers on `ctx.Disposing`. Loaders ignore
  stale results after a newer refresh, retry queued loads, and always release their
  loading guards. Refreshes keep
  cached values visible while reloading so transient failures keep known-good data;
  branch-scoped cached pull request and issue data is cleared only when the branch
  actually changes, and issue cache entries are pruned when the repository or branch
  changes.
- A successful session execution re-reads the current branch and refreshes the current
  pull request, linked issue and open pull request cards while the sidebar is open;
  branch refresh runs before the cards load so a branch change cannot discard the card
  result through an epoch race, and an external branch switch or merge clears the old
  branch's cached PR/issue data. While the sidebar is visible, a
  30-second check compares the open pull request list with the cached list and updates the
  cards only when it changes (new, removed or updated PRs); it is skipped when the sidebar
  is closed or no session is routed.
- A small loop watches `Layout.RegionOpen` so a closed→open transition selects this panel
  when it is not already visible and refreshes the cached GitHub data, including routed
  and previously failed directories. The first
  observation on mount or hot reload does not override a panel the user already selected.
- A short post-start reload refreshes the routed session's GitHub data after a GUI hot
  reload while the sidebar is open, so branch switches that reload the plugin still update
  the PR details and cards.
- Skill state is kept in an in-memory per-session map only while the session is active,
  re-seeded from messages for the active execution, and swept periodically to prune
  inactive session state; an execution start clears the previous turn's list.
- Declares the `process` capability for git/gh launches; GUI code avoids Node built-ins
  and `Intl`.

## Install

Requires OpenCode 2.0 or newer and OpenCode Desktop. Add the published package to the
`plugins` array in your project or global `opencode.json(c)`:

```json
{
  "plugins": ["@raulmoracode/opencode-desktop-sidebar"]
}
```

See the [installation guide](../../README.md#install) for Desktop requirements and
limits.

## Options

```json
{
  "plugins": [
    {
      "package": "@raulmoracode/opencode-desktop-sidebar",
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
reported with a Desktop warning toast at plugin load, listing the first three diagnostics
and a `(+N more)` count when there are more. Because this is a Desktop GUI-only plugin,
those option diagnostics are not visible to the server `/doctor` command.

## Package

- Name: `@raulmoracode/opencode-desktop-sidebar`
- Plugin ID: `raulmoracode-sidebar`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Pure helpers live in `src/` split by section (`shared.ts`, `usage.ts`, `skills.ts`,
  `github.ts`, `pull-requests.ts`), with `src/logic.ts` as the barrel; they are unit
  tested per section under `test/`. The generated `src/desktop.ts` barrel and
  `src/desktop/*.ts` modules are shared helpers synced from
  `packages/gui-shared/src/desktop.ts` and `packages/gui-shared/src/desktop/*.ts`; do not
  edit them by hand.
