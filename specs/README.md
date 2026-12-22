# Formal models

## Skill admission gate

`SkillGate.tla` models the `policy` skill-admission state machine: parallel skill tool
calls reserve a skill in `pending` before checks await, prompt-selected skills validate
against loaded and in-flight skills, and `execute.after` promotes loaded skills or releases
failed calls.

Run the model with TLC through the workspace script:

```sh
pnpm check:tla
```

The script downloads the pinned TLA+ tools v1.8.0 jar from GitHub into
`node_modules/.cache/tla2tools-v1.8.0.jar` and verifies its SHA-256 checksum before
running TLC; a verified cache is reused and a corrupted one is downloaded again.
It requires Java 21 or newer on `PATH` (set `JAVA_BIN` to use another Java
executable), or point `TLA2TOOLS_JAR` at an existing tools jar to skip the download.
`pnpm check:tla` is not part of `pnpm check` because Java is an optional local
prerequisite; CI runs it as a separate step after setting up Java 21.

The checked configuration bounds the model to six skills (two orchestrators and four
support skills), a support limit of two and two concurrent calls, so the support budget
can exceed `1 + SupportLimit` within the bounded state space. It checks `TypeOK`,
`AtMostOneOrchestrator` and `SupportBudgetRespected`. The model corresponds to `policy`
mode `"block"` admission semantics and does not model warning-mode advisories, depth
enforcement, `require` approval, persistent storage or the OpenCode runtime.
