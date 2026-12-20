# policy

OpenCode plugin that enforces the `raulmoracode-mode` skill composition.

## Behavior

- **One orchestrator:** rejects a second skill whose composition declares
  `role: orchestrator`.
- **Depth limit:** rejects a subagent when its child would exceed the orchestrator's
  `max-depth` (default `1`). A root session can create one subagent; a child can create
  another only when the limit is at least `2`.
- **Support budget:** warns by default when a session exceeds the
  `support-limit`; set `mode: "block"` to reject the extra skill instead.
- **State:** successful skill loads are recorded through
  `@raulmoracode/opencode-core`.

The first non-orchestrator skill is treated as the primary skill. Skills loaded after it
are supports.

## Configuration

```json
{
  "plugins": [
    {
      "package": "../plugins/policy",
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
`max-depth`; when absent, the composition value is used, then `1`. `enforceDepth` defaults
to `true`; set it to `false` to disable the depth gate.

## Package

- Name: `@raulmoracode/opencode-policy`
- Plugin ID: `raulmoracode.policy`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)
