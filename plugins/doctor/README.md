# doctor

OpenCode plugin that validates the skill catalog and plugin configuration.

## Usage

Run `/doctor` in a session. The command is offline and never modifies anything.

It reports:

- duplicate skill IDs;
- skills with no content;
- malformed `## Composition` blocks;
- required skills that are missing;
- invalid `path` rule entries and rules that reference unknown skills as `[error]` entries;
- discarded invalid plugin option values and recorded advisory failures as `[warn]`
  diagnostics, scoped to the current location;
- active plugins, the normalized policy mode and the number of valid path rules.

Desktop GUI-only plugins run in the Desktop process outside `/doctor`, so their option
diagnostics are surfaced by the plugin UI (for example, `links` shows a toast for discarded
entries). Server plugins record diagnostics through the shared core registry and `/doctor`
reports them for the current location.

## Configuration

Configure the published package; see the [installation guide](../../README.md#install)
for setup.

```json
{
  "plugins": [
    {
      "package": "@raulmoracode/opencode-doctor",
      "options": {
        "requiredSkills": ["raulmoracode-mode"]
      }
    }
  ]
}
```

`requiredSkills` defaults to `["raulmoracode-mode"]`.

Load `doctor` after `policy` and `path` in `.opencode/opencode.json`; it reads the plugin
options those plugins register during setup.

## Package

- Name: `@raulmoracode/opencode-doctor`
- Plugin ID: `raulmoracode.doctor`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)
