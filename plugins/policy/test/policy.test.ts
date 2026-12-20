import { getLoadedSkills, markSkillLoaded, resetSessionStore } from "@raulmoracode/opencode-core";
import {
  createMockContext,
  runToolAfter,
  runToolBefore,
} from "@raulmoracode/opencode-core/testing";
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

const OTHER_ORCHESTRATOR = `# Skill: other-orchestrator

## Composition

\`\`\`yaml
role: orchestrator
support-limit: 0-2
max-depth: 1
supports: []
\`\`\`
`;

function createMock(
  options: Record<string, unknown> = {},
  context: { parentID?: string; sessionParents?: Record<string, string | undefined> } = {},
  orchestratorMaxDepth = 1,
) {
  const orchestrator = ORCHESTRATOR.replace("max-depth: 1", `max-depth: ${orchestratorMaxDepth}`);

  return createMockContext({
    ...context,
    options,
    skills: [
      { id: "raulmoracode-mode", content: orchestrator },
      { id: "other-orchestrator", content: OTHER_ORCHESTRATOR },
      { id: "code", content: "# Skill: code" },
      { id: "git-workflow", content: "# Skill: git-workflow" },
      { id: "git-pr", content: "# Skill: git-pr" },
      { id: "git-merge", content: "# Skill: git-merge" },
    ],
  });
}

function primeBudget(sessionID: string) {
  markSkillLoaded(sessionID, "raulmoracode-mode");
  markSkillLoaded(sessionID, "code");
  markSkillLoaded(sessionID, "git-workflow");
  markSkillLoaded(sessionID, "git-pr");
}

describe("policy plugin", () => {
  beforeEach(() => {
    resetSessionStore();
  });

  it("warns when the support budget is exceeded", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);
    primeBudget("s1");

    await runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "git-merge" } });

    expect(mock.instructions.get("plugin.policy.warning")).toMatch(/at most 2/);
  });

  it("blocks the support budget in block mode", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);
    primeBudget("s1");

    await expect(
      runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "git-merge" } }),
    ).rejects.toThrow(/at most 2/);
  });

  it("blocks a second orchestrator", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "raulmoracode-mode");

    await expect(
      runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "other-orchestrator" } }),
    ).rejects.toThrow(/already has an orchestrator/);
  });

  it("blocks the standard orchestrator after another orchestrator", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "other-orchestrator");

    await expect(
      runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "raulmoracode-mode" } }),
    ).rejects.toThrow(/already has an orchestrator/);
  });

  it("blocks nested subagents at max-depth 1", async () => {
    const mock = createMock({}, { sessionParents: { s1: "root", root: undefined } });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, { tool: "subagent", sessionID: "s1", input: { prompt: "review" } }),
    ).rejects.toThrow(/max-depth is 1/);
  });

  it("allows a subagent from a root session", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, { tool: "subagent", sessionID: "s1", input: { prompt: "review" } }),
    ).resolves.toBeUndefined();
  });

  it("reads max-depth from the orchestrator composition", async () => {
    const mock = createMock({}, { sessionParents: { s1: "root", root: undefined } }, 2);
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, { tool: "subagent", sessionID: "s1", input: { prompt: "review" } }),
    ).resolves.toBeUndefined();
  });

  it("allows a child subagent when maxDepth is 2", async () => {
    const mock = createMock({ maxDepth: 2 }, { sessionParents: { s1: "root", root: undefined } });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, { tool: "subagent", sessionID: "s1", input: { prompt: "review" } }),
    ).resolves.toBeUndefined();
  });

  it("blocks a grandchild at max-depth 2", async () => {
    const mock = createMock(
      { maxDepth: 2 },
      { sessionParents: { s2: "s1", s1: "root", root: undefined } },
    );
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, { tool: "subagent", sessionID: "s2", input: { prompt: "review" } }),
    ).rejects.toThrow(/max-depth is 2/);
  });

  it("allows nested subagents when depth enforcement is disabled", async () => {
    const mock = createMock(
      { enforceDepth: false },
      { sessionParents: { s1: "root", root: undefined } },
    );
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, { tool: "subagent", sessionID: "s1", input: { prompt: "review" } }),
    ).resolves.toBeUndefined();
  });

  it("records successful skill loads", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runToolAfter(mock, {
      tool: "skill",
      sessionID: "s1",
      status: "completed",
      input: { id: "code" },
    });

    expect(getLoadedSkills("s1")).toContain("code");
  });
});
