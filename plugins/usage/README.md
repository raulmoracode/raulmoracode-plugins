# usage

OpenCode plugin that records local skill usage and recent tool errors.

## Behavior

- Records skills selected from a prompt and skills loaded through the `skill` tool.
- Deduplicates per session and skill.
- Records tool errors with a 200-character message.
- Stores events in `ctx.storage`; nothing is sent over the network.
- Registers `/usage` for a summary.

It never records prompts, file content or credentials.

## Configuration

```json
{
  "package": "../plugins/usage",
  "options": {
    "enabled": true,
    "retentionDays": 30,
    "maxEvents": 1000
  }
}
```

`enabled` defaults to `true`, `retentionDays` to `30` and `maxEvents` to `1000`.
Set `enabled: false` to stop recording.

## Package

- Name: `@raulmoracode/opencode-usage`
- Plugin ID: `raulmoracode.usage`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)
