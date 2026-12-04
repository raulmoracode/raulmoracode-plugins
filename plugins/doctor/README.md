# doctor

OpenCode plugin that validates the skill catalog and plugin configuration.

## Usage

Run `/doctor` in a session. The command is offline and never modifies anything.

It reports:

- duplicate skill IDs;
- skills with no content;
- malformed `## Composition` blocks;
- required skills that are missing;
- `path` rules that reference unknown skills;
- active plugins, the policy mode and the number of path rules.

## Configuration

```json
{
  "package": "../plugins/doctor",
  "options": {
    "requiredSkills": ["raulmoracode-mode"]
  }
}
```

`requiredSkills` defaults to `["raulmoracode-mode"]`.

## Package

- Name: `@raulmoracode/opencode-doctor`
- Plugin ID: `raulmoracode.doctor`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)
