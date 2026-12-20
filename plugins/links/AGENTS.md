# links

## What it does

Renders a configurable column of external-link buttons in the OpenCode TUI sidebar. It
replaces the former `catalogue`, `console` and `github` plugins.

## Entrypoint

- Package: `@raulmoracode/opencode-links`
- Plugin ID: `raulmoracode.links`
- Source entrypoints: `src/index.tsx` (TUI) and `src/index.ts` (no-op server)
- Package entrypoints: `dist/tui.tsx` (TUI) and `dist/index.js` (server)
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, plugin id `raulmoracode-links`, contract `1.22`, no capabilities.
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
- Render the whole column as one claim. The host adds a one-row gap between claims, so
  the column carries `marginTop={-1}` to cancel it; the buttons inside stack with no gap.
- Accept only absolute `http:` and `https:` URLs. Reject credentials, other schemes and
  malformed values; never open a `javascript:` or `file:` URL.
- Keep `options.links` normalization in `src/logic.ts` and unit tested: invalid entries
  dropped, duplicate URLs dropped, label limit 60, icon limit 8, default icon `U+2197`,
  at most 10 links.
- An absent `links` option keeps the three defaults; an explicit empty array hides the
  block.
- Launch with `spawn` and an argument array under a bounded timeout; kill and reject a
  launch that exceeds it and clear the busy guard in `finally`. Never build a shell
  command or interpolate the URL into a string.
- Keep the platform opener and error formatting in `src/logic.ts`; keep process probing
  and toasts in the view.
- Use `context.theme` colors, never hardcoded colors.
- Do not log URLs, prompts, file content or credentials.
- Show `context.ui.toast.show(...)` when the platform has no opener or the launch fails;
  do not swallow the failure. Use generic error text, not a raw `error.message`.
- Do not do filesystem or network work in `setup`; the launch happens only on click.
- Keep the per-session, per-link busy guard so a double click cannot start two launches.
- Keep each button focusable and activatable with `Return` or `Space` as well as mouse
  clicks.

- Desktop invariants:
  - In Desktop, contribute one direct icon button per configured link to `session.panel.end`; each opens its URL with `System.OpenExternal`. Default links use `icons/book.svg`, `icons/opencode.svg` and `icons/person.svg`; other links use `arrow-up-right`. Never open a nested menu/dialog and never render raw `javascript:` or `file:` URLs.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-links typecheck
pnpm test
pnpm build
opencode plugin list
opencode reload
```

`test/logic.test.ts` covers the defaults, normalization, URL validation, the limits, the
opener, error formatting and project scoping. The rendered UI and the actual browser
launch are manual checks: `pnpm check` does not cover the TUI.

## Change guidance

- Add a test for every change in `src/logic.ts`, especially new URL or config shapes.
- Keep the view thin; move parsing and formatting to `logic.ts`.
- Update `README.md` and the root `CHANGELOG.md` for user-visible changes.
