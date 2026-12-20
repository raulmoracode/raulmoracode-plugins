# skills

## What it does

Appends a `Skills` block to the OpenCode TUI sidebar with one `<name>` line for each
skill activated in the current chat turn. The block is hidden when the list is empty.

## Entrypoint

- Package: `@raulmoracode/opencode-skills`
- Plugin ID: `raulmoracode.skills`
- Source entrypoints: `src/index.tsx` (TUI) and `src/index.ts` (no-op server)
- Package entrypoints: `dist/tui.tsx` (TUI) and `dist/index.js` (server)
- Shared runtime: none. TUI plugins are copied, not bundled.

## Invariants

- Keep the no-op server entrypoint. OpenCode rejects a package with no server or GUI
  entrypoint before it reads `./tui`.
- Scope the sidebar contribution to the project that loaded the plugin: render nothing
  when the session's `location.directory` or the plugin's project root is unknown or
  outside the project. Resolve `.` and `..` before comparing paths. The TUI keeps the
  registration for the process lifetime.
- Keep the plugin self-contained. Do not import `packages/core` or another plugin: the
  build copies `src/` to `dist/`, and a relative core import would reach the runtime
  loader raw.
- Use live `session.skill.activated` events for new activations and replay the message
  list on mount and message changes for sessions that already have a turn.
- Reset the list on `session.execution.started` and when the latest user message changes;
  keep reducer state per session so multiple chats do not bleed into each other. When the
  latest user message has no string `id`, derive the turn key from the user-message count
  so a new turn still resets while updates within the same turn keep their skills.
- Store only skill ids and names. Never record prompt text, file content or credentials.
- The list is per turn, not a history. Rebuild it from the latest user message and drop
  the previous turn's skills when that message changes.
- Show the block only while `context.data.session.status(sessionID)` is `running`; an idle
  session shows nothing.
- Hide `raulmoracode-mode` by default: the prompt always loads it, so it is noise in the
  sidebar. `showOrchestrator: true` opts back in.
- Read skills loaded with the `skill` tool from completed `tool` parts in assistant
  messages; do not rely only on `session.skill.activated`, which is not emitted for every
  tool load. Re-sync messages on `session.execution.succeeded` so the list sees them.
- Use `append: "sidebar.content"`; do not replace the slot.
- Theme colors come from `context.theme`, never hardcoded.
- Do not do network or filesystem work in `setup`.
- Read the `ignore` option defensively and default it to `[]`.

## Testing

```sh
pnpm test
pnpm build
opencode plugin list
opencode reload
```

`test/logic.test.ts` covers deduplication and order, reset, message seeding, ignore
filtering and the cap. The rendered UI is a manual check: `pnpm check` does not cover the
TUI.

## Change guidance

- Add a test for every change in `src/logic.ts`.
- Keep the view thin; move parsing, seeding and filtering into `logic.ts`.
- Update `README.md` and this file when behavior, options or invariants change.
- User-visible changes need a release note through the root changelog process.
