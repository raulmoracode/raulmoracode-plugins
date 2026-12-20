# repository

## What it does

Appends one clickable `Repository` button to the OpenCode TUI sidebar. Clicking it opens
the web page of the repository that contains the current session folder.

## Entrypoint

- Package: `@raulmoracode/opencode-repository`
- Plugin ID: `raulmoracode.repository`
- Source entrypoints: `src/index.tsx` (TUI) and `src/index.ts` (no-op server)
- Package entrypoints: `dist/tui.tsx` (TUI) and `dist/index.js` (server)
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, plugin id `raulmoracode-repository`, contract `1.22`, capability `process`.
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
- Resolve the repository from the session directory, never from the process cwd.
- Keep remote parsing in `src/logic.ts` and unit tested. SSH, `ssh://`, `git://` and HTTPS
  remotes must normalize to the same `https://host/owner/repo` URL.
- Never let credentials from an HTTPS remote reach the URL, a log or an error. The parser
  strips the userinfo component.
- Strip the `.git` suffix and trailing slashes; a remote without an owner and repository
  segment is not a web remote.
- Fall back to `gh repo view --json url` only when the remote cannot be parsed.
- Use `append: "sidebar.content"`; never replace the slot.
- Render one compact button: rounded border, the repository icon and the label. Do not add
  a header.
- Keep `marginTop={-1}` on the root box. The sidebar content column uses a one-row gap;
  the negative margin cancels it so the button sits directly under the previous block,
  which is the GitHub profile action in this workspace.
- Launch with `spawn` and an argument array under a bounded timeout; kill and reject a
  launch that exceeds it and clear the busy guard in `finally`. Never build a shell
  command or interpolate the URL into a string.
- Keep the platform opener and error formatting in `src/logic.ts`; keep command probing
  and toasts in the view.
- Use `context.theme` colors, never hardcoded colors.
- Do not log URLs, prompts, file content or credentials.
- Show an error toast with generic text when the folder cannot be resolved or the launch
  fails, and a warning toast when the remote or platform opener is unavailable. Do not
  swallow failures or show a raw `error.message`.
- Do not do filesystem or network work in `setup`; resolution happens only on click.
- Keep the per-session busy guard so a double click cannot start two launches.
- Keep the button focusable and activatable with `Return` or `Space` as well as mouse
  clicks.

- Desktop invariants:
  - In Desktop, contribute a direct repository icon button to `session.panel.end`; resolve the repository from the session directory with `git`/`gh` through `Process.RunAsync` and open it with `System.OpenExternal`. Never open a nested panel/menu and never log URLs or credentials.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-repository typecheck
pnpm test
pnpm build
opencode plugin list
opencode reload
```

`test/logic.test.ts` covers the remote parser, the `gh` fallback, the opener, error
formatting and project scoping. The rendered UI and the actual browser launch are manual
checks: `pnpm check` does not cover the TUI.

## Change guidance

- Add a test for every change in `src/logic.ts`, especially new remote forms.
- Keep the view thin; move parsing and formatting to `logic.ts`.
- Update `README.md` and the root `CHANGELOG.md` for user-visible changes.
