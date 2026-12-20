# context

OpenCode TUI sidebar plugin that shows context usage for the current session.

## What it shows

- Line 1: context progress bar and percentage used.
- Line 2: consumed tokens / model context window / session cost.

## Scope

The block only renders when the session directory and the plugin's project root are both
known and the session directory is the project or inside it. Paths are normalized first,
so `.` and `..` cannot escape the project; unknown directories and roots (for example a
`node_modules` install) render nothing. The TUI keeps plugin registrations for the
process lifetime, so this check stops the widget leaking into sessions from another
project.

## How it works

- Uses the latest assistant message that reports output tokens.
- Token count: `input + output + reasoning + cache.read + cache.write`.
- Context window comes from the active provider and model metadata.
- Bar color: theme accent below 70%, warning at 70%, error at 90%.
- Session cost is clamped at zero, so a negative value formats as `$0.00`.

## Install

Requires OpenCode 2.0 or newer. From this workspace, point the config at the package:

```json
{
  "plugins": ["../plugins/context"]
}
```

The published package is `@raulmoracode/opencode-context`.

## Package

- Name: `@raulmoracode/opencode-context`
- Plugin ID: `raulmoracode.context`
- Source entrypoint: `src/index.tsx`
- Package entrypoint: `dist/tui.tsx`
- Shared runtime: none. TUI plugins are copied without bundling; Solid and `@opentui/*`
  are provided by OpenCode at runtime.

## Derivative work

The component is adapted from
[`streetturtle/opencode-better-sidebar`](https://github.com/streetturtle/opencode-better-sidebar)
(`plugins/context-progress`, MIT).
