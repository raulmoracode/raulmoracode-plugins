import { registerPluginOptions, resetPluginOptions } from "@raulmoracode/opencode-core";
import { createMockContext } from "@raulmoracode/opencode-core/testing";
import { beforeEach, describe, expect, it } from "vitest";
import plugin from "../src/index";

const ORCHESTRATOR = `# Skill: raulmoracode-mode

## Composition

\`\`\`yaml
role: orchestrator
support-limit: 0-2
max-depth: 1
supports: []
\`\`\`
`;

function createMock(
  skills = [
    { id: "raulmoracode-mode", content: ORCHESTRATOR },
    { id: "code", content: "# Skill: code" },
    { id: "kicad", content: "# Skill: kicad" },
  ],
  options: Record<string, unknown> = {},
) {
  return createMockContext({
    skills,
    options,
    plugins: [{ id: "raulmoracode.require" }, { id: "raulmoracode.policy" }],
  });
}

async function runDoctor(mock: ReturnType<typeof createMock>): Promise<string> {
  await plugin.setup(mock.ctx);
  const command = mock.commands.get("doctor");
  expect(command).toBeDefined();
  await command?.execute({ sessionID: "s1" });
  return mock.messages[0] ?? "";
}

describe("doctor plugin", () => {
  beforeEach(() => {
    resetPluginOptions();
  });

  it("reports a healthy catalog", async () => {
    const report = await runDoctor(createMock());
    expect(report).toContain("[ok] No issues found.");
    expect(report).toContain("raulmoracode.require");
  });

  it("reports a missing required skill", async () => {
    const report = await runDoctor(createMock(undefined, { requiredSkills: ["missing"] }));
    expect(report).toContain("Required skill missing is missing.");
  });

  it("reports a path rule with an unknown skill", async () => {
    registerPluginOptions("raulmoracode.path", {
      rules: [{ glob: "**/*.kicad_pcb", skill: "missing" }],
    });

    const report = await runDoctor(createMock());
    expect(report).toContain("references unknown skill missing");
  });

  it("reports a malformed composition block", async () => {
    const report = await runDoctor(
      createMock([
        { id: "raulmoracode-mode", content: ORCHESTRATOR },
        { id: "broken", content: "# Skill: broken\n\n## Composition\n\nNo fence." },
      ]),
    );
    expect(report).toContain("Skill broken has a malformed composition block.");
  });

  it("reports a malformed composition block with a different heading case", async () => {
    const report = await runDoctor(
      createMock([
        { id: "raulmoracode-mode", content: ORCHESTRATOR },
        { id: "broken", content: "# Skill: broken\n\n## composition\n\nNo fence." },
      ]),
    );
    expect(report).toContain("Skill broken has a malformed composition block.");
  });

  it("reports duplicate skill ids", async () => {
    const report = await runDoctor(
      createMock([
        { id: "raulmoracode-mode", content: ORCHESTRATOR },
        { id: "code", content: "# Skill: code" },
        { id: "code", content: "# Skill: code again" },
      ]),
    );
    expect(report).toContain("Skill code appears 2 times.");
  });
});
