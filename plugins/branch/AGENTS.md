# branch

## What it does

Renders the current git branch in the OpenCode TUI sidebar with a clickable pull request
icon and a clickable issue icon. The issue number comes from the
`<prefix>/<number>-<slug>` branch convention. Missing URLs render dimmed and are not
clickable.

## Entrypoint

- Package: `@raulmoracode/opencode-branch`
- Plugin ID: `raulmoracode.branch`
- Source entrypoints: `src/index.tsx` (TUI) and `src/index.ts` (no-op server)
- Package entrypoints: `dist/tui.tsx` (TUI) and `dist/index.js` (server)
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, plugin id `raulmoracode-branch`, contract `1.22`, capability `process`.
- Shared runtime: none. TUI plugins are copied, not bundled.

## Invariants

- Keep the no-op server entrypoint. OpenCode rejects a package with no server or GUI
  entrypoint before it reads `./tui`.
- Scope the sidebar contribution to the project that loaded the plugin: render nothing
  when the session's `location.directory` is outside it. The TUI keeps the registration
  for the process lifetime.
- Keep the plugin self-contained. Do not import `packages/core`: the build copies `src/`
  to `dist/`, and a relative core import would reach the runtime loader raw.
- Pure helpers live in `src/logic.ts` and are covered by `test/logic.test.ts`.
- Use `append: "sidebar.content"`; do not replace the slot.
- Keep the branch, pull request and issue glyphs distinct. The PR link must not reuse the
  branch icon, and the text fallback uses `BR`, `PR`, `MG`, `CL`, `#` and `OK`.
- Reflect state in the icon: a merged PR uses the merge glyph, a closed PR the closed
  glyph, and a closed issue the check glyph.
- Run commands with argument arrays through `execFile`, never with a shell string. Do not
  interpolate branch names, URLs or session paths into a command.
- Never log credentials or command output. Failures show a generic toast.
- Never block rendering on `git` or `gh`. Resolve lazily, cache per branch and degrade to
  a dimmed icon when a command fails or is unavailable.
- Theme colors come from `context.theme`, never hardcoded.
- Do not do network or filesystem work in `setup`.

- Desktop invariants:
  - In Desktop, contribute a `Branch` panel to the session side sidebar; resolve branch, PR and issue state through `Process.RunAsync` with cached async loads and refresh on `vcs.branch.updated`. Invalid URLs render disabled actions; failures show a generic toast.

## Testing

```sh
pnpm test
pnpm build
opencode plugin list
opencode reload
```

The rendered UI and mouse behavior are a manual check: `pnpm check` does not cover the
TUI.

## Change guidance

- Add a test for every change in `src/logic.ts`.
- Keep the view thin; move parsing and formatting to `logic.ts`.
- Update `README.md` and the root `CHANGELOG.md` for user-visible changes.
