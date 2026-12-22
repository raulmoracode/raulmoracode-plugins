# repository

## What it does

Contributes one direct repository icon button to the OpenCode Desktop session sidebar
header (`session.panel.end`). Clicking it opens the web page of the repository that
contains the current session folder.

## Entrypoint

- Package: `@raulmoracode/opencode-repository`
- Plugin ID: `raulmoracode-repository`
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, contract `1.22`, capability `process`.
- Package entrypoint: `plugin.toml` (`./gui-experimental`)
- Pure helpers: `src/logic.ts` and the generated `src/desktop.ts` barrel plus
  `src/desktop/*.ts` modules, tested in `test/logic.test.ts`.

## Invariants

- Keep the plugin self-contained in `gui/` plus pure helpers in `src/logic.ts` and the
  generated `src/desktop.ts` barrel plus `src/desktop/*.ts` modules; do not import
  `packages/core` or another plugin package.
- Edit shared helpers in `packages/gui-shared/src/desktop.ts` or
  `packages/gui-shared/src/desktop/*.ts` and run `pnpm sync:gui-shared`; never edit the
  generated `src/desktop.ts` or `src/desktop/*.ts` copies by hand.
- Keep GUI code free of Node built-ins and `Intl`; pure helpers live in `src/logic.ts`
  and are unit tested.
- Contribute a direct repository icon button to `session.panel.end` in slot order 50;
  never open a nested panel or menu.
- Render the button when the session directory and session id are known; resolve the
  repository from the session directory, never from the process cwd.
- Keep remote parsing and the shared repository action-slot helper in the generated
  `src/desktop.ts` barrel and `src/desktop/*.ts` modules, re-exported by `src/logic.ts`
  and unit tested. SSH, `ssh://`, `git://`
  and HTTPS remotes must normalize to the same `https://host/owner/repo` URL.
- Never let credentials from an HTTPS remote reach the URL, a log or an error. The parser
  strips the userinfo component.
- Strip the `.git` suffix and trailing slashes; a remote without an owner and repository
  segment is not a web remote.
- Fall back to `gh repo view --json url` only when the remote cannot be parsed or
  `git` returns a non-ok result. A rejected `Process.RunAsync` call propagates to the
  generic error toast instead of reporting "No web remote found".
- Map failures to a short generic actionable user message (`formatError`); never include
  raw exception messages or stderr text in toasts.
- Run `git`/`gh` through `Process.RunAsync` with argument arrays and one shared 8-second
  total timeout budget across both commands; never build a shell string. Show a toast when
  no web remote is found.
- Open the validated web URL with `System.OpenExternal`; show an error toast if opening
  fails.
- Keep a per-session, per-directory busy guard so a double click cannot start two
  launches; disable the button while launching and always release the guard in `finally`.
- Track disposal through `ctx.Disposing.Connect`: after disposal, do not fire the change
  signal, show toasts or open URLs, but still release the busy guard in `finally`.
- Keep the action label in `src/logic.ts` (`LABEL`) and re-export the shared
  `LABEL_BUSY` and `buttonHelp` from the generated `src/desktop.ts` barrel; never inline
  them in the GUI.
- Use semantic theme tokens and the local repository icon in `icons/github.svg`; never
  hardcode colors.
- Never log URLs, prompts, file content or credentials.
- Keep `process` as the only capability.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-repository typecheck
pnpm test
pnpm check:gui
pnpm build
opencode plugin list
```

`test/logic.test.ts` covers the remote parser, the `gh` fallback order, rejection
propagation, labels, busy help and generic error formatting. The rendered button and the
actual browser launch are manual checks with OpenCode Desktop.

## Change guidance

- Add a test for every change in `src/logic.ts`, especially new remote forms.
- Keep the GUI entry thin; move parsing and formatting to `src/logic.ts`.
- Update `README.md` and the root `CHANGELOG.md` for user-visible changes.
