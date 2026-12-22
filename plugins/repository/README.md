# repository

OpenCode Desktop GUI-only plugin that opens the repository of the project the current
session is working in from the session sidebar header.

## What it does

- Adds a direct repository icon button to the Desktop session sidebar header
  (`session.panel.end`), in slot order 50. There is no intermediate panel or menu.
- On click, resolves the session folder and reads `origin` with
  `git remote get-url origin` through `Process.RunAsync`.
- Converts SSH, `ssh://`, `git://` and HTTPS remotes into a web URL, stripping
  credentials, `.git` suffixes and trailing slashes.
- Falls back to `gh repo view --json url` only when the remote cannot be parsed or
  `git` returns a non-ok result.
- Opens the resolved URL with `System.OpenExternal`.
- Shows a toast when no web remote is found; a rejected `Process.RunAsync` call is
  reported as a generic actionable error toast instead of "No web remote found", and raw
  exception messages or stderr are never shown.
- Holds a per-session, per-directory busy guard so repeated clicks do not open several
  tabs; the button is disabled while launching and the guard is always released,
  including after disposal.
- Ignores late results after the plugin is disposed: it stops updating the button and
  skips toasts once `ctx.Disposing` fires.

## Requirements

- OpenCode Desktop with `git`, and optionally `gh` authenticated for the folder.
- A git repository with an `origin` remote, or `gh` authenticated for the folder.

## How it resolves the repository

1. The session directory is used.
2. `git remote get-url origin` runs in that directory.
3. If the remote is not a web remote, `gh repo view --json url` is tried.
4. If neither resolves, the click shows a toast instead of opening a guessed URL.

## Desktop behavior

The package exports `./gui-experimental` (`plugin.toml`, entry `gui/init.ts`) with plugin
id `raulmoracode-repository` and the `process` capability. The button uses the local
repository icon in `icons/github.svg` and semantic theme tokens. The GUI code avoids
Node built-ins and `Intl` and stays self-contained in the plugin folder. Remote parsing,
the shared timeout budget, the `gh` fallback and error formatting are pure functions in
`src/logic.ts` and the generated `src/desktop.ts` barrel plus `src/desktop/*.ts` helper
modules, unit tested in `test/logic.test.ts`.

## Install

Requires OpenCode 2.0 or newer. Add the published package to the `plugins` array in
`opencode.json(c)`:

```json
{
  "plugins": ["@raulmoracode/opencode-repository"]
}
```

See the [installation guide](../../README.md#install) for Desktop requirements and the
full setup.

## Package

- Name: `@raulmoracode/opencode-repository`
- Plugin ID: `raulmoracode-repository`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Capabilities: `process`
- Pure helpers: `src/logic.ts` and the generated `src/desktop.ts` barrel plus
  `src/desktop/*.ts` modules, tested in `test/logic.test.ts`
