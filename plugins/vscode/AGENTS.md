# vscode

## What it does

Contributes one direct VS Code icon button to the OpenCode Desktop session sidebar header
(`session.panel.end`). Clicking it opens the current session folder in Visual Studio Code
on macOS.

## Entrypoint

- Package: `@raulmoracode/opencode-vscode`
- Plugin ID: `raulmoracode-vscode`
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, contract `1.22`, capability `process`,
  `os = ["macos"]`.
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
- Contribute a direct VS Code icon button to `session.panel.end` in slot order 30 using
  the local `icons/vscode.svg` icon; never open a nested panel or menu.
- Render the button only when both the session directory and session id are known.
- Resolve the folder from the session directory, never from the process cwd; accept only
  POSIX absolute paths starting with `/` and reject Windows drive and UNC paths. Path
  resolution and error formatting are pure functions in `src/logic.ts`; show an error toast
  when the folder cannot be resolved.
- Launch through `Process.RunAsync` with argument arrays and a bounded total timeout
  budget (10 seconds shared across the `code` CLI and the application fallback); never
  build a shell string. Try the `code` CLI first and fall back to
  `open -a "Visual Studio Code" <path>` only when the CLI result is non-ok. A rejected
  `Process.RunAsync` call propagates to the error toast without trying the fallback, and
  missing output fields must not throw.
- Map failures to a short generic actionable user message (`formatError`); never include
  raw exception messages or stderr text in toasts.
- Keep a per-session, per-directory busy guard so a double click cannot start two
  launches; disable the button while launching and always release the guard in `finally`.
- Track disposal through `ctx.Disposing.Connect`: after disposal, do not fire the change
  signal or show toasts, but still release the busy guard in `finally`.
- Keep the scope to macOS and Visual Studio Code. No Zed, Cursor, Linux or WSL paths.
- Use semantic theme tokens and the local icon; never hardcode colors.
- Do not log paths, prompts, file content or credentials.
- Keep `process` as the only capability.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-vscode typecheck
pnpm test
pnpm check:gui
pnpm build
opencode plugin list
```

The rendered button and the actual VS Code launch are manual checks with OpenCode Desktop.
`test/logic.test.ts` covers the pure helpers, including launch step ordering, fallback
behavior, rejection propagation, busy labels and generic error text.

## Change guidance

- Add a test for every change in `src/logic.ts`.
- Keep the GUI entry thin; move resolution and formatting to `src/logic.ts`.
- Update `README.md` and the root `CHANGELOG.md` for user-visible changes.
