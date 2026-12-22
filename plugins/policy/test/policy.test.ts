import {
  getDiagnostics,
  getLoadedSkills,
  getPendingSkills,
  getPluginOptions,
  locationScope,
  markSkillLoaded,
  resetDiagnostics,
  resetPluginOptions,
  resetSessionStore,
} from "@raulmoracode/opencode-core";
import {
  createMockContext,
  runPromptHook,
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
    resetDiagnostics();
    resetPluginOptions();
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

  it("blocks a root subagent when maxDepth is 0", async () => {
    const mock = createMock({ maxDepth: 0 });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, { tool: "subagent", sessionID: "s1", input: { prompt: "review" } }),
    ).rejects.toThrow(/max-depth is 0/);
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

  it("reserves an admitted skill until a completed execute.after releases it", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "code" } });
    expect(getPendingSkills("s1")).toEqual(["code"]);
    expect(getLoadedSkills("s1")).not.toContain("code");

    await runToolAfter(mock, {
      tool: "skill",
      sessionID: "s1",
      status: "completed",
      input: { id: "code" },
    });
    expect(getPendingSkills("s1")).toEqual([]);
    expect(getLoadedSkills("s1")).toContain("code");
  });

  it("releases the pending reservation on an error execute.after without loading the skill", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "code" } });
    expect(getPendingSkills("s1")).toEqual(["code"]);

    await runToolAfter(mock, {
      tool: "skill",
      sessionID: "s1",
      status: "error",
      input: { id: "code" },
    });
    expect(getPendingSkills("s1")).toEqual([]);
    expect(getLoadedSkills("s1")).not.toContain("code");
  });

  it("leaves no pending reservation when a second orchestrator is rejected", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "raulmoracode-mode");

    await expect(
      runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "other-orchestrator" } }),
    ).rejects.toThrow(/already has an orchestrator/);
    expect(getPendingSkills("s1")).toEqual([]);
    expect(getLoadedSkills("s1")).toEqual(["raulmoracode-mode"]);
  });

  it("leaves no pending reservation when the block-mode budget rejects a skill", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);
    primeBudget("s1");

    await expect(
      runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "git-merge" } }),
    ).rejects.toThrow(/at most 2/);
    expect(getPendingSkills("s1")).toEqual([]);
  });

  it("leaves no pending reservation when the prompt hook rejects a second orchestrator", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "raulmoracode-mode");

    await expect(
      runPromptHook(mock, {
        sessionID: "s1",
        prompt: { text: "fix it", skills: [{ id: "other-orchestrator" }] },
      }),
    ).rejects.toThrow(/already has an orchestrator/);
    expect(getPendingSkills("s1")).toEqual([]);
  });

  it("leaves no pending reservation when the prompt hook rejects skills over the block-mode budget", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);
    primeBudget("s1");

    await expect(
      runPromptHook(mock, {
        sessionID: "s1",
        prompt: { text: "fix it", skills: [{ id: "git-pr" }, { id: "git-merge" }] },
      }),
    ).rejects.toThrow(/at most 2/);
    expect(getPendingSkills("s1")).toEqual([]);
  });

  it("does not treat another orchestrator as the primary skill", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "other-orchestrator");
    markSkillLoaded("s1", "code");
    markSkillLoaded("s1", "git-workflow");

    await expect(
      runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "git-pr" } }),
    ).resolves.toBeUndefined();
  });

  it("ignores invalid numeric options", async () => {
    const mock = createMock({ mode: "block", defaultSupportLimit: Number.NaN });
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "raulmoracode-mode");
    markSkillLoaded("s1", "code");
    markSkillLoaded("s1", "git-workflow");

    await expect(
      runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "git-pr" } }),
    ).resolves.toBeUndefined();
    expect(getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message)).toContain(
      'Discarded invalid option "defaultSupportLimit" (expected a non-negative integer); using 2.',
    );
  });

  it("records diagnostics for every discarded option value", async () => {
    const mock = createMock({
      mode: "other",
      defaultSupportLimit: -1,
      maxDepth: 1.5,
      enforceDepth: "yes",
    });
    await plugin.setup(mock.ctx);

    const messages = getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message);
    expect(messages).toHaveLength(4);
    expect(messages.join("\n")).toMatch(/mode/);
    expect(messages.join("\n")).toMatch(/defaultSupportLimit/);
    expect(messages.join("\n")).toMatch(/maxDepth/);
    expect(messages.join("\n")).toMatch(/enforceDepth/);
  });

  it("registers only normalized effective options", async () => {
    const mock = createMock({
      mode: "other",
      defaultSupportLimit: -1,
      maxDepth: 1.5,
      enforceDepth: "yes",
    });
    await plugin.setup(mock.ctx);

    expect(getPluginOptions("raulmoracode.policy", locationScope(mock.ctx))).toEqual({
      mode: "warn",
      defaultSupportLimit: 2,
      enforceDepth: true,
    });
  });

  it("registers a valid maxDepth of 0", async () => {
    const mock = createMock({ maxDepth: 0 });
    await plugin.setup(mock.ctx);

    expect(getPluginOptions("raulmoracode.policy", locationScope(mock.ctx))).toEqual({
      mode: "warn",
      defaultSupportLimit: 2,
      enforceDepth: true,
      maxDepth: 0,
    });
  });

  it("blocks parallel orchestrator loads against a stale snapshot", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    const results = await Promise.allSettled([
      runToolBefore(mock, {
        tool: "skill",
        sessionID: "s1",
        input: { id: "raulmoracode-mode" },
      }),
      runToolBefore(mock, {
        tool: "skill",
        sessionID: "s1",
        input: { id: "other-orchestrator" },
      }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
  });

  it("blocks parallel skill loads that exceed the support budget", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "raulmoracode-mode");
    markSkillLoaded("s1", "code");
    markSkillLoaded("s1", "git-workflow");

    const results = await Promise.allSettled([
      runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "git-pr" } }),
      runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "git-merge" } }),
    ]);

    const fulfilled = results.find((result) => result.status === "fulfilled");
    const rejected = results.find((result) => result.status === "rejected");
    expect(fulfilled).toBeDefined();
    expect(rejected?.status).toBe("rejected");
    if (rejected?.status === "rejected") {
      expect(String(rejected.reason)).toMatch(/at most 2/);
    }

    const admitted = results[0].status === "fulfilled" ? "git-pr" : "git-merge";
    await runToolAfter(mock, {
      tool: "skill",
      sessionID: "s1",
      status: "completed",
      input: { id: admitted },
    });
    expect(getLoadedSkills("s1")).toContain(admitted);
  });

  it("rejects prompt-selected orchestrators in block mode", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);

    await expect(
      runPromptHook(mock, {
        sessionID: "s1",
        prompt: {
          text: "fix it",
          skills: [{ id: "raulmoracode-mode" }, { id: "other-orchestrator" }],
        },
      }),
    ).rejects.toThrow(/already has an orchestrator/);
    expect(getLoadedSkills("s1")).toEqual([]);
  });

  it("rejects prompt-selected orchestrators in warn mode too", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(
      runPromptHook(mock, {
        sessionID: "s1",
        prompt: {
          text: "fix it",
          skills: [{ id: "raulmoracode-mode" }, { id: "other-orchestrator" }],
        },
      }),
    ).rejects.toThrow(/already has an orchestrator/);
    expect(getLoadedSkills("s1")).toEqual([]);
  });

  it("rejects a prompt-selected orchestrator while another is in flight", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runToolBefore(mock, {
      tool: "skill",
      sessionID: "s1",
      input: { id: "raulmoracode-mode" },
    });

    await expect(
      runPromptHook(mock, {
        sessionID: "s1",
        prompt: { text: "fix it", skills: [{ id: "other-orchestrator" }] },
      }),
    ).rejects.toThrow(/already has an orchestrator/);
  });

  it("warns on prompt-selected skills over the support budget in warn mode", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "raulmoracode-mode");
    markSkillLoaded("s1", "code");
    markSkillLoaded("s1", "git-workflow");

    await runPromptHook(mock, {
      sessionID: "s1",
      prompt: {
        text: "fix it",
        skills: [{ id: "git-pr" }, { id: "git-merge" }],
      },
    });

    expect(mock.instructions.get("plugin.policy.warning")).toMatch(/at most 2/);
    expect(getLoadedSkills("s1")).toContain("git-pr");
    expect(getLoadedSkills("s1")).toContain("git-merge");
  });

  it("rejects prompt-selected skills over the support budget in block mode", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "raulmoracode-mode");
    markSkillLoaded("s1", "code");
    markSkillLoaded("s1", "git-workflow");

    await expect(
      runPromptHook(mock, {
        sessionID: "s1",
        prompt: {
          text: "fix it",
          skills: [{ id: "git-pr" }, { id: "git-merge" }],
        },
      }),
    ).rejects.toThrow(/at most 2/);
    expect(getLoadedSkills("s1")).toEqual(["raulmoracode-mode", "code", "git-workflow"]);
  });

  it("fails open when the skill catalog rejects", async () => {
    const mock = createMock({ mode: "block" });
    Object.assign(mock.ctx.skill, {
      list: async () => {
        throw new Error("catalog unavailable");
      },
    });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "other-orchestrator" } }),
    ).resolves.toBeUndefined();
    expect(getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message)).toContain(
      "Skill catalog request failed; failing open: catalog unavailable",
    );
  });

  it("fails open on depth when a session lookup rejects", async () => {
    const mock = createMock({ maxDepth: 1 }, { sessionParents: { s1: "root" } });
    Object.assign(mock.ctx.session, {
      get: async () => {
        throw new Error("session lookup failed");
      },
    });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, { tool: "subagent", sessionID: "s1", input: { prompt: "review" } }),
    ).resolves.toBeUndefined();
  });

  it("fails open on depth when a later parent lookup rejects", async () => {
    const mock = createMock({ maxDepth: 1 }, { sessionParents: { s1: "root" } });
    Object.assign(mock.ctx.session, {
      get: async ({ sessionID }: { sessionID: string }) => {
        if (sessionID === "s1") {
          return { id: "s1", parentID: "root" };
        }
        throw new Error("parent lookup failed");
      },
    });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, { tool: "subagent", sessionID: "s1", input: { prompt: "review" } }),
    ).resolves.toBeUndefined();
    expect(getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message)).toContain(
      "Session lookup failed while checking subagent depth; failing open: parent lookup failed",
    );
  });

  it("does not fail a skill load when storing the policy warning fails", async () => {
    const mock = createMock();
    Object.assign(mock.ctx.session.instructions.entry, {
      put: async () => {
        throw new Error("storage unavailable");
      },
    });
    await plugin.setup(mock.ctx);
    primeBudget("s1");

    await expect(
      runToolBefore(mock, { tool: "skill", sessionID: "s1", input: { id: "git-merge" } }),
    ).resolves.toBeUndefined();
    expect(getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message)).toContain(
      "Could not store policy warning instruction: storage unavailable",
    );
  });

  it("ignores malformed prompt events without throwing", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(runPromptHook(mock, null)).resolves.toBeUndefined();
    await expect(runPromptHook(mock, undefined)).resolves.toBeUndefined();
    await expect(runPromptHook(mock, "not-an-event")).resolves.toBeUndefined();
    await expect(runPromptHook(mock, { sessionID: "s1" })).resolves.toBeUndefined();
    await expect(
      runPromptHook(mock, { sessionID: "", prompt: { skills: [] } }),
    ).resolves.toBeUndefined();
    await expect(
      runPromptHook(mock, { sessionID: 42, prompt: { skills: [] } }),
    ).resolves.toBeUndefined();
    await expect(runPromptHook(mock, { sessionID: "s1", prompt: null })).resolves.toBeUndefined();
    expect(getLoadedSkills("s1")).toEqual([]);
  });
});
