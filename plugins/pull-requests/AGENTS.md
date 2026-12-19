# pull-requests

## What it does

Contributes one `Pull requests` panel to the OpenCode Desktop session side sidebar. It
lists the current repository's open pull requests as simple cards showing each PR title;
clicking a card publishes the selected pull request and opens the `desktop-sidebar` panel
so its GitHub section shows that pull request's details.

## Entrypoint

- Package: `@raulmoracode/opencode-pull-requests`
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, plugin id `raulmoracode-pull-requests`,
  contract `1.22`, capability `process`.
- Package entrypoint: `plugin.toml` (`./gui-experimental`)

## Invariants

- Keep the plugin self-contained in `gui/` plus pure helpers in `src/logic.ts`; do not
  import `packages/core` or another plugin package.
- Keep GUI code free of Node built-ins and `Intl`; pure list parsing, URL parsing and
  selection validation live in `src/logic.ts` and are unit tested.
- Keep only `process` as a capability; run `gh` only through `Process.RunAsync` with an
  argument array and never build a shell command.
- Cards show only the pull request title; keep the list read from
  `gh pr list --state open --limit 100 --json number,title,url` for the session directory,
  with loading, empty and error states and a refresh action.
- Provide the selection contract only under this plugin's own id:
  `raulmoracode-pull-requests.selection`, with `Current()` and `Select(value)` plus plain
  data only. Validate selection values before publishing, and call `Contracts.Provide`
  again on every change so consumers' host `Live.Changed` signal fires.
- On selecting a card, publish `{ repo, number, title }` and open
  `raulmoracode-sidebar:main` for the same session; never read `desktop-sidebar`
  internals directly.
- Keep cards keyboard reachable with a button role and accessible name; use semantic
  theme tokens, never hardcoded colors.
- Never log prompts, file content, URLs or credentials.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-pull-requests typecheck
pnpm test
pnpm build
opencode plugin list
```

`test/logic.test.ts` covers the pure helpers. Card rendering, selection and the switched
Desktop sidebar panel are manual checks with OpenCode Desktop.
