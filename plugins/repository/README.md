# repository

OpenCode TUI sidebar plugin that opens the repository of the project the current session
is working in.

## What it does

- Appends a compact `Repository` button with a rounded accent border and a repository icon
  to the sidebar, directly below the GitHub profile action.
- On click, resolves the session folder and reads `origin` with
  `git remote get-url origin`.
- Converts SSH, `ssh://`, `git://` and HTTPS remotes into a web URL, stripping
  credentials, `.git` suffixes and trailing slashes.
- Falls back to `gh repo view --json url` when the remote cannot be parsed.
- Opens the resolved URL with `open` on macOS and `xdg-open` on Linux.
- Shows an error toast when the folder cannot be resolved or the launch fails, and a
  warning toast when the remote or platform opener is unavailable. Launch errors use
  generic text rather than a raw process message.
- Holds a per-session busy flag so repeated clicks do not open several tabs; a launch
  that exceeds the timeout is killed and the busy flag is cleared.
- The button is focusable and activates with `Return` or `Space` when focused, in
  addition to mouse clicks.

## Requirements

- macOS or Linux. Windows has no portable URL opener here, so the plugin shows a warning
  instead of launching anything.
- A git repository with an `origin` remote, or `gh` authenticated for the folder.
- A Nerd Font with the Octicon `repo` glyph (`U+F401`). Without it the button still works,
  but the icon falls back to a replacement glyph.

## Scope

The button only renders when the session directory and the plugin's project root are
both known and the session directory is the project or inside it. Paths are normalized
first, so `.` and `..` cannot escape the project; unknown directories and roots (for
example a `node_modules` install) render nothing. The TUI keeps plugin registrations for
the process lifetime, so this check stops the widget leaking into sessions from another
project.

## How it resolves the repository

1. The session's `location.directory` is used.
2. Without one, the current OpenCode location, then the default location.
3. `git remote get-url origin` runs in that directory.
4. If the remote is not a web remote, `gh repo view --json url` is tried.
5. If neither resolves, the click shows a warning instead of opening a guessed URL.

## Desktop

The same package exports `./gui-experimental` (`plugin.toml`, entry `gui/init.ts`). In
OpenCode Desktop it adds a direct repository icon button to the session side sidebar
header (`session.panel.end`). Clicking it resolves `git remote get-url origin` and falls
back to `gh repo view --json url` through `Process.RunAsync`, then opens the normalized
web URL with `System.OpenExternal`; no intermediate panel or menu is shown. `plugin.toml`
declares the `process` capability.

## Install

Requires OpenCode 2.0 or newer. From this workspace, point the config at the package:

```json
{
  "plugins": ["../plugins/repository"]
}
```

The published package is `@raulmoracode/opencode-repository`.

## Package

- Name: `@raulmoracode/opencode-repository`
- Plugin ID: `raulmoracode.repository`
- Source entrypoint: `src/index.tsx`
- Package entrypoint: `dist/tui.tsx`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Shared runtime: none. TUI plugins are copied without bundling; Solid and `@opentui/*`
  are provided by OpenCode at runtime.
