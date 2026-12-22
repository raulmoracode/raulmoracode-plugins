# @raulmoracode/opencode-gui-shared

Canonical source for the pure helpers that Desktop GUI plugins need but cannot import
across plugin folders at runtime.

`src/desktop.ts` owns the remote parser and the shared command timeout budget. The sync
script copies it into the six self-contained GUI plugins that use shared helpers —
`terminal`, `vscode`, `pull-requests`, `issues`, `repository` and `desktop-sidebar` — as
`src/desktop.ts` (`links` has no `src/desktop.ts`):

```sh
pnpm sync:gui-shared
```

`pnpm check:gui` verifies the generated copies are up to date. Do not edit the generated
plugin copies by hand; edit `packages/gui-shared/src/desktop.ts` and run the sync script.

The helper stays free of Node built-ins and `Intl`, and the package is private and not
published.
