# Release links 0.1.1

- **Release date:** 2026-12-24
- **Plugin:** `links`
- **Version:** 0.1.1
- **npm package:** `@raulmoracode/opencode-links@0.1.1`
- **Release commit:** `e62bb6d3f0277b3569d25540f07bcaaad1640dcb`
- **Tag / GitHub Release:** [`links-v0.1.1`](https://github.com/raulmoracode/raulmoracode-plugins/releases/tag/links-v0.1.1)
- **Release owner:** `raulmoracode`
- **Rollback:** see [CONTRIBUTING.md](../../CONTRIBUTING.md#rollback)

## Changes

- Updated the default `Skills catalogue` button URL in `plugins/links/src/logic.ts`
  to `https://skills.raulmoracode.com/catalogue.html`.
- Updated the links unit test, plugin README defaults/options example, and bumped
  `plugins/links/package.json` and `plugins/links/plugin.toml` to `0.1.1`.
- Repository configuration and installation docs now use
  `https://skills.raulmoracode.com/` as the skills catalog base URL.

## Release identity

- `dist.integrity`: `sha512-drWRZwTe9gwGCYR5Y8m9+FdeQvtAzZWWTMdZgdad2qOOa8ECBZIEHuchjui6UW5pVIHc/5BYCJMCx6p30CJf3A==`
- `dist.shasum`: `790214dc7f83447da7ef085377ac042b255db140`
- Attestation: `https://registry.npmjs.org/-/npm/v1/attestations/@raulmoracode%2fopencode-links@0.1.1`
- Release workflow run: [51624417859](https://github.com/raulmoracode/raulmoracode-plugins/actions/runs/51624417859)
- Main CI run for the release commit: [51624257610](https://github.com/raulmoracode/raulmoracode-plugins/actions/runs/51624257610)

## Related changes

- PRs: #330 (skills catalog URL in repo config/docs), #332 (TLA+ tools checksum
  refresh after upstream v1.8.0 asset republish), #334 (links default catalogue URL and
  0.1.1 version bump).
- Issues: #329, #331, #333, OPS #335, release record #336.

## Verification

- `pnpm exec vitest run plugins/links/test/logic.test.ts` — 19 tests passed.
- `node scripts/check-release.mjs links-v0.1.1` — tag/version metadata matched.
- `pnpm check` — Biome, workspace typecheck, tests, GUI check, manifest check, release
  check and build passed.
- Packed `@raulmoracode/opencode-links@0.1.1` tarball contained `LICENSE`, `README.md`,
  `plugin.toml`, `gui/`, `src/` and `package.json`/`plugin.toml` at version `0.1.1`;
  `src/logic.ts` contained `https://skills.raulmoracode.com/catalogue.html`.
- Clean npm install of `@raulmoracode/opencode-links@0.1.1` succeeded; `npm audit
  signatures` reported 1 verified registry signature and 1 verified attestation; the
  installed package contained the new catalogue URL, `LICENSE` and `plugin.toml`
  version `0.1.1`.
- `npm view @raulmoracode/opencode-links@0.1.1` reported `latest: 0.1.1`; no staged
  approval was needed for this run.

## Notes

- All other plugins remain at `0.1.0`; this release changes only `links`.
- Rollback follows the fix-forward procedure in `CONTRIBUTING.md#rollback`; published
  versions and tags are immutable.
