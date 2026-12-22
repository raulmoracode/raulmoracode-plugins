# require

OpenCode plugin that requires the `raulmoracode-mode` orchestrator skill.

It has three jobs:

- **Prompt admission:** prefixes every user prompt with `@raulmoracode-mode`
  unless the prompt already mentions or selects the skill.
- **Child sessions:** injects the orchestrator content into the system context
  when a session did not pass through the prompt hook (for example, subagents).
- **Tool gate:** rejects `write`, `edit`, `apply_patch`, `subagent` and `task`
  calls until the session has loaded `raulmoracode-mode`. Subagent prompts are
  also prefixed with the skill mention.

## Missing skill or failing catalog

The plugin **fails closed**. If `raulmoracode-mode` is missing or the skill catalog
fails, the session stays unapproved:

- Prompt admission still prefixes the prompt with `@raulmoracode-mode`, but does not
  approve the session.
- The context hook injects a fallback warning that requires the orchestrator skill.
- `skill` tool calls are allowed so the orchestrator can be loaded later.
- Mutating file tools (`write`, `edit`, `apply_patch`) and `subagent`/`task` launches are
  blocked with an error naming the skill and the action to take.

Failing open is intentionally rejected because it would let a session bypass the
repository's mandatory workflow. To recover, make the catalog or `raulmoracode-mode`
skill available, or load it with `skill({ id: "raulmoracode-mode" })`. A failed catalog
request is recorded as a `[warn]` diagnostic reported by `doctor`.

## Load it

Add the published package to your project or global `opencode.json(c)`:

```json
{
  "plugins": ["@raulmoracode/opencode-require"]
}
```

The skill must be available from the configured skills catalog, for example:

```json
{
  "skills": ["https://raulmoracode.github.io/raulmoracode-skills/"]
}
```

See the [installation guide](../../README.md#install) for the full setup and
requirements.

## Package

- Name: `@raulmoracode/opencode-require`
- Plugin ID: `raulmoracode.require`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)

After editing the source, run `pnpm build` and `opencode reload`.
