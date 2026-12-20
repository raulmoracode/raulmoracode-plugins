# @raulmoracode/opencode-core

Shared runtime for the raulmoracode OpenCode plugins.

It provides:

- Per-session state for loaded skills, approval flags and arbitrary plugin flags.
- A cached skill catalog and a parser for the `## Composition` block.
- Glob matching for path rules.
- Tool input helpers and shell command extraction.
- Git and GitHub command classification.
- A registry for plugin options, used by the doctor plugin.
- A mock plugin context for tests.

## Usage

```ts
import { Plugin } from "@opencode/plugin";
import {
  SkillCatalog,
  getLoadedSkills,
  markApproved,
  parseGitCommands,
} from "@raulmoracode/opencode-core";

export default Plugin.define({
  id: "example",
  async setup(ctx) {
    const skills = new SkillCatalog(ctx);
    const catalog = await skills.list();
    const commands = parseGitCommands("git status && git reset --hard");
  },
});
```

## Testing

Import the mock context from the testing export:

```ts
import { createMockContext, runToolBefore } from "@raulmoracode/opencode-core/testing";
```

The package is private and bundled into each server plugin that imports it by
`scripts/build.mjs`. Do not add it as a runtime dependency of a published plugin. Server
plugins should use these helpers instead of copying them; TUI and Desktop GUI packages
cannot import the core and keep their pure helpers in `src/logic.ts`.
