# vscode

OpenCode Desktop GUI-only plugin that opens the current session folder in Visual Studio
Code from the session sidebar header with one click.

## What it does

- Adds a direct Visual Studio Code icon button (`icons/vscode.svg`) to the Desktop
  session sidebar header (`session.panel.end`), in slot order 30. There is no
  intermediate panel or menu.
- Clicking it opens the session folder in Visual Studio Code on macOS.
- Prefers the `code` CLI through `Process.RunAsync` and falls back to
  `open -a "Visual Studio Code" <path>` when the CLI is missing or returns a non-ok
  result, passing arguments in an array and sharing one 10-second total timeout budget
  across both attempts. A rejected `Process.RunAsync` call is reported as
  an error toast instead of trying the fallback.
- Shows a generic actionable error toast when the folder cannot be resolved, including a
  relative session directory or a non-POSIX path, or the launch fails; raw exception
  messages and stderr are never shown. Only absolute POSIX paths starting with `/` are
  accepted; Windows drive paths and UNC paths are rejected.
- Holds a per-session, per-directory busy guard so repeated clicks do not launch several
  windows; the button is disabled while a launch is in flight and the guard is always
  released, including after disposal.
- Ignores late results after the plugin is disposed: it stops updating the button and
  skips error toasts once `ctx.Disposing` fires.

macOS and Visual Studio Code only. There is no Zed, Cursor, Linux or WSL support.

## Requirements

- A session folder and session id. Without either, the button is not rendered.
- `code` on `PATH` or the Visual Studio Code application installed for the fallback.

## Desktop behavior

The package exports `./gui-experimental` (`plugin.toml`, entry `gui/init.ts`) with plugin
id `raulmoracode-vscode`, the `process` capability and `os = ["macos"]`. `plugin.toml`
declares only `process` as a capability and restricts the plugin to macOS; the button uses
the local `icons/vscode.svg` icon and semantic theme tokens. The
GUI code avoids Node built-ins and `Intl` and stays self-contained in the plugin folder.
Path resolution, launch step ordering, timeout budgeting and error formatting are pure
functions in `src/logic.ts` and the generated `src/desktop.ts` barrel plus
`src/desktop/*.ts` helper modules, unit tested in `test/logic.test.ts`.

## Install

Requires OpenCode 2.0 or newer. Add the published package to the `plugins` array in
`opencode.json(c)`:

```json
{
  "plugins": ["@raulmoracode/opencode-vscode"]
}
```

See the [installation guide](../../README.md#install) for Desktop requirements and the
full setup.

## Package

- Name: `@raulmoracode/opencode-vscode`
- Plugin ID: `raulmoracode-vscode`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Capabilities: `process`
- Pure helpers: `src/logic.ts` and the generated `src/desktop.ts` barrel plus
  `src/desktop/*.ts` modules, tested in `test/logic.test.ts`

## Derivative work

The launch approach is adapted from
[`streetturtle/opencode-better-sidebar`](https://github.com/streetturtle/opencode-better-sidebar)
(`plugins/open-in`, MIT).
