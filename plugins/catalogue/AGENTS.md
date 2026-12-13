# catalogue

## What it does

Appends one clickable `Skills catalogue` button to the OpenCode TUI sidebar. Clicking it
opens https://raulmoracode.github.io/raulmoracode-skills/catalogue.html in the default
browser.

## Entrypoint

- Package: `@raulmoracode/opencode-catalogue`
- Plugin ID: `raulmoracode.catalogue`
- Source entrypoints: `src/index.tsx` (TUI) and `src/index.ts` (no-op server)
- Package entrypoints: `dist/tui.tsx` (TUI) and `dist/index.js` (server)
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
- Use `append: "sidebar.content"`; never replace the slot.
- Render one compact button: rounded border, the book icon and the label. Do not add a
  header.
- Keep `marginTop={-1}` on the root box. The sidebar content column uses a one-row gap;
  the negative margin cancels it so the button sits directly under the previous block,
  which is the VS Code action in this workspace.
- Launch with `spawn` and an argument array. Never build a shell command or interpolate
  the URL into a string.
- Keep the platform opener and error formatting in `src/logic.ts`; keep process probing
  and toasts in the view.
- Use `context.theme` colors, never hardcoded colors.
- Do not log URLs, prompts, file content or credentials.
- Show `context.ui.toast.show(...)` when the platform has no opener or the launch fails;
  do not swallow the failure.
- Do not do filesystem or network work in `setup`; the launch happens only on click.
- Keep the per-session busy guard so a double click cannot start two launches.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-catalogue typecheck
pnpm test
pnpm build
opencode plugin list
opencode reload
```

The rendered UI and the actual browser launch are a manual check: `pnpm check` does not
cover the TUI.

## Change guidance

- Add a test for every change in `src/logic.ts`.
- Keep the view thin; move launch planning and formatting to `logic.ts`.
- Update `README.md` and the root `CHANGELOG.md` for user-visible changes.
