# path

OpenCode plugin that requires a domain skill before editing matching files.

## Behavior

- Checks `write`, `edit` and `apply_patch`.
- Maps a glob to a required skill for every file path in an `apply_patch` payload.
- Uses the first matching rule per file.
- Warns by default; `mode: "block"` rejects the write until the skill is loaded.
- Fails open when a rule references a skill that does not exist or the catalog fails.
- Invalid rule entries are registered as diagnostics and reported by `doctor`.
- Combines warnings for all matched rules of one tool call into one instruction.
- Ignores `shell` commands and read-only tools.

## Configuration

Configure the published package; see the [installation guide](../../README.md#install)
for setup.

```json
{
  "plugins": [
    {
      "package": "@raulmoracode/opencode-path",
      "options": {
        "mode": "warn",
        "rules": [
          { "glob": "**/*.kicad_pcb", "skill": "kicad" },
          { "glob": "web/**", "skill": "frontend-engineering" }
        ]
      }
    }
  ]
}
```

`mode` defaults to `warn`. Start in `warn`, confirm the rules, then switch to `block`.

## Package

- Name: `@raulmoracode/opencode-path`
- Plugin ID: `raulmoracode.path`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)
