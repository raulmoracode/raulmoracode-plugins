# @raulmoracode/opencode-core

Shared runtime for the raulmoracode OpenCode plugins.

It provides:

- Per-session state for loaded skills, approval flags and arbitrary plugin flags.
- A cached skill catalog and a parser for the `## Composition` block.
- Glob matching for path rules.
- Tool input and shell command normalization.
- Git and GitHub command classification.
- A registry for plugin options, used by the doctor plugin.
- A mock plugin context for tests.

## Usage

```ts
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

The package is private and bundled into each plugin by `scripts/build.mjs`. Do not add it
as a runtime dependency of a published plugin and do not copy its helpers into individual
plugins.
