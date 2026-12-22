# policy

OpenCode plugin that enforces the `raulmoracode-mode` skill composition.

## Behavior

- **One orchestrator:** rejects a second skill whose composition declares
  `role: orchestrator`, including prompt-selected skills and concurrent loads.
- **Depth limit:** rejects a subagent when its child would exceed the orchestrator's
  `max-depth` (default `1`). A root session can create one subagent; a child can create
  another only when the limit is at least `2`. A session lookup failure fails open.
- **Support budget:** warns by default when a session exceeds the
  `support-limit`; set `mode: "block"` to reject the extra skill instead. Prompt-selected
  skills are validated before they are recorded as loaded.
- **State:** successful skill loads are recorded through
  `@raulmoracode/opencode-core`. Pending skill admissions are reserved while a gate is
  checking so parallel `skill` calls cannot pass against the same stale snapshot.

The first non-orchestrator skill is treated as the primary skill; later non-orchestrator
skills are supports. All orchestrator skills are excluded from the primary/support counts.
Invalid numeric options (`NaN`, negatives, fractions, `Infinity`) fall back to the
documented defaults and are recorded as `[warn]` diagnostics reported by `doctor`; the
same applies to an invalid `mode` or non-boolean `enforceDepth`. Session lookup and warning
storage failures also leave a diagnostic while still failing open.

## Configuration

Configure the published package; see the [installation guide](../../README.md#install)
for setup.

```json
{
  "plugins": [
    {
      "package": "@raulmoracode/opencode-policy",
      "options": {
        "mode": "warn",
        "defaultSupportLimit": 2,
        "maxDepth": 1,
        "enforceDepth": true
      }
    }
  ]
}
```

`mode` defaults to `warn`. `defaultSupportLimit` defaults to `2` and is used when the
orchestrator does not expose a `support-limit`. `maxDepth` overrides the orchestrator's
`max-depth`; when absent, the composition value is used, then `1`. `maxDepth` may be `0`
to block subagents launched from a root session; invalid values fall back as documented.
`enforceDepth` defaults to `true`; set it to `false` to disable the depth gate.

## Package

- Name: `@raulmoracode/opencode-policy`
- Plugin ID: `raulmoracode.policy`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)
