# links

## What it does

Contributes one direct icon button per configured external link to the OpenCode Desktop
session sidebar header (`session.panel.end`). Each click opens its URL with
`System.OpenExternal`.

## Entrypoint

- Package: `@raulmoracode/opencode-links`
- Plugin ID: `raulmoracode-links`
- Desktop GUI: `plugin.toml` -> `gui/init.ts`, contract `1.22`, no capabilities.
- Package entrypoint: `plugin.toml` (`./gui-experimental`)
- Pure helpers: `src/logic.ts` and the generated `src/desktop.ts` barrel plus
  `src/desktop/*.ts` modules, tested in `test/logic.test.ts`.

## Invariants

- Keep the plugin self-contained in `gui/` plus pure helpers in `src/logic.ts` and the
  generated `src/desktop.ts` barrel plus `src/desktop/*.ts` modules; do not import
  `packages/core` or another plugin package.
- Edit shared helpers in `packages/gui-shared/src/desktop.ts` or
  `packages/gui-shared/src/desktop/*.ts` and run `pnpm sync:gui-shared`; never edit the
  generated `src/desktop.ts` or `src/desktop/*.ts` copies by hand.
- Keep GUI code free of Node built-ins and `Intl`; pure helpers live in `src/logic.ts`
  and the generated `src/desktop.ts` barrel plus `src/desktop/*.ts` modules and are unit
  tested.
- Contribute one direct icon button per configured link to `session.panel.end` in slot
  order 40; never open a nested menu or dialog.
- Accept only absolute `http:` and `https:` URLs. Reject credentials, other schemes and
  malformed values; never open a `javascript:` or `file:` URL.
- Keep `options.links` normalization in `src/logic.ts` and unit tested: invalid entries
  dropped, duplicate URLs dropped, label limit 60, at most 10 links. `inspectLinks` must
  describe every discarded entry and the GUI must show a warning toast rather than dropping
  invalid options silently; the toast shows the first three messages plus a count when more
  are discarded. Desktop-only options are outside the server `/doctor` process.
- An absent `links` option keeps the three defaults (Skills catalogue, OpenCode console,
  GitHub profile); an explicit empty array hides the buttons. Derive the default icon map
  from `DEFAULT_LINKS` via `linkIcon`; never duplicate default URLs in the GUI.
- Use the shared `openExternalSafely` helper with the validated URL; it awaits
  `System.OpenExternal`, catches sync throws and rejected promises with a generic
  actionable error toast, and suppresses error toasts after disposal. Do not swallow
  failures and never include raw exception messages in toasts. Track disposal with
  `ctx.Disposing.Connect`. No process capability is needed.
- Use semantic theme tokens and local SVG icons: `icons/book.svg`, `icons/opencode.svg`
  and `icons/person.svg` for the default links and `arrow-up-right` for other URLs. Never
  use icon fonts or hardcoded colors.
- Do not log URLs, prompts, file content or credentials.

## Testing

```sh
pnpm --filter @raulmoracode/opencode-links typecheck
pnpm test
pnpm check:gui
pnpm build
opencode plugin list
```

`test/logic.test.ts` covers the defaults, URL validation, `inspectLinks` diagnostics,
diagnostic summary, default icon lookup, the limits and error formatting. `test/gui.test.ts`
covers the warning diagnostic toast, rejected and synchronous `OpenExternal` errors,
suppressed error toasts after disposal and an explicit empty `links` array. The rendered
buttons and the actual browser launch are manual checks with OpenCode Desktop.

## Change guidance

- Add a test for every change in `src/logic.ts`, especially new URL or config shapes.
- Keep the GUI entry thin; move parsing and formatting to `src/logic.ts`.
- Update `README.md` and the root `CHANGELOG.md` for user-visible changes.
