# Formal models

## Skill admission gate

`SkillGate.tla` models the `policy` skill-admission state machine: parallel skill tool
calls reserve a skill in `pending` before checks await, prompt-selected skills validate
against loaded and in-flight skills, and `execute.after` promotes loaded skills or releases
failed calls.

Run with TLC (the TLA+ tools jar is not vendored):

```sh
java -XX:+UseParallelGC -cp tla2tools.jar tlc2.TLC \
  -config specs/SkillGate.cfg specs/SkillGate.tla
```

The checked configuration bounds the model to six skills (two orchestrators and four
support skills), a support limit of two and two concurrent calls, so the support budget
can exceed `1 + SupportLimit` within the bounded state space. It checks `TypeOK`,
`AtMostOneOrchestrator` and `SupportBudgetRespected`. The model corresponds to `policy`
mode `"block"` admission semantics and does not model warning-mode advisories, depth
enforcement, `require` approval, persistent storage or the OpenCode runtime.
