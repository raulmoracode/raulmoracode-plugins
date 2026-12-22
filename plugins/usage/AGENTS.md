# usage

## What it does

This plugin keeps a local usage log and exposes it through `/usage`:

- skill selected from a prompt;
- skill loaded with the `skill` tool;
- tool errors, truncated to 200 characters.

`/usage` reports the event total, skill counts, per-tool error counts for retained errors
and the five most recent errors. Skill events are deduplicated per session and skill; tool
errors are recorded each time. Events are stored in `ctx.storage`. Nothing leaves the
machine.

## Entrypoint

- Package: `@raulmoracode/opencode-usage`
- Plugin ID: `raulmoracode.usage`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)

## Invariants

- Never record prompt text, file content, credentials or full tool output. Redact URL
  credentials, bearer/Basic authorization values, underscore-prefixed token/secret keys
  and common token/key patterns in error messages before truncating to 200 characters.
- Deduplicate skill events per session so a prompt mention and a tool load count once.
  Mark the dedupe key only after the write succeeds so a failed write can retry. Bound the
  dedupe cache with the retention window.
- Serialize writes through one promise chain; do not interleave read-modify-write cycles.
  Share one in-flight load promise and wait for pending writes before reporting.
- A storage failure must not fail the tool call. Usage is advisory. Handle missing error
  messages without dereferencing undefined.
- Apply `retentionDays` and `maxEvents` on every write and on load/report. Invalid or
  non-integer limits fall back to defaults and are recorded with `recordDiagnostic` and
  `locationScope(ctx)`.
- Storage read/write and report failures are advisory: record a diagnostic with
  `recordDiagnostic` and still never throw from a hook or command.
- `enabled: false` disables recording and makes `/usage` say so.

## Testing

```sh
pnpm test
pnpm build
opencode plugin list
/usage
```

`opencode plugin list` should report `raulmoracode.usage` after a service restart.

## Change guidance

- Add a test for every new event type and every retention rule.
- Keep the report compact; the command is for humans, not a data export.
- Do not add network calls to this plugin.
