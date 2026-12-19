# tokens

OpenCode TUI sidebar plugin that shows session token usage per model.

## What it shows

- Collapsed line: `▶ Session Tokens <tokens> (<cost>)`.
- Expanded rows: up to 10 models with their token totals and, when available, cost.
- A `+N more` line when the session used more than 10 models.

Click the header to expand or collapse it. The open state persists per session.

## Scope

The block only renders for sessions whose directory is the project that loaded the
plugin. The TUI keeps plugin registrations for the process lifetime, so this check stops
the widget leaking into sessions from another project.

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

## Desktop

The same package exports `./gui-experimental` (`plugin.toml`, entry `gui/init.ts`). In
OpenCode Desktop it adds a `Tokens` panel to the session side sidebar with the total token
count, cost and the per-model rows (up to 10 plus `+N more`). Totals come from the session
resource and per-model rows from the message page; both are read through
`Server.Resource`. No privileged capabilities are required.

## Install

Requires OpenCode 2.0 or newer. From this workspace, point the config at the package:

```json
{
  "package": "../plugins/tokens"
}
```

The published package is `@raulmoracode/opencode-tokens`.

## Package

- Name: `@raulmoracode/opencode-tokens`
- Plugin ID: `raulmoracode.tokens`
- Source entrypoint: `src/index.tsx`
- Package entrypoint: `dist/tui.tsx`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Shared runtime: none. TUI plugins are copied without bundling; Solid and `@opentui/*`
  are provided by OpenCode at runtime.

## Derivative work

The component is adapted from
[`streetturtle/opencode-better-sidebar`](https://github.com/streetturtle/opencode-better-sidebar)
(`plugins/session-tokens`, MIT).
