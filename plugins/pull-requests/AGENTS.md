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

- Keep the plugin self-contained in `gui/` plus pure helpers in `src/logic.ts` and the
  generated `src/desktop.ts` barrel plus `src/desktop/*.ts` modules; do not import
  `packages/core` or another plugin package.
- Edit shared helpers in `packages/gui-shared/src/desktop.ts` or
  `packages/gui-shared/src/desktop/*.ts` and run `pnpm sync:gui-shared`; never edit the
  generated `src/desktop.ts` or `src/desktop/*.ts` copies by hand.
- Keep GUI code free of Node built-ins and `Intl`; pure helpers live in `src/logic.ts` and
  are unit tested.
- Keep only `process` as a capability; run `git`/`gh` only through `Process.RunAsync` with
  argument arrays, and open links with `System.OpenExternal`.
- Resolve the repository from the session directory, never from the process cwd; fall back
  from `git remote get-url origin` to `gh repo view --json url` only when `git` returns a
  non-ok result or an unusable remote. A rejected `Process.RunAsync` call propagates to
  the generic error toast instead of reporting "No web remote found".
- Map failures to a short generic actionable user message (`formatError`); never include
  raw exception messages or stderr text in toasts.
- Open the project pull requests page by appending `/pulls` to the normalized repository
  URL; reject missing, credential-bearing, Windows drive-path or invalid URLs and show a
  toast.
- Keep a per-session/per-directory busy guard so a double click cannot start two launches;
  always release it in `finally`.
- Track disposal through `ctx.Disposing.Connect`: after disposal, do not fire the change
  signal, show toasts or open URLs, but still release the busy guard in `finally`.
- Use semantic theme tokens and the local `icons/pull-request.svg` icon.
- Never log URLs, prompts, file content or credentials.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-pull-requests typecheck
pnpm test
pnpm check:gui
pnpm build
opencode plugin list
```

`test/logic.test.ts` covers the pure helpers, including repository lookup fallback order,
rejection propagation, busy labels and generic error text. The rendered button and actual
browser launch are manual checks with OpenCode Desktop.
