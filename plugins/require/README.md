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

## Load it

From a project config, relative paths resolve from the config file:

```json
{
  "plugins": ["../plugins/require"]
}
```

The skill must be available at the same location, for example:

```json
{
  "skills": ["https://raulmoracode.github.io/raulmoracode-skills/"]
}
```

## Package

- Name: `@raulmoracode/opencode-require`
- Plugin ID: `raulmoracode.require`
- Source entrypoint: `src/index.ts`
- Package entrypoint: `dist/index.js`
- Shared runtime: `@raulmoracode/opencode-core` (bundled at build time)

After editing the source, run `pnpm build` and `opencode reload`.
