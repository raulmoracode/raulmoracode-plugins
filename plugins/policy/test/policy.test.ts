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

function createMock(options: Record<string, unknown> = {}, parentID?: string) {
  return createMockContext({
    parentID,
    options,
    skills: [
      { id: "raulmoracode-mode", content: ORCHESTRATOR },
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

  it("blocks nested subagents", async () => {
    const mock = createMock({}, "parent-session");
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
