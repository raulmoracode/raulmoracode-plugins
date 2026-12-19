# pull-requests

OpenCode Desktop plugin that lists the repository's open pull requests as simple cards
in the session side sidebar and shows the selected pull request in the
[`desktop-sidebar`](../desktop-sidebar/) GitHub panel.

## What it shows

- One `Pull requests` panel in the session side sidebar, with a card for each open pull
  request showing only its title.
- A refresh button and cached list per session folder.
- A selected-card highlight for the pull request currently shown in the sidebar details
  panel.

## How it works

- Reads open pull requests with `gh pr list --state open --limit 100 --json number,title,url`
  through `Process.RunAsync`, refreshed on `vcs.branch.updated`.
- Clicking a card publishes `{ repo, number, title }` on the contract
  `raulmoracode-pull-requests.selection` (the host's `Contracts` service) by calling
  `Contracts.Provide` again so consumers' host `Live.Changed` signal fires, and opens the
  `raulmoracode-sidebar:main` panel for the same session so the GitHub section loads and
  shows that pull request's details.
- Pure parsing and selection validation live in `src/logic.ts` and are unit tested in
  `test/logic.test.ts`.
- GUI code avoids Node built-ins and `Intl`, uses semantic theme tokens and declares the
  `process` capability for `gh`.

## Package

- Name: `@raulmoracode/opencode-pull-requests`
- Plugin ID: `raulmoracode-pull-requests`
- Contract: `raulmoracode-pull-requests.selection`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
