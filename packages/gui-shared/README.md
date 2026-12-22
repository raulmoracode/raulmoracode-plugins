# @raulmoracode/opencode-gui-shared

Canonical source for the pure helpers that Desktop GUI plugins need but cannot import
across plugin folders at runtime.

`src/desktop.ts` owns the pure Desktop GUI helpers shared across plugins: the remote
parser, the shared command/launch timeout budget, external-open error handling, busy
button help, target path resolution and the repository/launch action slot helpers. The
sync script copies it into the seven self-contained GUI plugins that use shared helpers —
`terminal`, `vscode`, `pull-requests`, `issues`, `repository`, `desktop-sidebar` and
`links` — as `src/desktop.ts`:

```sh
pnpm sync:gui-shared
```

`pnpm check:gui` verifies the generated copies are up to date. Do not edit the generated
plugin copies by hand; edit `packages/gui-shared/src/desktop.ts` and run the sync script.

The helper stays free of Node built-ins and `Intl`, and the package is private and not
published.
