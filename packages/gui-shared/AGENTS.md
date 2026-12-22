# @raulmoracode/opencode-gui-shared

Canonical source copied into the seven self-contained Desktop GUI plugins that use shared
helpers: `terminal`, `vscode`, `pull-requests`, `issues`, `repository`, `desktop-sidebar`
and `links`.

## Rules

- Keep `src/desktop.ts` pure: no Node built-ins, no `Intl` and no runtime imports.
- `src/desktop.ts` owns remote parsing, timeout budgets, launch fallback, external-open
  error handling, busy button help, target path resolution and the shared repository and
  launch action slot helpers.
- Edit `src/desktop.ts` and run `pnpm sync:gui-shared`; never edit a generated
  `plugins/*/src/desktop.ts` copy by hand.
- Add a unit test under `test/` for every parser or helper change.
- The package is private and is never imported by plugins at runtime; the committed
  copies keep each of those GUI plugins self-contained for Desktop.

## Checks

```sh
pnpm --filter @raulmoracode/opencode-gui-shared typecheck
pnpm test
pnpm check:gui
```
