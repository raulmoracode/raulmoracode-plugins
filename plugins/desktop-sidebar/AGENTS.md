# desktop-sidebar

## What it does

Contributes one `Sidebar` panel to the OpenCode Desktop session side sidebar combining
Context usage, Session Tokens, Skills and GitHub info. It is selected automatically when
the sidebar opens so the info is visible without extra clicks.

## Entrypoint

- Package: `@raulmoracode/opencode-desktop-sidebar`
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, plugin id `raulmoracode-sidebar`, contract
  `1.22`, capability `process`.
- Package entrypoint: `plugin.toml` (`./gui-experimental`)

## Invariants

- Keep the panel content visible directly when the sidebar opens; do not add a launcher
  card or wrap info behind a button/menu.
- Keep the panel selected on a closed→open transition of the session side region, without
  overriding a panel the user picks while the sidebar is open. Stop the watcher on
  `ctx.Disposing`.
- Keep GUI code free of Node built-ins and `Intl`; pure helpers live in `src/logic.ts`
  and are unit tested.
- Keep only `process` as a capability; links use `System.OpenExternal`, not a browser
  launcher command. Keep the GitHub panel buttons on the local `icons/pull-request.svg`
  and `icons/issue.svg` icons.
- Read messages through `Server.Resource` with the API limit `200` (the maximum); use
  session totals for token totals and newest-page rows for per-model breakdown.
- Read pull request metadata with `gh pr list --json number,url,state,labels,title,isDraft,mergeable,reviewDecision,statusCheckRollup,additions,deletions,changedFiles,commits,baseRefName,headRefName`; read ahead/behind counts from `gh api repos/<owner>/<repo>/compare/<base>...<head>` and issue data with `gh issue view --json state,labels,title`.
- Show pull request and issue titles truncated; show checks (`✓ N/N`, `× N failing`,
  `… N pending`), merge/review status, change size and commits ahead/behind when a PR
  exists. When no PR exists, the pull request button opens GitHub's compare page for the
  current branch.
- Follow the host live signal from `Contracts.Use` for the
  `raulmoracode-pull-requests.selection` contract (`Get()`, `Current()` and
  `Changed.Connect`, not a callback field on the provided value) so selecting a card in
  the `Pull requests` panel shows that pull request's details (including its head/base
  branch) in this panel, and ignore selections for another repository. Read the selected
  PR with `gh pr view <number> --repo <repo> --json` and disconnect contract listeners on
  `ctx.Disposing`.
- Show pull-request labels and issue labels in separate `PR tags` and `Issue tags` rows
  using each label's GitHub hex color and a contrasting text color.
- Refresh cached GitHub data on a closed→open transition of the session side region.
- Follow the same skills rules as the TUI plugin: per-session state, reset by turn/user
  message, seed from completed skill tool parts, and respect `ignore`/`showOrchestrator`.
  Unlike the TUI, keep the latest turn's list visible after the turn stops so the sidebar
  does not go blank while idle.
- Never log prompts, file content, URLs or credentials.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-desktop-sidebar typecheck
pnpm test
pnpm build
opencode plugin list
```

`test/logic.test.ts` covers the pure helpers. The Desktop panel rendering and sidebar
auto-selection are manual checks with OpenCode Desktop.
