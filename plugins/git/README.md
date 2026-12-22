# git

OpenCode plugin that routes git and GitHub changes through the workflow skills.

## Behavior

- Adds a persistent session reminder to use `git-workflow` for git and GitHub changes and
  `git-safe` for destructive operations.
- Allows read-only commands by default.
- Requires `git-workflow` for mutating `git` and `gh` commands.
- Requires `git-safe` for destructive commands such as `reset --hard`, `clean -fd`,
  `push --force`, `push --mirror`, `push --prune`, `push origin :branch`,
  `restore <file>`, `checkout <file>`, `checkout -f`, `branch -D`, `branch -df`,
  `worktree remove -f` and `stash drop`.
- Detects `git -C`, chained commands, subshell/command substitutions, wrapper prefixes
  such as `sudo`/`env`/`time`/`command`, and common `gh` namespaces.
- Error messages name the command kind and subcommand, not raw arguments.

This is a guardrail, not a security boundary. Shell indirection such as variables or
aliases can still hide a command.

## Configuration

Configure the published package; see the [installation guide](../../README.md#install)
for setup.

```json
{
  "plugins": [
    {
      "package": "@raulmoracode/opencode-git",
      "options": {
        "requireForReadOnly": false,
        "requireSafeGitForDestructive": true,
        "remind": true
      }
    }
  ]
}
```

Set `requireForReadOnly: true` if you want `git status` and `git diff` to require
`git-workflow` too. Non-boolean option values fall back to the documented defaults and are
reported as `[warn]` diagnostics by `doctor`; a failed reminder write is also recorded as a
diagnostic while it retries on the next prompt or context event.

## Package

- Name: `@raulmoracode/opencode-git`
- Plugin ID: `raulmoracode.git`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)
