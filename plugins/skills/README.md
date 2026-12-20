# skills

OpenCode TUI sidebar plugin that shows which skills were activated in the current chat turn.

## What it shows

- A `Skills` header followed by one `<name>` line per activated skill.
- Skills in activation order, deduplicated by name.
- Nothing at all when no skill is active in the current turn.

## How it works

- `session.skill.activated` adds a skill as it loads, and `session.execution.started`
  resets that session's list for the new turn.
- The block is visible only while the session is `running`; when the agent stops, it
  disappears instead of leaving a static list behind.
- The list is scoped to the latest user message: when that message changes, the previous
  turn's skills are dropped and the list is rebuilt for the new turn. Messages without a
  string `id` still reset at the next user message.
- On mount and whenever messages change, it seeds the list from the latest user
  message's prompt-selected skills and every `type: "skill"` message after it.
- It also reads completed `skill` tool calls from assistant messages, because OpenCode
  does not always emit `session.skill.activated` for tool-loaded skills, and re-syncs the
  messages on `session.execution.succeeded`.
- Only skill ids and names are kept. Prompt text and file content are never recorded.
- State is tracked per session, so switching chats does not mix their skills.
- At most 20 skills are shown.

## Scope

The block only renders when the session directory and the plugin's project root are both
known and the session directory is the project or inside it. Paths are normalized first,
so `.` and `..` cannot escape the project; unknown directories and roots (for example a
`node_modules` install) render nothing. The TUI keeps plugin registrations for the
process lifetime, so this check stops the widget leaking into sessions from another
project.

## Options

`ignore` hides additional skill names from the block. The orchestrator
`raulmoracode-mode` is hidden by default because the prompt always loads it; set
`showOrchestrator: true` to show it again.

```json
{
  "plugins": [
    {
      "package": "../plugins/skills",
      "options": {
        "ignore": ["example-skill"]
      }
    }
  ]
}
```

Names are matched exactly. `ignore` defaults to `[]` and `showOrchestrator` to `false`.

## Install

Requires OpenCode 2.0 or newer. From this workspace, point the config at the package:

```json
{
  "plugins": ["../plugins/skills"]
}
```

The published package is `@raulmoracode/opencode-skills`.

## Package

- Name: `@raulmoracode/opencode-skills`
- Plugin ID: `raulmoracode.skills`
- Source entrypoint: `src/index.tsx`
- Package entrypoint: `dist/tui.tsx`
- Shared runtime: none. TUI plugins are copied without bundling; Solid and `@opentui/*`
  are provided by OpenCode at runtime.
