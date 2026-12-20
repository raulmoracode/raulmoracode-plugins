# ADR-0001: Consolidate Desktop sidebar info in one panel plugin

**Date:** 2026-12-20
**Status:** accepted

## Context

The Desktop session side sidebar needed Context usage, Session Tokens, Skills, GitHub
details and cards for the other open pull requests visible together without extra
clicks ([#148](https://github.com/raulmoracode/raulmoracode-plugins/issues/148)). The
Desktop GUI plugin runtime compiles `gui/init.ts` directly, reads no files outside the
plugin folder, and documents only `ctx.AddPanel` and
`ctx.AddSlot({ at: "session.panel.end" })`; there is no documented nested slot or
plugin-composes-another-plugin UI mechanism. GUI parts cannot import `packages/core` or
another plugin package, and must avoid Node built-ins and `Intl`.

## Decision

One GUI-only plugin, `plugins/desktop-sidebar`, contributes one consolidated `Sidebar`
panel with all sections, auto-selected when the sidebar transitions from closed to open.
Internally the plugin is organized into section modules (usage, skills, github and
pull-requests), with pure helpers in section modules under `src/` and `src/logic.ts` as
the barrel. The action plugins (`terminal`, `vscode`, `links`, `pull-requests`, `issues`,
`repository`) stay separate GUI-only plugins adding header buttons through
`session.panel.end` in slot order 20/30/40/48/49/50.

## Alternatives considered

### Alternative 1: Separate plugin per section plus a composer sidebar plugin

- **Pros:** each section would be a small independent package.
- **Cons:** Desktop cannot compose another plugin's UI and every GUI part must be
  self-contained in its own folder, so the composer would have to duplicate section logic
  and state coordination across packages.
- **Why not:** it adds packages without removing coupling and duplicates logic that cannot
  live in `packages/core` for a GUI part.

### Alternative 2: Multiple `AddPanel` panels, one per section

- **Pros:** simpler per-panel code and no shared panel container.
- **Cons:** the information is split across tabs the user has to switch between.
- **Why not:** the required UX is one combined panel that is auto-selected when the
  sidebar opens.

### Alternative 3: Keep one giant unmodularized plugin

- **Pros:** no internal module boundaries to maintain.
- **Cons:** a single large GUI file and logic module become harder to read and change.
- **Why not:** maintainability suffers as the panel grows.

## Consequences

### Positive

- The sidebar shows one auto-selected panel with Context usage, Session Tokens, Skills,
  GitHub details and other open PR cards.
- One package boundary means the panel ships, versions and publishes as a unit.
- Section modules keep internal changes localized while remaining one plugin.

### Negative

- The sections must be packaged and published together; changing one section touches the
  single `desktop-sidebar` package.
- Header actions stay in separate action packages because they compose through
  `session.panel.end` slots rather than inside the panel.
- GUI code cannot share helpers through `packages/core`; pure helpers stay in the
  plugin's `src/` section modules with `src/logic.ts` as the barrel.

## Risks

- A future Desktop API could add nested slot or cross-plugin composition support; revisit
  this decision if that happens.
- The panel could grow beyond a maintainable size; revisit if the section modules are no
  longer sufficient.
