# branch

OpenCode TUI sidebar plugin that shows the current git branch, its pull request and its
linked issue.

## What it shows

- One line with the current branch, a pull request icon and an issue icon.
- The pull request icon opens the PR whose head is the current branch.
- The issue icon opens the issue number encoded in `<prefix>/<number>-<slug>` branches.
- A missing URL renders the icon dimmed and non-clickable.
- A merged pull request uses the merge glyph, a closed one the closed glyph, and a closed
  issue the check glyph.

## Scope

The line only renders for sessions whose directory is the project that loaded the plugin.
The TUI keeps plugin registrations for the process lifetime, so this check stops the
widget leaking into sessions from another project.

## Requirements

- `gh` on `PATH` and GitHub authentication for the pull request lookup.
- Network access to GitHub for `gh pr list`; the rest of the view works offline.
- A Nerd Font with the Material Design, Octicon and Codicon glyphs. Without one, set
  `icons: "text"` to use `BR`, `PR`, `MG`, `CL`, `#` and `OK` instead. The branch uses
  Material Design `source-branch`; the pull request uses Octicon `git-pull-request`,
  Octicon `git-merge` when merged and Codicon `git-pull-request-closed` when closed; the
  issue uses Codicon `issues` and Material Design `check-circle-outline` when closed.
- `open` on macOS; `xdg-open` on Linux. Other platforms show a warning instead of
  opening the URL.

## Data sources

- Branch: `context.data.location.vcs.info(location())?.branch.current`.
- Repository: `git remote get-url origin`, falling back to
  `gh repo view --json nameWithOwner`.
- Pull request: `gh pr list --head <branch> --json number,url,state --limit 1`, cached per
  branch.
- Issue: `gh issue view <number> --repo <owner/repo> --json state`, cached per issue.
- Issue: derived from `<prefix>/<number>-<slug>`, for example `feat/35-branch` opens
  issue `#35`.

Commands run in the session directory with argument arrays, never through a shell.

## Desktop

The same package exports `./gui-experimental` (`plugin.toml`, entry `gui/init.ts`). In
OpenCode Desktop it adds a `Branch` panel to the session side sidebar with the current
branch, pull request state and issue state, plus buttons to open each link. Branch,
repository and issue state are resolved with `git`/`gh` through `Process.RunAsync` and
cached per directory; links open with `System.OpenExternal`. `plugin.toml` declares the
`process` capability.

## Install

Requires OpenCode 2.0 or newer. From this workspace, point the config at the package:

```json
{
  "package": "../plugins/branch"
}
```

To use the text fallback:

```json
{
  "package": "../plugins/branch",
  "options": {
    "icons": "text"
  }
}
```

The published package is `@raulmoracode/opencode-branch`.

## Package

- Name: `@raulmoracode/opencode-branch`
- Plugin ID: `raulmoracode.branch`
- Source entrypoint: `src/index.tsx`
- Package entrypoint: `dist/tui.tsx`
- Desktop entrypoint: `plugin.toml` -> `gui/init.ts` (`./gui-experimental`)
- Shared runtime: none. TUI plugins are copied without bundling; Solid and `@opentui/*`
  are provided by OpenCode at runtime.
