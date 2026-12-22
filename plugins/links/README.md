# links

OpenCode Desktop GUI-only plugin that adds configurable external-link buttons to the
session sidebar header.

## What it does

- Adds one direct icon button per configured link to the Desktop session sidebar header
  (`session.panel.end`), in slot order 40. There is no intermediate panel or menu.
- Clicking a button opens its URL with `System.OpenExternal`.
- Shows an error toast if opening the link fails while the plugin is active; no error
  toast is shown after the plugin is disposed.
- Declares no capabilities.

## Defaults

Without a `links` option the plugin renders three default links:

| Label              | Icon                 | URL                                                               |
| ------------------ | -------------------- | ----------------------------------------------------------------- |
| `Skills catalogue` | `icons/book.svg`     | https://raulmoracode.github.io/raulmoracode-skills/catalogue.html |
| `OpenCode console` | `icons/opencode.svg` | https://opencode.ai/console                                       |
| `GitHub profile`   | `icons/person.svg`   | https://github.com/raulmoracode                                   |

Other links use the `arrow-up-right` icon.

## Options

See the [installation guide](../../README.md#install) for setup.

```json
{
  "plugins": [
    {
      "package": "@raulmoracode/opencode-links",
      "options": {
        "links": [
          {
            "label": "Skills catalogue",
            "url": "https://raulmoracode.github.io/raulmoracode-skills/catalogue.html"
          },
          { "label": "OpenCode console", "url": "https://opencode.ai/console" },
          { "label": "GitHub profile", "url": "https://github.com/raulmoracode" }
        ]
      }
    }
  ]
}
```

- `label` is required and limited to 60 characters.
- `url` is required and must be an absolute `http:` or `https:` URL. Credentials in the
  URL are rejected.
- Invalid entries and duplicate URLs are dropped, and at most 10 links are rendered.
  `inspectLinks` describes every discarded entry and the GUI reports them in a Desktop
  warning toast at plugin load, showing the first three messages plus a count when more
  are discarded.
- An explicit `"links": []` hides the buttons; an absent option keeps the defaults.
- Because `links` is a Desktop GUI-only plugin, the server `/doctor` command cannot read
  its options; the Desktop toast is the visible diagnostic for discarded entries.

## Desktop behavior

The package exports `./gui-experimental` (`plugin.toml`, entry `gui/init.ts`) with plugin
id `raulmoracode-links`; `plugin.toml` declares no capabilities. Default links use the
local `icons/book.svg`, `icons/opencode.svg` and `icons/person.svg` marks; other links
use `arrow-up-right`. The GUI code avoids Node built-ins and `Intl` and stays self-contained
in the plugin folder. URL validation, `options.links` inspection, diagnostic summary,
default icon lookup and error formatting are pure functions in `src/logic.ts`, unit
tested in `test/logic.test.ts`. The generated `src/desktop.ts` barrel and
`src/desktop/*.ts` modules copied from `packages/gui-shared/src/desktop.ts` and
`packages/gui-shared/src/desktop/*.ts` provide the shared `openExternalSafely` helper used
to open links and suppress disposal-time error toasts.

## Install

Requires OpenCode 2.0 or newer. Add the published package to the `plugins` array in
`opencode.json(c)`:

```json
{
  "plugins": ["@raulmoracode/opencode-links"]
}
```

See the [installation guide](../../README.md#install) for Desktop requirements and the
full setup.

## Package

- Name: `@raulmoracode/opencode-links`
- Plugin ID: `raulmoracode-links`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Capabilities: none
- Pure helpers: `src/logic.ts` and the generated `src/desktop.ts` barrel plus
  `src/desktop/*.ts` modules, tested in `test/logic.test.ts`
