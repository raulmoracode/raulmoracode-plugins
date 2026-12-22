# terminal

## What it does

Contributes one direct terminal icon button to the OpenCode Desktop session sidebar
header (`session.panel.end`), in slot order 20 so it sits to the left of the VS Code
button. Clicking it opens the current session folder in iTerm2, falling back to macOS
Terminal.

## Entrypoint

- Package: `@raulmoracode/opencode-terminal`
- Plugin ID: `raulmoracode-terminal`
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, contract `1.22`, capability `process`,
  `os = ["macos"]`.
- Package entrypoint: `plugin.toml` (`./gui-experimental`)
- Pure helpers: `src/logic.ts`, tested in `test/logic.test.ts`.

## Invariants

- Keep the plugin self-contained in `gui/` plus pure helpers in `src/logic.ts` and the
  generated `src/desktop.ts` barrel plus `src/desktop/*.ts` modules; do not import
  `packages/core` or another plugin package.
- Edit shared helpers in `packages/gui-shared/src/desktop.ts` or
  `packages/gui-shared/src/desktop/*.ts` and run `pnpm sync:gui-shared`; never edit the
  generated `src/desktop.ts` or `src/desktop/*.ts` copies by hand.
- Keep GUI code free of Node built-ins and `Intl`; pure helpers live in `src/logic.ts`
  and are unit tested.
- Contribute a direct terminal icon button to `session.panel.end` in slot order 20 using
  the local `icons/terminal.svg` icon; never open a nested panel or menu.
- Render the button only when both the session directory and session id are known.
- Resolve the folder from the session directory, never from the process cwd, and accept
  only POSIX absolute paths starting with `/`; reject Windows drive and UNC paths. Show an
  error toast when the folder cannot be resolved.
- Launch through `Process.RunAsync` with argument arrays and a bounded total timeout
  budget (10 seconds shared across iTerm2 and the Terminal fallback); never build a shell
  string in plugin TypeScript. Search iTerm2 windows, tabs
  and sessions for one whose `path` variable matches the target folder (AppleScript
  getter: `variable named "path"`) and whose custom `user.RAULMORACODE_BRANCH` session variable
  matches the current branch computed inside AppleScript with a quoted
  `git -C <folder> branch --show-current` call; focus that window, tab and session
  instead of opening another. Treat a failed or empty branch lookup (non-git/detached)
  as folder-only matching; untagged existing sessions must not match a non-empty branch.
  Only when none matches, open a new iTerm2 window with its default
  profile via AppleScript `osascript`, set the custom branch variable when the branch is
  non-empty, and send `cd <quoted path>` with `write text` and
  `quoted form of`. When iTerm was not running or had no windows, reuse the fresh default
  window created by launch/activate instead of opening a second window (setting its branch
  variable too). Fall back to
  `open -a Terminal <path>` only when the iTerm2 result is non-ok; a rejected
  `Process.RunAsync` call propagates to the error toast without trying the fallback. Show
  an error toast when both launches fail. Missing output fields must not throw.
- Map failures to a short generic actionable user message (`formatError`); never include
  raw exception messages or stderr text in toasts.
- Keep a per-session, per-directory busy guard so a double click cannot start two
  launches; disable the button while launching and always release the guard in `finally`.
- Track disposal through `ctx.Disposing.Connect`: after disposal, do not fire the change
  signal or show toasts, but still release the busy guard in `finally`.
- Keep the scope to macOS, iTerm2 and Terminal.app. No Linux or Windows paths.
- Use semantic theme tokens and the local icon; never hardcode colors.
- Do not log paths, prompts, file content or credentials.
- Keep `process` as the only capability.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-terminal typecheck
pnpm test
pnpm check:gui
pnpm build
opencode plugin list
```

The rendered button and the actual iTerm2/Terminal launch are manual checks with
OpenCode Desktop. `test/logic.test.ts` covers the pure helpers, including launch step
ordering, fallback behavior, rejection propagation, busy labels and generic error text.

## Change guidance

- Add a test for every change in `src/logic.ts`.
- Keep the GUI entry thin; move resolution and formatting to `src/logic.ts`.
- Update `README.md` and the root `CHANGELOG.md` for user-visible changes.
