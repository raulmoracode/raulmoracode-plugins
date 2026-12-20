# pull-requests

OpenCode Desktop plugin that adds a direct pull-request icon button to the session
sidebar header (`session.panel.end`). Clicking it resolves the project repository from
the session folder and opens the project's pull requests page in the system browser.

## Behavior

- Resolves the repository from `git remote get-url origin`, falling back to
  `gh repo view --json url`.
- Opens `<repository-url>/pulls` with `System.OpenExternal`; rejects missing, invalid,
  Windows drive-path or credential-bearing repository URLs.
- Uses `Process.RunAsync` with argument arrays and an 8-second timeout.
- Shows a toast when no web remote is found or the launch fails.
- Declares only the `process` capability; GUI code avoids Node built-ins and `Intl`.
- Uses the local `icons/pull-request.svg` icon and semantic theme tokens.

## Package

- Name: `@raulmoracode/opencode-pull-requests`
- Plugin ID: `raulmoracode-pull-requests`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Pure helpers live in `src/logic.ts` and are unit tested in `test/logic.test.ts`.
