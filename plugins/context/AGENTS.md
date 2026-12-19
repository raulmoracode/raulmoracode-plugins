# context

## What it does

Renders context usage in the OpenCode TUI sidebar: a 24-cell bar, the percentage used,
consumed tokens, the model context window and the session cost.

## Entrypoint

- Package: `@raulmoracode/opencode-context`
- Plugin ID: `raulmoracode.context`
- Source entrypoints: `src/index.tsx` (TUI) and `src/index.ts` (no-op server)
- Package entrypoints: `dist/tui.tsx` (TUI) and `dist/index.js` (server)
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, plugin id `raulmoracode-context`, contract `1.22`, no capabilities.
- Shared runtime: none. TUI plugins are copied, not bundled.

## Invariants

- Keep the no-op server entrypoint. OpenCode rejects a package with no server or GUI
  entrypoint before it reads `./tui`.
- Scope the sidebar contribution to the project that loaded the plugin: render nothing
  when the session's `location.directory` is outside it. The TUI keeps the registration
  for the process lifetime.
- Keep the plugin self-contained. Do not import `packages/core`: the build copies `src/`
  to `dist/`, and a relative core import would reach the runtime loader raw.
- Pure math lives in `src/logic.ts` and is covered by `test/logic.test.ts`.
- Use `append: "sidebar.content"`; do not replace the slot.
- Theme colors come from `context.theme`, never hardcoded.
- Do not do network or filesystem work in `setup`.
- Never record prompt text, file content or credentials.

- Desktop invariants:
  - In Desktop, contribute a `Context usage` panel to the session side sidebar with the progress bar, percentage, used tokens, context window and cost. Use `Sessions` and `Models`, never Node built-ins or `Intl` in GUI code.

## Testing

```sh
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
