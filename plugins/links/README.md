# links

OpenCode TUI sidebar plugin that renders a configurable column of external-link buttons.

It replaces the former `catalogue`, `console` and `github` plugins: same button style,
same project scoping, same per-link busy guard, one package.

## What it does

- Renders one compact bordered button per configured link, with a zero-gap column.
- The button column cancels the sidebar content column's one-row gap, so the block sits
  directly under the previous action.
- Hovering brightens a button; while its launch is in flight the border and label go
  muted and the label reads `Opening…`.
- Opens each URL with `open` on macOS and `xdg-open` on Linux.
- Shows a warning toast on a platform with no URL opener and an error toast when a
  launch fails. The error text is generic rather than a raw process message.
- Holds a per-session, per-link busy flag so a double click cannot open two tabs; a
  launch that exceeds the timeout is killed and the busy flag is cleared.
- Each button is focusable and activates with `Return` or `Space` when focused, in
  addition to mouse clicks.

## Defaults

Without an `links` option the plugin renders the three buttons it replaced:

| Label              | Icon      | URL                                                               |
| ------------------ | --------- | ----------------------------------------------------------------- |
| `Skills catalogue` | `U+F05DA` | https://raulmoracode.github.io/raulmoracode-skills/catalogue.html |
| `OpenCode console` | `U+F120`  | https://opencode.ai/console                                       |
| `GitHub profile`   | `U+F09B`  | https://github.com/raulmoracode                                   |

## Options

```json
{
  "plugins": [
    {
      "package": "../plugins/links",
      "options": {
        "links": [
          {
            "label": "Skills catalogue",
            "icon": "\uDB81\uDDDA",
            "url": "https://raulmoracode.github.io/raulmoracode-skills/catalogue.html"
          },
          { "label": "OpenCode console", "icon": "\uF120", "url": "https://opencode.ai/console" },
          { "label": "GitHub profile", "icon": "\uF09B", "url": "https://github.com/raulmoracode" }
        ]
      }
    }
  ]
}
```

- `label` is required and limited to 60 characters.
- `url` is required and must be an absolute `http:` or `https:` URL. Credentials in the
  URL are rejected.
- `icon` is optional, limited to 8 characters, and defaults to `↗` (`U+2197`).
- Invalid entries and duplicate URLs are dropped, and at most 10 links are rendered.
- An explicit `"links": []` hides the block; an absent option keeps the defaults.

## Requirements

- macOS or Linux. Windows has no portable URL opener here, so the plugin shows a warning
  instead of launching anything.
- A Nerd Font for glyph icons. Without one, icons render as replacement glyphs but the
  buttons still work.

## Scope

The block only renders when the session directory and the plugin's project root are both
known and the session directory is the project or inside it. Paths are normalized first,
so `.` and `..` cannot escape the project; unknown directories and roots (for example a
`node_modules` install) render nothing. The TUI keeps plugin registrations for the
process lifetime, so this check stops the widget leaking into sessions from another
project.

## Desktop

The same package exports `./gui-experimental` (`plugin.toml`, entry `gui/init.ts`). In
OpenCode Desktop it adds one direct icon button per configured link to the session side
sidebar header (`session.panel.end`); each click opens its URL with `System.OpenExternal`
directly. The default links use local SVG icons: `book.svg` for Skills catalogue,
`opencode.svg` for OpenCode console and `person.svg` for GitHub profile; other links use
`arrow-up-right`. URL validation, defaults and limits are shared with the TUI part, and no
process capability is needed.

## Install

Requires OpenCode 2.0 or newer. From this workspace, point the config at the package:

```json
{
  "plugins": ["../plugins/links"]
}
```

The published package is `@raulmoracode/opencode-links`.

## Package

- Name: `@raulmoracode/opencode-links`
- Plugin ID: `raulmoracode.links`
- Source entrypoint: `src/index.tsx`
- Package entrypoint: `dist/tui.tsx`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Shared runtime: none. TUI plugins are copied without bundling; Solid and `@opentui/*`
  are provided by OpenCode at runtime.
