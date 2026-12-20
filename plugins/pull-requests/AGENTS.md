# pull-requests

## What it does

Contributes one direct pull-request icon button to the OpenCode Desktop session sidebar
header (`session.panel.end`). Clicking it resolves the project repository for the session
folder and opens the project's pull requests page.

## Entrypoint

- Package: `@raulmoracode/opencode-pull-requests`
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, plugin id `raulmoracode-pull-requests`,
  contract `1.22`, capability `process`.
- Package entrypoint: `plugin.toml` (`./gui-experimental`)

## Invariants

- Keep the plugin self-contained in `gui/` plus pure helpers in `src/logic.ts`; do not
  import `packages/core` or another plugin package.
- Keep GUI code free of Node built-ins and `Intl`; pure helpers live in `src/logic.ts` and
  are unit tested.
- Keep only `process` as a capability; run `git`/`gh` only through `Process.RunAsync` with
  argument arrays, and open links with `System.OpenExternal`.
- Resolve the repository from the session directory, never from the process cwd; fall back
  from `git remote get-url origin` to `gh repo view --json url`.
- Open the project pull requests page by appending `/pulls` to the normalized repository
  URL; reject missing, credential-bearing, Windows drive-path or invalid URLs and show a
  toast.
- Keep a per-session/per-directory busy guard so a double click cannot start two launches.
- Use semantic theme tokens and the local `icons/pull-request.svg` icon.
- Never log URLs, prompts, file content or credentials.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-pull-requests typecheck
pnpm test
pnpm build
opencode plugin list
```

`test/logic.test.ts` covers the pure helpers. The rendered button and actual browser
launch are manual checks with OpenCode Desktop.
