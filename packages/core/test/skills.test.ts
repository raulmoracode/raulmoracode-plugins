import { describe, expect, it } from "vitest";
import { isOrchestrator, parseComposition } from "../src/skills";

const SKILL = `# Skill: example

## Composition

\`\`\`yaml
role: orchestrator
direct-invocation: yes
support-limit: 0-2
max-depth: 1
supports: []
\`\`\`

## Process

Do the thing.
`;

describe("parseComposition", () => {
  it("parses the orchestrator composition block", () => {
    const composition = parseComposition(SKILL);
    expect(composition).not.toBeNull();
    expect(composition?.role).toBe("orchestrator");
    expect(composition?.directInvocation).toBe(true);
    expect(composition?.supportLimit).toEqual({ min: 0, max: 2 });
    expect(composition?.maxDepth).toBe(1);
    expect(composition?.supports).toEqual([]);
    expect(isOrchestrator(composition)).toBe(true);
  });

  it("parses inline supports", () => {
    const composition = parseComposition(`## Composition

\`\`\`yaml
support-limit: 1
supports: [git-branch, git-pr]
\`\`\`
`);
    expect(composition?.supportLimit).toEqual({ min: 0, max: 1 });
    expect(composition?.supports).toEqual(["git-branch", "git-pr"]);
  });

  it("parses backtick-quoted inline supports", () => {
    const composition = parseComposition(`## Composition

\`\`\`yaml
role: specialist
supports: [\`understand-before-acting\`, \`follow-project-conventions\`]
\`\`\`
`);
    expect(composition?.supports).toEqual([
      "understand-before-acting",
      "follow-project-conventions",
    ]);
  });

  it("parses multiline supports", () => {
    const composition = parseComposition(`## Composition

\`\`\`yaml
supports:
  - \`understand-before-acting\`
  - follow-project-conventions
\`\`\`
`);
    expect(composition?.supports).toEqual([
      "understand-before-acting",
      "follow-project-conventions",
    ]);
  });

  it("returns null without a composition block", () => {
    expect(parseComposition("# Skill: no composition")).toBeNull();
    expect(parseComposition(undefined)).toBeNull();
  });

  it("returns null for malformed composition values", () => {
    const composition = parseComposition(`## Composition

\`\`\`yaml
role:
support-limit: many
max-depth: deep
\`\`\`
`);
    expect(composition).toBeNull();
  });

  it("returns null for malformed syntax and ignores later YAML sections", () => {
    expect(
      parseComposition(`## Composition

\`\`\`yaml
role orchestrator
\`\`\`
`),
    ).toBeNull();
    expect(
      parseComposition(`## Composition

No fence.

## Example

\`\`\`yaml
role: orchestrator
\`\`\`
`),
    ).toBeNull();
  });

  it("rejects fractional and trailing-garbage numbers", () => {
    expect(
      parseComposition(`## Composition

\`\`\`yaml
max-depth: 1.9
\`\`\`
`),
    ).toBeNull();
    expect(
      parseComposition(`## Composition

\`\`\`yaml
max-depth: 1abc
\`\`\`
`),
    ).toBeNull();
  });
});
