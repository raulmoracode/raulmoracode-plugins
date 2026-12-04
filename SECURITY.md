# Security

## Supported versions

This project is pre-1.0. Security fixes land on `main` and are released as a new patch
version of the affected plugin.

## Reporting a vulnerability

Do not open a public issue. Report privately through GitHub Security Advisories:

https://github.com/raulmoracode/raulmoracode-plugins/security/advisories/new

Include:

- the affected plugin and version or commit
- reproduction steps or a proof of concept
- the impact and the conditions required to trigger it
- any suggested fix or mitigation

Do not include credentials, personal data or exploit details in a public issue. This is a
personal project, so no response SLA is promised, but reports will be acknowledged as soon
as possible.

## Scope

In scope:

- the plugin runtime code under `plugins/`
- the shared runtime code under `packages/core`
- the loading and configuration examples in this repository
- the build script and the CI and release workflows

Out of scope:

- vulnerabilities in OpenCode itself, in third-party dependencies, or in the skills
  catalog. Report those to their maintainers.
