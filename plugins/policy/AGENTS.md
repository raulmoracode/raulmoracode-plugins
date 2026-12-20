# policy

## What it does

This plugin enforces the composition rules declared by `raulmoracode-mode`:

- one orchestrator skill per session;
- a `max-depth` limit from the orchestrator composition (default `1`), with a `maxDepth`
  option override;
- a warning when the session exceeds `support-limit` (or a hard block in
  `mode: "block"`).

## Entrypoint

- Package: `@raulmoracode/opencode-policy`
- Plugin ID: `raulmoracode.policy`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)

## Invariants

- The first non-orchestrator skill is the primary; later non-orchestrator skills are
  supports. Any skill whose composition is an orchestrator is excluded from both counts.
- One orchestrator per session is always enforced, including for prompt-selected skills;
  support-budget overflow is advisory in `warn` and a hard rejection in `mode: "block"`.
- A missing or malformed composition block, or a failing skill catalog, must fail open.
  Never block because metadata is absent or unavailable.
- Reserve a pending skill synchronously before any awaited check and release it when the
  gate rejects or `execute.after` settles. Do not check loaded skills only after an await.
- Prompt-selected skills must be validated against loaded, pending and newly selected
  skills before they are tracked as loaded.
- The support budget is advisory by default. Only `mode: "block"` makes it a hard gate.
- Depth is computed by walking `parentID`; the child would be one level deeper. Do not
  infer depth from the tool input. A session lookup failure fails open.
- Successful skill loads are recorded in the core `execute.after` hook, not `execute.before`.
- Warnings use `ctx.session.instructions.entry.put`; a storage failure must not fail the
  skill load.
- Invalid numeric options fall back to defaults; do not accept `NaN`, negative, fractional
  or infinite limits. `maxDepth: 0` is valid and blocks subagents from a root session.
- Record discarded invalid option values, failed session lookups and failed warning writes
  with `recordDiagnostic` using `locationScope(ctx)`; keep the fail-open behavior and let
  `doctor` report the warnings.

The admission protocol is modeled in `specs/SkillGate.tla` with TLC bounds in
`specs/SkillGate.cfg`.

## Testing

```sh
pnpm test
pnpm build
opencode plugin list
opencode reload
```

`opencode plugin list` should report `raulmoracode.policy` after a service restart.

## Change guidance

- Add one test per gate and one for the fail-open path.
- Keep the plugin options in `README.md` and the root `CHANGELOG.md` in sync.
- Put shared parsing in `packages/core`, not in this plugin.
