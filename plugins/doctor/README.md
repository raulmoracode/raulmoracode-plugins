# doctor

OpenCode plugin that validates the skill catalog and plugin configuration.

## Usage

Run `/doctor` in a session. The command is offline and never modifies anything.

It reports:

- duplicate skill IDs;
- skills with no content;
- malformed `## Composition` blocks;
- required skills that are missing;
- invalid `path` rule configuration and rules that reference unknown skills;
- active plugins, the normalized policy mode and the number of valid path rules.

## Configuration

```json
{
  "plugins": [
    {
      "package": "../plugins/doctor",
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
