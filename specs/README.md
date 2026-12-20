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

The checked configuration bounds the model to five skills (two orchestrators), a support
limit of two and two concurrent calls. It checks `TypeOK`, `AtMostOneOrchestrator` and
`SupportBudgetRespected`. It does not model `require` approval, warning-mode budget
advisories, persistent session storage or the OpenCode runtime itself.
