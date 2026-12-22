# terminal

OpenCode Desktop GUI-only plugin that opens the current session folder in iTerm2, falling
back to Terminal, from the session sidebar header with one click.

## What it does

- Adds a direct terminal icon button (`icons/terminal.svg`) to the Desktop session
  sidebar header (`session.panel.end`), in slot order 20, immediately to the left of the
  VS Code button (slot order 30).
- Clicking it focuses an existing iTerm2 session whose current working directory and
  git branch match the session folder and current branch, bringing its window, tab and
  session to the front; when the branch changes, or no matching branch session exists, it
  opens a new iTerm2 session folder window for that branch. Non-git or detached folders
  keep folder-only matching. It falls back to macOS Terminal when iTerm2 fails.
- Searches iTerm2 windows, tabs and sessions for a matching session `path` variable and a
  custom iTerm2 user session variable `user.RAULMORACODE_BRANCH` before creating a window.
  It computes the current branch inside AppleScript with a quoted
  `git -C <folder> branch --show-current` call, records it on the new session, and lets
  untagged sessions match only when no branch is available.
  When it creates one, it uses the default profile through AppleScript
  (`osascript`) and writes `cd <quoted path>` into the new session; falls back to
  `open -a Terminal <path>` only when the iTerm2 command returns a non-ok result. Both run
  through `Process.RunAsync` with argument arrays and share one 10-second total timeout
  budget across launch attempts.
- A rejected `Process.RunAsync` call is not retried with the fallback; it is reported as
  an error toast.
- Shows a generic actionable error toast when the folder cannot be resolved or both
  launches fail; raw exception messages and stderr are never shown.
- Holds a per-session, per-directory busy guard so repeated clicks do not launch several
  windows; the button is disabled while a launch is in flight and the guard is always
  released, including after disposal.
- Ignores late results after the plugin is disposed: it stops updating the button and
  skips error toasts once `ctx.Disposing` fires.

macOS with iTerm2 preferred and Terminal.app as fallback. There is no Linux or Windows
support. Only absolute POSIX paths starting with `/` are accepted; Windows drive paths and
UNC paths are rejected.

## Requirements

- A session folder and session id. Without either, the button is not rendered.
- macOS iTerm2 (preferred) or Terminal.app (fallback).

## Desktop behavior

The package exports `./gui-experimental` (`plugin.toml`, entry `gui/init.ts`) with plugin
id `raulmoracode-terminal`, the `process` capability and `os = ["macos"]`. `plugin.toml`
declares only `process` as a capability and restricts the plugin to macOS; the button uses
the local `icons/terminal.svg` icon and semantic theme tokens.
The GUI code avoids Node built-ins and `Intl` and stays self-contained in the plugin
folder. Path resolution, launch step ordering, timeout budgeting and error formatting are
pure functions in `src/logic.ts` and the generated `src/desktop.ts` barrel plus
`src/desktop/*.ts` helper modules, unit tested in `test/logic.test.ts`.

## Install

Requires OpenCode 2.0 or newer. Add the published package to the `plugins` array in
`opencode.json(c)`:

```json
{
  "plugins": ["@raulmoracode/opencode-terminal"]
}
```

See the [installation guide](../../README.md#install) for Desktop requirements and the
full setup.

## Package

- Name: `@raulmoracode/opencode-terminal`
- Plugin ID: `raulmoracode-terminal`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Capabilities: `process`
- Pure helpers: `src/logic.ts` and the generated `src/desktop.ts` barrel plus
  `src/desktop/*.ts` modules, tested in `test/logic.test.ts`
