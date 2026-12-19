# context

OpenCode TUI sidebar plugin that shows context usage for the current session.

## What it shows

- Line 1: context progress bar and percentage used.
- Line 2: consumed tokens / model context window / session cost.

## Scope

The block only renders for sessions whose directory is the project that loaded the
plugin. The TUI keeps plugin registrations for the process lifetime, so this check stops
the widget leaking into sessions from another project.

## How it works

- Uses the latest assistant message that reports output tokens.
- Token count: `input + output + reasoning + cache.read + cache.write`.
- Context window comes from the active provider and model metadata.
- Bar color: theme accent below 70%, warning at 70%, error at 90%.

## Desktop

The same package exports `./gui-experimental` (`plugin.toml`, entry `gui/init.ts`). In
OpenCode Desktop it adds a `Context usage` panel to the session side sidebar with a progress
bar, percentage, used tokens, context window and session cost. It uses `Sessions` and
`Models` with semantic theme tokens and needs no privileged capabilities.

## Install

Requires OpenCode 2.0 or newer. From this workspace, point the config at the package:

```json
{
  "package": "../plugins/context"
}
```

The published package is `@raulmoracode/opencode-context`.

## Package

- Name: `@raulmoracode/opencode-context`
- Plugin ID: `raulmoracode.context`
- Source entrypoint: `src/index.tsx`
- Package entrypoint: `dist/tui.tsx`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Shared runtime: none. TUI plugins are copied without bundling; Solid and `@opentui/*`
  are provided by OpenCode at runtime.

## Derivative work

The component is adapted from
[`streetturtle/opencode-better-sidebar`](https://github.com/streetturtle/opencode-better-sidebar)
(`plugins/context-progress`, MIT).
