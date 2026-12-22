# @raulmoracode/opencode-gui-shared

Canonical source for the pure helpers that Desktop GUI plugins need but cannot import
across plugin folders at runtime.

`src/desktop.ts` is the barrel that re-exports the focused helper modules under
`src/desktop/`:

- `timeout.ts` — `TimeoutBudget` and `createTimeoutBudget`, one shared deadline for
  sequential attempts.
- `remote.ts` — `parseRemoteUrl`, `parseGhRepoUrl`, `repositoryPageUrl`,
  `resolveRepositoryUrl` and the command timeout/runner types; uses `./timeout`.
- `launch.ts` — `resolveTargetPath`, `LaunchStep`, `LaunchRunner` and
  `launchWithFallback`; uses `./timeout`.
- `actions.ts` — `ACTION_BUSY_LABEL`, `buttonHelp`, `openExternalSafely` and the shared
  action-slot config, action factories and registration helpers; uses `./remote` and
  `./launch`.

The sync script copies the barrel and every module into the seven self-contained GUI
plugins that use shared helpers — `terminal`, `vscode`, `pull-requests`, `issues`,
`repository`, `desktop-sidebar` and `links` — as `src/desktop.ts` plus
`src/desktop/{actions,launch,remote,timeout}.ts`:

```sh
pnpm sync:gui-shared
```

`pnpm check:gui` verifies the generated copies are up to date. Do not edit the generated
plugin copies by hand; edit `packages/gui-shared/src/desktop.ts` or
`packages/gui-shared/src/desktop/*.ts` and run the sync script.

The helpers stay free of Node built-ins and `Intl`, and the package is private and not
published.
