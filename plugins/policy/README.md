# policy

OpenCode plugin that enforces the `raulmoracode-mode` skill composition.

## Behavior

- **One orchestrator:** rejects a second skill whose composition declares
  `role: orchestrator`.
- **Depth limit:** rejects subagents launched from a child session when the
  orchestrator declares `max-depth: 1`.
- **Support budget:** warns by default when a session exceeds the
  `support-limit`; set `mode: "block"` to reject the extra skill instead.
- **State:** successful skill loads are recorded through
  `@raulmoracode/opencode-core`.

The first non-orchestrator skill is treated as the primary skill. Skills loaded after it
are supports.

## Configuration

```json
{
  "package": "../plugins/policy",
  "options": {
    "mode": "warn",
    "defaultSupportLimit": 2,
    "enforceDepth": true
  }
}
```

`mode` defaults to `warn`. `defaultSupportLimit` defaults to `2` and is used when the
orchestrator does not expose a `support-limit`. `enforceDepth` defaults to `true`.

## Package

- Name: `@raulmoracode/opencode-policy`
- Plugin ID: `raulmoracode.policy`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)
