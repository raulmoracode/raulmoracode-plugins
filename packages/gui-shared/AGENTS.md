# @raulmoracode/opencode-gui-shared

Canonical source copied into the seven self-contained Desktop GUI plugins that use shared
helpers: `terminal`, `vscode`, `pull-requests`, `issues`, `repository`, `desktop-sidebar`
and `links`.

## Layout

- `src/desktop.ts` is the barrel re-exporting the modules under `src/desktop/`.
- `src/desktop/timeout.ts` owns `TimeoutBudget` and `createTimeoutBudget`.
- `src/desktop/remote.ts` owns remote parsing, the `gh` fallback and
  `resolveRepositoryUrl`, importing `createTimeoutBudget` from `./timeout`.
- `src/desktop/launch.ts` owns target path resolution and `launchWithFallback`, importing
  `createTimeoutBudget` from `./timeout`.
- `src/desktop/actions.ts` owns busy button help, `openExternalSafely` and the shared
  launch/repository action slot helpers, importing from `./remote` and `./launch`.

## Rules

- Keep every helper pure: no Node built-ins, no `Intl` and no runtime imports outside these
  desktop modules.
- Keep existing exports, names and behavior identical through the `src/desktop.ts` barrel
  so imports from `./desktop` keep working.
- Edit `src/desktop.ts` or `src/desktop/*.ts` and run `pnpm sync:gui-shared`; never edit a
  generated `plugins/*/src/desktop.ts` or `plugins/*/src/desktop/*.ts` copy by hand.
- The sync script copies the barrel and all modules as `src/desktop.ts` and
  `src/desktop/{actions,launch,remote,timeout}.ts` into each of the seven plugins.
- Add a unit test under `test/` for every parser or helper change.
- The package is private and is never imported by plugins at runtime; the committed
  copies keep each of those GUI plugins self-contained for Desktop.

## Checks

```sh
pnpm --filter @raulmoracode/opencode-gui-shared typecheck
pnpm test
pnpm check:gui
```
