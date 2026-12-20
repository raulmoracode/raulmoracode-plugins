# vscode

OpenCode TUI sidebar plugin that opens the current session folder in Visual Studio Code
with one click.

## What it does

- Appends a compact `Open in VS Code` button with a rounded accent border and the Material
  Design Visual Studio Code icon to the sidebar.
- Hovering brightens the label; while the launch is in flight the border and label go
  muted and the label reads `Opening VS Code…`.
- Opens the session folder in an existing or new VS Code window, depending on the editor's
  own setting.
- Uses the `code` CLI when it is on `PATH`; otherwise it runs
  `open -a "Visual Studio Code" <path>`.
- Falls back to `open -a "Visual Studio Code" <path>` when the `code` CLI is missing,
  fails or cannot be started.
- Shows an error toast when the folder cannot be resolved or VS Code cannot be launched.
- Holds a per-session busy flag so repeated clicks do not launch several windows; a
  launch that exceeds the timeout is killed and the busy flag is cleared.
- The button is focusable and activates with `Return` or `Space` when focused, in
  addition to mouse clicks.

macOS and Visual Studio Code only. There is no Zed, Cursor, Linux or WSL support.

## Requirements

- A Nerd Font with the Material Design `microsoft-visual-studio-code` glyph
  (`U+F0A1E`). Without it the button still works, but the icon falls back to a
  replacement glyph.

## Scope

The line only renders when the session directory and the plugin's project root are both
known and the session directory is the project or inside it. Paths are normalized first,
so `.` and `..` cannot escape the project; unknown directories and roots (for example a
`node_modules` install) render nothing. The TUI keeps plugin registrations for the
process lifetime, so this check stops the widget leaking into sessions from another
project.

## How it resolves the folder

1. The session's `subpath` is used when present. An absolute subpath is used as is; a
   relative subpath is resolved against the session's `location.directory` and rejected
   if it would escape that directory through `..`.
2. Without a subpath, the session's `location.directory` is the target.
3. If the session has no directory, the plugin falls back to the current OpenCode
   location, then to the default location.

If no target can be resolved, the plugin shows an error toast instead of guessing.

## Desktop

The same package exports `./gui-experimental` (`plugin.toml`, entry `gui/init.ts`). In
OpenCode Desktop it adds a direct VS Code icon button to the session side sidebar header
(`session.panel.end`), using the local `icons/vscode.svg` mark. Clicking it launches the `code` CLI with the session directory and
falls back to `open -a "Visual Studio Code" <path>` through `Process.RunAsync`; there is
no intermediate panel or menu. `plugin.toml` declares the `process` capability.

## Install

Requires OpenCode 2.0 or newer. From this workspace, point the config at the package:

```json
{
  "plugins": ["../plugins/vscode"]
}
```

The published package is `@raulmoracode/opencode-vscode`.

## Package

- Name: `@raulmoracode/opencode-vscode`
- Plugin ID: `raulmoracode.vscode`
- Source entrypoint: `src/index.tsx`
- Package entrypoint: `dist/tui.tsx`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Shared runtime: none. TUI plugins are copied without bundling; Solid and `@opentui/*`
  are provided by OpenCode at runtime.

## Derivative work

The sidebar component and launch approach are adapted from
[`streetturtle/opencode-better-sidebar`](https://github.com/streetturtle/opencode-better-sidebar)
(`plugins/open-in`, MIT).
