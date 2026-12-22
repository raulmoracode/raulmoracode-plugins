# usage

OpenCode plugin that records local skill usage and recent tool errors.

## Behavior

- Records skills selected from a prompt and skills loaded through the `skill` tool.
- Deduplicates skill events per session and skill, and retries a skill after a failed
  storage write.
- Records tool errors with a redacted, 200-character message; errors are recorded each
  time.
- Stores events in `ctx.storage`; nothing is sent over the network.
- Applies `retentionDays` and `maxEvents` when writing and when reporting.
- Summarizes retained tool errors by tool in `/usage`, sorted by descending count and then
  by tool name, before the recent error lines.
- Registers `/usage` for a summary.

It never records prompts, file content or credentials; URL credentials, bearer/Basic
authorization values, underscore-prefixed token/secret keys and common token/key patterns
are replaced with `[redacted]` before an error message is stored.

## Configuration

Configure the published package; see the [installation guide](../../README.md#install)
for setup.

```json
{
  "plugins": [
    {
      "package": "@raulmoracode/opencode-usage",
      "options": {
        "enabled": true,
        "retentionDays": 30,
        "maxEvents": 1000
      }
    }
  ]
}
```

`enabled` defaults to `true`, `retentionDays` to `30` and `maxEvents` to `1000`.
Set `enabled: false` to stop recording. Invalid option values fall back to these defaults
and are recorded as `[warn]` diagnostics reported by `doctor`; storage read/write failures
are recorded as diagnostics too without failing the tool call.

## Package

- Name: `@raulmoracode/opencode-usage`
- Plugin ID: `raulmoracode.usage`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)
