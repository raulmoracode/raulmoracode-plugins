# catalogue

OpenCode TUI sidebar plugin that opens the raulmoracode skills catalogue in the default
browser with one click.

## What it does

- Appends a compact `Skills catalogue` button with a rounded accent border and a book
  icon to the sidebar, directly below the VS Code action.
- Hovering brightens the label; while the browser launch is in flight the border and
  label go muted and the label reads `Opening catalogue…`.
- Opens
  [the catalogue page](https://raulmoracode.github.io/raulmoracode-skills/catalogue.html)
  with `open` on macOS and `xdg-open` on Linux.
- Shows a warning toast on a platform with no URL opener and an error toast when the
  launch fails.
- Holds a per-session busy flag so repeated clicks do not open several tabs.

## Requirements

- macOS or Linux. Windows has no portable URL opener here, so the plugin shows a warning
  instead of launching anything.
- A Nerd Font with the Material Design `book-open-page-variant` glyph (`U+F05DA`). Without
  it the button still works, but the icon falls back to a replacement glyph.

## Scope

The button only renders for sessions whose directory is the project that loaded the
plugin. The TUI keeps plugin registrations for the process lifetime, so this check stops
the widget leaking into sessions from another project.

## Install

Requires OpenCode 2.0 or newer. From this workspace, point the config at the package:

```json
{
  "package": "../plugins/catalogue"
}
```

The published package is `@raulmoracode/opencode-catalogue`.

## Package

- Name: `@raulmoracode/opencode-catalogue`
- Plugin ID: `raulmoracode.catalogue`
- Source entrypoint: `src/index.tsx`
- Package entrypoint: `dist/tui.tsx`
- Shared runtime: none. TUI plugins are copied without bundling; Solid and `@opentui/*`
  are provided by OpenCode at runtime.
