# vscode

## What it does

Appends one clickable `Open in VS Code` line to the OpenCode TUI sidebar. Clicking it
opens the current session folder in Visual Studio Code on macOS.

## Entrypoint

- Package: `@raulmoracode/opencode-vscode`
- Plugin ID: `raulmoracode.vscode`
- Source entrypoints: `src/index.tsx` (TUI) and `src/index.ts` (no-op server)
- Package entrypoints: `dist/tui.tsx` (TUI) and `dist/index.js` (server)
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, plugin id `raulmoracode-vscode`, contract `1.22`, capability `process`.
- Shared runtime: none. TUI plugins are copied, not bundled.

## Invariants

- Keep the no-op server entrypoint. OpenCode rejects a package with no server or GUI
  entrypoint before it reads `./tui`.
- Scope the sidebar contribution to the project that loaded the plugin: render nothing
  when the session's `location.directory` or the plugin's project root is unknown or
  outside the project. Resolve `.` and `..` before comparing paths. The TUI keeps the
  registration for the process lifetime.
- Keep the plugin self-contained. Do not import `packages/core` or another plugin: the
  build copies `src/` to `dist/`, and a relative core import would reach the runtime
  loader raw.
- Use `append: "sidebar.content"`; never replace the slot.
- Render one compact button: rounded border, the Visual Studio Code icon and the label.
  Do not add an `Open In` header.
- The icon is `U+F0A1E` and uses the braced `\u{F0A1E}` escape; it is outside the BMP.
  Keep it a single codepoint.
- The whole box is the click target. Hover changes the label to the accent color; while
  launching, the border and label go muted and the label reads `Opening VS Code…`.
- Probe `code` asynchronously and launch with `spawn` and argument arrays under a
  bounded timeout; kill and reject a launch that exceeds it and clear the busy guard in
  `finally`. Never build a shell command from a path a user controls.
- Keep path resolution and launch planning in `src/logic.ts`; keep filesystem and PATH
  probing in the view. Keep relative subpaths inside the session directory and reject
  traversal that escapes it.
- Use `context.theme` colors, never hardcoded colors.
- Do not log paths, prompts, file content or credentials.
- Keep the scope to macOS and Visual Studio Code. No Zed, Cursor, Linux or WSL paths.
- Show `context.ui.toast.show({ variant: "error", ... })` when the target cannot be
  resolved or the launch fails; do not swallow the failure. Use generic error text, not
  a raw `error.message`.
- Do not do filesystem work in `setup`; probe only when the line is clicked.
- Keep the per-session busy guard so a double click cannot start two launches.
- Keep the button focusable and activatable with `Return` or `Space` as well as mouse
  clicks.

- Desktop invariants:
  - In Desktop, contribute a direct VS Code icon button to `session.panel.end` using `icons/vscode.svg`; try the `code` CLI first and fall back to `open -a "Visual Studio Code"` with `Process.RunAsync`, passing arguments as an array. A rejected or failed `code` launch must still try the fallback, and missing output fields must not throw. Never build a shell string and never open a nested panel/menu.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-vscode typecheck
pnpm test
pnpm build
opencode plugin list
opencode reload
```

The rendered UI and the actual VS Code launch are a manual check: `pnpm check` does not
cover the TUI.

## Change guidance

- Add a test for every change in `src/logic.ts`.
- Keep the view thin; move resolution and formatting to `logic.ts`.
- Update `README.md` and the root `CHANGELOG.md` for user-visible changes.
