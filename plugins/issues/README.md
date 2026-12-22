# issues

OpenCode Desktop plugin that adds a direct issue icon button to the session sidebar
header (`session.panel.end`). Clicking it resolves the project repository from the
session folder and opens the project's issues page in the system browser.

## Behavior

- Resolves the repository from `git remote get-url origin`, falling back to
  `gh repo view --json url`.
- Opens the project issues page with `System.OpenExternal`: GitHub-style hosts use
  `<repository-url>/issues`, while GitLab hosts (a `gitlab` hostname label) use
  `<repository-url>/-/issues`. Rejects missing, invalid, Windows drive-path or
  credential-bearing repository URLs.
- Uses `Process.RunAsync` with argument arrays and one shared 8-second total timeout
  budget across `git` and `gh`.
- Shows a toast when no web remote is found; a rejected `Process.RunAsync` call is
  reported as a generic actionable error toast instead of "No web remote found", and raw
  exception messages or stderr are never shown. The `gh` fallback is only tried when
  `git` returns a non-ok result or an unusable remote.
- Ignores late results after the plugin is disposed: it stops updating the button and
  skips toasts once `ctx.Disposing` fires, while still releasing the busy guard.
- Declares only the `process` capability; GUI code avoids Node built-ins and `Intl`.
- Uses the local `icons/issue.svg` icon and semantic theme tokens.

## Package

- Name: `@raulmoracode/opencode-issues`
- Plugin ID: `raulmoracode-issues`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Pure helpers live in `src/logic.ts` and the generated `src/desktop.ts` (shared remote
  parsing and timeout budget synced from `packages/gui-shared`), unit tested in
  `test/logic.test.ts`.
