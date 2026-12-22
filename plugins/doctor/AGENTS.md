# doctor

## What it does

This plugin registers `/doctor`, an offline validation command for the skill catalog and
plugin configuration. It reports duplicate IDs, missing content, malformed composition
blocks, missing required skills, invalid path rule entries and path rules that reference
unknown skills as errors, and discarded invalid plugin option values and recorded advisory
failures as `[warn]` diagnostics.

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
- A malformed composition block or malformed catalog response is an error, but a skill
  without a composition block is valid. Report a skill whose `content` is missing,
  non-string or blank as `Skill <id> has no content.` without aborting the report.
- Report invalid path rule entries and path rules that reference unknown skills as
  `[error]` entries.
- Report discarded invalid plugin option values and recorded advisory diagnostics from
  `getDiagnostics(locationScope(ctx))` as `[warn]` entries, including those from server
  plugins; never turn a diagnostic into a blocking error.
- The report is sent with `ctx.session.synthetic`, not a model prompt. A failure while
  running the checks is reported as text and a failure while sending the report must not
  throw.
- `requiredSkills` defaults to `["raulmoracode-mode"]`.
- The command reads normalized options registered during setup. Keep `doctor` after
  `policy` and `path` in `.opencode/opencode.json`; the shared core runtime makes the
  registry visible across plugin bundles in the same process, scoped to the current
  location. Desktop GUI-only plugins are outside this process and report discarded option
  entries in their own UI.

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
