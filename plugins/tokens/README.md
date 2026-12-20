# tokens

OpenCode TUI sidebar plugin that shows session token usage per model.

## What it shows

- Collapsed line: `▶ Session Tokens <tokens> (<cost>)`.
- Expanded rows: up to 10 models with their token totals and, when available, cost.
- A `+N more` line when the session used more than 10 models.

Click the header to expand or collapse it, or focus it and press `Return` or `Space`. The
open state persists per session under the `view:<sessionID>` storage key.

## Scope

The block only renders when the session directory and the plugin's project root are both
known and the session directory is the project or inside it. Paths are normalized first,
so `.` and `..` cannot escape the project; unknown directories and roots (for example a
`node_modules` install) render nothing. The TUI keeps plugin registrations for the
process lifetime, so this check stops the widget leaking into sessions from another
project.

## How it works

- Reads assistant messages through `context.data.session.message.sync` and
  `context.data.session.message.list`.
- Deduplicates messages by id.
- Token count per message: `input + output + reasoning + cache.write`. Cache reads are
  excluded because cached input is already covered by the input counter.
- Totals per model, sorted by tokens and then cost.
- Falls back to session-level tokens and cost when messages report no usage.
- Cost formatting: `$0.00`, `<$0.01`, three decimals below `$1`, two decimals otherwise.

The view lives in `src/index.tsx`; the calculations live in `src/logic.ts` and are unit
tested.

## Install

Requires OpenCode 2.0 or newer. From this workspace, point the config at the package:

```json
{
  "plugins": ["../plugins/tokens"]
}
```

The published package is `@raulmoracode/opencode-tokens`.

## Package

- Name: `@raulmoracode/opencode-tokens`
- Plugin ID: `raulmoracode.tokens`
- Source entrypoint: `src/index.tsx`
- Package entrypoint: `dist/tui.tsx`
- Shared runtime: none. TUI plugins are copied without bundling; Solid and `@opentui/*`
  are provided by OpenCode at runtime.

## Derivative work

The component is adapted from
[`streetturtle/opencode-better-sidebar`](https://github.com/streetturtle/opencode-better-sidebar)
(`plugins/session-tokens`, MIT).
