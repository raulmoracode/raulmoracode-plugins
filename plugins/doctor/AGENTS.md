# doctor

## What it does

This plugin registers `/doctor`, an offline validation command for the skill catalog and
plugin configuration. It reports duplicate IDs, missing content, malformed composition
blocks, missing required skills and path rules that reference unknown skills.

## Entrypoint

- Package: `@raulmoracode/opencode-doctor`
- Plugin ID: `raulmoracode.doctor`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)

## Invariants

- Never modify the catalog or configuration; the command is read-only.
- Never make a network request. The report is built from `ctx.skill.list()`,
  `ctx.plugin.list()` and the registered plugin options.
- A malformed composition block is an error, but a skill without a composition block is
  valid.
- The report is sent with `ctx.session.synthetic`, not a model prompt.
- `requiredSkills` defaults to `["raulmoracode-mode"]`.
- The command reads options registered during setup. Keep `doctor` after `policy` and
  `path` in `.opencode/opencode.json`.

## Testing

```sh
pnpm test
pnpm build
opencode plugin list
/doctor
```

`opencode plugin list` should report `raulmoracode.doctor` after a service restart.

## Change guidance

- Add a test for every new validation.
- Report errors as text; never throw from the command.
- Keep the option registry in `packages/core` as the source of other plugins' options.
