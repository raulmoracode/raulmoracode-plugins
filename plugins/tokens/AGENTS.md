# tokens

## What it does

Renders session token usage in the OpenCode TUI sidebar: a collapsible
`Session Tokens` line with the total token count and cost, plus per-model token and
cost rows (at most 10) when expanded.

## Entrypoint

- Package: `@raulmoracode/opencode-tokens`
- Plugin ID: `raulmoracode.tokens`
- Source entrypoints: `src/index.tsx` (TUI) and `src/index.ts` (no-op server)
- Package entrypoints: `dist/tui.tsx` (TUI) and `dist/index.js` (server)
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, plugin id `raulmoracode-tokens`, contract `1.22`, no capabilities.
- Shared runtime: none. TUI plugins are copied, not bundled.

## Invariants

- Keep the no-op server entrypoint. OpenCode rejects a package with no server or GUI
  entrypoint before it reads `./tui`.
- Scope the sidebar contribution to the project that loaded the plugin: render nothing
  when the session's `location.directory` is outside it. The TUI keeps the registration
  for the process lifetime.
- Keep the plugin self-contained. Do not import `packages/core` or another plugin: the
  build copies `src/` to `dist/`, and a relative core import would reach the runtime
  loader raw.
- Pure aggregation, formatting and model-label logic lives in `src/logic.ts` and is
  covered by `test/logic.test.ts`.
- Token totals use `input + output + reasoning + cache.write`; do not add `cache.read`.
- Use `append: "sidebar.content"`; do not replace the slot.
- Theme colors come from `context.theme`, never hardcoded.
- Do not do network or filesystem work in `setup`.
- Never record prompt text, file content or credentials.

- Desktop invariants:
  - In Desktop, contribute a `Tokens` panel to the session side sidebar with the total, cost and per-model rows. Use `Server.Resource` with message limit `200` (the API maximum) and session totals for the total count.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-tokens typecheck
pnpm test
pnpm build
opencode plugin list
opencode reload
```

The rendered UI is a manual check: `pnpm check` does not cover the TUI.

## Change guidance

- Add a test for every change in `src/logic.ts`.
- Keep the view thin; move calculations to `logic.ts`.
- Update `README.md` and the root `CHANGELOG.md` for user-visible changes.
