# desktop-sidebar

## What it does

Contributes one `Sidebar` panel to the OpenCode Desktop session side sidebar combining
Context usage, Session Tokens, Skills, GitHub info and cards for the other open pull
requests. It is selected automatically when the sidebar opens so the info is visible
without extra clicks.

## Entrypoint

- Package: `@raulmoracode/opencode-desktop-sidebar`
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, plugin id `raulmoracode-sidebar`, contract
  `1.22`, capability `process`.
- Package entrypoint: `plugin.toml` (`./gui-experimental`)

## Invariants

- Keep the panel content visible directly when the sidebar opens; do not add a launcher
  card or wrap info behind a button/menu.
- Keep the panel selected on a closed→open transition of the session side region, without
  overriding a panel the user picks while the sidebar is open. Do not override a
  user-selected panel on the first observation after mount/hot reload. Stop the watcher
  and disconnect event subscriptions on `ctx.Disposing`.
- Keep GUI code free of Node built-ins and `Intl`; pure helpers live in `src/` split by
  section (`shared.ts`, `usage.ts`, `skills.ts`, `github.ts`, `pull-requests.ts`), with
  `src/logic.ts` as the barrel re-exporting them, and are unit tested under `test/`.
  `src/desktop.ts` and `src/desktop/*.ts` are generated shared helpers synced from
  `packages/gui-shared/src/desktop.ts` and `packages/gui-shared/src/desktop/*.ts`; do not
  edit them by hand.
- Keep only `process` as a capability; links use `System.OpenExternal`, not a browser
  launcher command. Keep the GitHub `Branch`, `Pull request`, `Issue`, `Merge`, `Checks`,
  `Commits`, `Changes`, `PR tags` and `Issue tags` row labels on the local
  `icons/branch.svg`, `icons/pull-request.svg`, `icons/issue.svg`, `icons/merge.svg`,
  `icons/check.svg`, `icons/commit.svg`, `icons/changes.svg` and `icons/tag.svg` icons,
  and the GitHub panel buttons on the local `icons/pull-request.svg` and
  `icons/issue.svg` icons.
- Read messages through `Server.Resource` with the API limit `200` (the maximum); use
  session totals for token totals and newest-page rows for per-model breakdown.
- Read pull request metadata with `gh pr list --json number,url,state,labels,title,isDraft,mergeable,reviewDecision,statusCheckRollup,additions,deletions,changedFiles,commits,baseRefName,headRefName`; read ahead/behind counts from `gh api repos/<owner>/<repo>/compare/<base>...<head>` and issue data with `gh issue view --json state,labels,title`.
- In the GitHub section, render the Merge and Changes rows above the Branch row (after
  Checks/Commits); keep Merge visible when a PR exists or its query is unavailable and
  Changes only for a real PR.
- Show pull request and issue titles in bold and truncated, right-aligned at the far right
  of their rows (grow, shrink, minW: 0, truncate, textAlign: end) with the row
  number/state beside the row label; open PR and issue labels omit the `(open)` suffix
  (`#N`, or `#N (draft)` for drafts) while closed/loading/unknown states keep their
  suffix; show the branch name in the same bold, right-aligned, truncated title style
  (size 11, weight bold, color text-base, grow, shrink, minW 0, truncate, textAlign end)
  so it collapses with an ellipsis when the sidebar narrows; show checks (`✓ N/N`, `× N failing`,
  `… N pending`), merge/review status, change size and commits ahead/behind when a PR
  exists. While the branch is loading, show `…` on both the Branch and Issue rows; once
  the branch is known, issue state must render `#N (loading)` or `#N (unknown)` when not
  known, never as `open`. Failed branch/PR queries must not render as `detached`/`None`
  when avoidable. A failed branch query marks the Pull request, Issue, Merge, Checks and
  Commits rows `Unavailable`; a failed PR query with a known branch marks the Pull
  request, Merge, Checks and Commits rows `Unavailable`.
- Parse GitHub remotes with credentials stripped, SSH/git ports dropped, nested paths
  rejected, and `.git` matched case-insensitively; reject `.`/`..` segments in GitHub
  repository and PR URL parsing and `githubActionLinks`; validate `githubActionLinks` as
  credential-free GitHub `http`/`https` PR/issue URLs before `System.OpenExternal`.
- Show the two GitHub action buttons only when a branch is active and the matching pull
  request or linked issue URL exists; never show `Create pull request` or
  `No linked issue`.
- Treat a merged pull request as absent on its branch: hide the entire GitHub section
  including the branch row, PR and issue details, tags and action buttons, leaving only
  the open pull request cards.
- Show the other open pull requests as simple cards below the GitHub section, hiding
  the current branch's PR card, showing the local `icons/pull-request.svg` icon before
  the title on the left and `#<number>` at the far right, with the number included in
  the accessible card name, read with
  `gh pr list --state open --limit 100 --json number,title,headRefName,isCrossRepository`,
  with loading, empty and error states. Let the card title shrink and truncate
  (`grow`, `shrink`, `minW: 0`) so narrow sidebars ellipsize it while the icon and number
  stay visible. Hide a card by branch name only for
  same-repository PRs; hide a cross-repository (fork) PR card only by current PR number.
  Keep cards keyboard reachable with a button role and accessible name and use semantic
  theme tokens.
- Clicking a card must switch to that PR's branch with `gh pr checkout <number>` through
  `Process.RunAsync` and an argument array, show a toast on failure, and refresh the
  branch, repository, PR, issue and card data on success so the existing GitHub section
  shows that branch's PR details. Keep the switching lock until the full derived refresh
  finishes and always release it.
- Show pull-request labels and issue labels in separate `PR tags` and `Issue tags` rows
  using each label's GitHub hex color and a contrasting text color, with the local
  `icons/tag.svg` icon beside each row label.
- Refresh cached GitHub data on a closed→open transition of the session side region,
  after a successful session execution while the sidebar is open, and after a GUI hot
  reload while the sidebar is open, so PR creation, branch switches and updates appear
  without reopening the sidebar. Do not add a refresh button to the `Pull requests`
  section header: while the sidebar is visible, a 30-second poll checks the open pull
  request list with `sameOpenPullRequests` and updates the cards only when the list
  changes (new, removed or updated PRs). Skip the check when the sidebar is closed or no
  session is routed, and cancel the poll timer on `ctx.Disposing`. Refresh retries
  missing/null branch and repository data as well as failed and routed directories, the
  PR and the cards, queues loads instead of dropping refreshes, ignores stale results
  from older refreshes, and preserves cached values while refreshing so transient failures
  keep known-good values. Every GitHub refresh re-reads the current branch instead of
  trusting a cached branch string, so an external branch switch or merge clears the old
  branch's cached PR/issue data; branch refresh finishes before the cards load so a branch
  change cannot discard the card refresh through an epoch bump. Clear branch-scoped cached
  pull request and issue data only
  when the branch actually changes, and prune issue cache entries when the repository or
  branch changes. Read the `vcs.branch.updated` directory from `event.location.directory`
  first and fall back to the other location fields or all known directories only when
  absent. Clicking a same-repository card
  whose branch is already current still refreshes its data; cross-repository (fork) cards
  always run `gh pr checkout`.
- Show only skills in use during the currently active execution, kept per session: treat
  `session.status` (`busy`/`retry`) and `session.execution.started` as active, and
  `session.status` (`idle`), `session.idle`, `session.execution.succeeded`,
  `session.execution.failed` and `session.execution.interrupted` as inactive, clearing the
  visible list and inactive state. On execution start clear the previous turn's state and
  block message seeding while the rendered `messagesVersion` stays unchanged so a stale
  message page cannot restore the previous turn; seed from messages and skill events
  while active (return unchanged when there is no user message) and respect
  `ignore`/`showOrchestrator`. Run a 10-second sweep to prune inactive session state and
  notify when it removes data; cancel the sweep timer on `ctx.Disposing`. Invalid
  `ignore` entries
  and a non-boolean `showOrchestrator` must be reported with a Desktop warning toast via
  `inspectIgnore` (listing the first three diagnostics plus a `(+N more)` count when there
  are more) rather than dropped silently; Desktop-only options are outside server
  `/doctor`.
- Never log prompts, file content, URLs or credentials.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-desktop-sidebar typecheck
pnpm test
pnpm check:gui
pnpm build
opencode plugin list
```

`test/*.test.ts` covers the pure helpers per section (`usage`, `skills`, `github`,
`pull-requests`). The Desktop panel rendering and sidebar auto-selection are manual checks
with OpenCode Desktop.
