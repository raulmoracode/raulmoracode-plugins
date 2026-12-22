import {
  locationScope,
  recordDiagnostic,
  registerPluginOptions,
  resetDiagnostics,
  resetPluginOptions,
} from "@raulmoracode/opencode-core";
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
    resetDiagnostics();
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
    const mock = createMock();
    registerPluginOptions(
      "raulmoracode.path",
      { rules: [{ glob: "**/*.kicad_pcb", skill: "missing" }] },
      locationScope(mock.ctx),
    );

    const report = await runDoctor(mock);
    expect(report).toContain("[error] Path rule **/*.kicad_pcb references unknown skill missing.");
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

  it("does not report inline composition text as a malformed block", async () => {
    const report = await runDoctor(
      createMock([
        { id: "raulmoracode-mode", content: ORCHESTRATOR },
        {
          id: "inline",
          content: "# Skill: inline\n\nUse the phrase ## composition in prose without a heading.",
        },
      ]),
    );
    expect(report).not.toContain("Skill inline has a malformed composition block.");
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

  it("reports invalid path rules registered by the path plugin", async () => {
    const mock = createMock();
    registerPluginOptions(
      "raulmoracode.path",
      {
        rules: [],
        invalidRules: ["Path rule #1 is invalid: expected an object."],
      },
      locationScope(mock.ctx),
    );

    const report = await runDoctor(mock);
    expect(report).toContain("[error] Path rule #1 is invalid: expected an object.");
  });

  it("reports the normalized policy mode", async () => {
    const mock = createMock();
    registerPluginOptions("raulmoracode.policy", { mode: "block" }, locationScope(mock.ctx));

    const report = await runDoctor(mock);
    expect(report).toContain("Policy mode: block.");
  });

  it("reports discarded option diagnostics from other plugins", async () => {
    const mock = createMock();
    recordDiagnostic(
      "raulmoracode.policy",
      'Discarded invalid option "mode" (expected "warn" or "block"); using "warn".',
      undefined,
      locationScope(mock.ctx),
    );

    const report = await runDoctor(mock);
    expect(report).toContain(
      '[warn] raulmoracode.policy: Discarded invalid option "mode" (expected "warn" or "block"); using "warn".',
    );
  });

  it("reports discarded requiredSkills entries from its own options", async () => {
    const report = await runDoctor(
      createMock(undefined, { requiredSkills: ["raulmoracode-mode", 42] }),
    );
    expect(report).toContain("[warn] raulmoracode.doctor: Discarded 1 non-string");
  });

  it("reports recorded advisory diagnostics with their count", async () => {
    const mock = createMock();
    const scope = locationScope(mock.ctx);
    recordDiagnostic("raulmoracode.git", "Could not store the git reminder", undefined, scope);
    recordDiagnostic("raulmoracode.git", "Could not store the git reminder", undefined, scope);

    const report = await runDoctor(mock);
    expect(report).toContain("[warn] raulmoracode.git: Could not store the git reminder (2 times)");
  });

  it("does not report diagnostics recorded for a different location", async () => {
    recordDiagnostic(
      "raulmoracode.git",
      "from another location",
      undefined,
      locationScope({ location: { directory: "/other" } }),
    );

    const report = await runDoctor(createMock());
    expect(report).not.toContain("from another location");
  });

  it("ignores options registered for a different location", async () => {
    const mock = createMock();
    registerPluginOptions(
      "raulmoracode.policy",
      { mode: "block" },
      locationScope({ location: { directory: "/other" } }),
    );

    const report = await runDoctor(mock);
    expect(report).not.toContain("Policy mode: block.");
  });

  it("never throws when sending the report fails", async () => {
    const mock = createMock();
    Object.assign(mock.ctx.session, {
      synthetic: async () => {
        throw new Error("transport failed");
      },
    });
    await plugin.setup(mock.ctx);

    const command = mock.commands.get("doctor");
    await expect(command?.execute({ sessionID: "s1" })).resolves.toBeUndefined();
  });

  it("reports catalog failures as an error message", async () => {
    const mock = createMock();
    Object.assign(mock.ctx.skill, {
      list: async () => {
        throw new Error("catalog down");
      },
    });
    const report = await runDoctor(mock);
    expect(report).toContain("[error] Doctor failed: catalog down");
  });

  it("does not report no issues when warnings exist", async () => {
    const mock = createMock();
    recordDiagnostic("raulmoracode.policy", "Advisory warning", undefined, locationScope(mock.ctx));

    const report = await runDoctor(mock);
    expect(report).toContain("[warn] raulmoracode.policy: Advisory warning");
    expect(report).not.toContain("[ok] No issues found.");
  });

  it("reports skills with missing content", async () => {
    const report = await runDoctor(
      createMock([
        { id: "raulmoracode-mode", content: ORCHESTRATOR },
        { id: "empty", content: "   " },
      ]),
    );
    expect(report).toContain("Skill empty has no content.");
    expect(report).not.toContain("[ok] No issues found.");
  });

  it("reports non-string skill content without aborting the report", async () => {
    const report = await runDoctor(
      createMock([
        { id: "raulmoracode-mode", content: ORCHESTRATOR },
        { id: "broken", content: 42 as unknown as string },
        { id: "malformed", content: "# Skill: malformed\n\n## Composition\n\nNo fence." },
      ]),
    );
    expect(report).toContain("[error] Skill broken has no content.");
    expect(report).toContain("[error] Skill malformed has a malformed composition block.");
    expect(report).not.toContain("[error] Doctor failed");
    expect(report).toContain("Skills: 3.");
  });

  it("reports a malformed catalog response", async () => {
    const mock = createMock();
    Object.assign(mock.ctx.skill, {
      list: async () => ({ data: "not-a-list" }),
    });
    const report = await runDoctor(mock);
    expect(report).toContain("Skill catalog did not return a list.");
    expect(report).not.toContain("[ok] No issues found.");
  });

  it("reports invalid catalog entries", async () => {
    const report = await runDoctor(
      createMock([
        { id: "raulmoracode-mode", content: ORCHESTRATOR },
        null as unknown as { id: string; content: string },
      ]),
    );
    expect(report).toContain("Skill catalog contains an invalid entry.");
    expect(report).not.toContain("[ok] No issues found.");
  });
});
