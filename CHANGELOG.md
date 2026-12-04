# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- pnpm workspace for OpenCode plugins.
- `require-orchestrator` plugin, which requires the `raulmoracode-mode` skill before
  file changes and subagent launches.
- Repository documentation, security policy, code ownership and agent instructions.
- Biome, editor settings, a pinned Node version and a shared dependency catalog with a
  one-day minimum release age.
- Husky and commitlint validation for the 16 workflow prefixes.
- CI checks, tag-driven npm publishing and Dependabot updates.
- Shared plugin core with session state, skill composition parsing, path matching and git
  command classification, plus a Vitest test suite.

[Unreleased]: https://github.com/raulmoracode/raulmoracode-plugins/commits/main
