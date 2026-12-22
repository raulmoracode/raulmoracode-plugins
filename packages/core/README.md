# @raulmoracode/opencode-core

Shared runtime for the raulmoracode OpenCode plugins.

It provides:

- Per-session state for loaded skills, approval flags and arbitrary plugin flags. Reads do
  not create session entries, and idle session state expires after 24 hours without a
  write.
- Reservation helpers for in-flight skill admissions so plugin gates can check loaded and
  pending skills atomically before awaiting.
- A cached skill catalog and a parser for the `## Composition` block. Catalog reads return
  an empty list on failure or malformed data and never cache a failed request; concurrent
  list calls share one request, plugins invalidate on each user prompt and `invalidate()`
  fences stale responses.
- Glob matching for path rules.
- Tool input helpers, patch path extraction and shell command extraction.
- Git and GitHub command classification.
- A registry for plugin options, used by the doctor plugin, scoped by `locationScope(ctx)`
  so multiple locations in one server process do not overwrite each other.
- A bounded, deduplicated diagnostics registry (`recordDiagnostic`/`getDiagnostics`) with
  credential-redacted messages, scoped by `locationScope(ctx)` so `/doctor` can report
  discarded options and advisory failures per location.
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
`scripts/build.mjs`. The bundled copy keeps its runtime state (session store, plugin option
registry and diagnostics registry) on `globalThis` under a `Symbol.for` key so every plugin
bundle in the same process shares one registry and one session store. Do not add a
module-local state copy back for shared data. Do not add it as a runtime dependency of a
published plugin.
Server plugins should use these helpers instead of copying them; Desktop GUI packages
cannot import the core, so plugin-specific pure helpers live in `src/logic.ts` while
shared GUI helpers are vendored into `src/desktop.ts` and `src/desktop/*.ts` from
`packages/gui-shared/src/desktop.ts` and `packages/gui-shared/src/desktop/*.ts`.
