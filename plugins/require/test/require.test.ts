import {
  getDiagnostics,
  isApproved,
  locationScope,
  markSkillLoaded,
  resetDiagnostics,
  resetSessionStore,
} from "@raulmoracode/opencode-core";
import {
  createMockContext,
  runContextHook,
  runPromptHook,
  runToolAfter,
  runToolBefore,
} from "@raulmoracode/opencode-core/testing";
import { beforeEach, describe, expect, it } from "vitest";
import plugin from "../src/index";

function createMock(skills = [{ id: "raulmoracode-mode", content: "# Skill: raulmoracode-mode" }]) {
  return createMockContext({ skills });
}

describe("require plugin", () => {
  beforeEach(() => {
    resetSessionStore();
    resetDiagnostics();
  });

  it("prefixes prompts and approves the session", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    const event = { sessionID: "s1", prompt: { text: "fix it", skills: [] } };
    await runPromptHook(mock, event);

    expect(event.prompt.text).toBe("@raulmoracode-mode\n\nfix it");
    expect(isApproved("s1")).toBe(true);
  });

  it("does not duplicate an existing mention", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    const event = { sessionID: "s1", prompt: { text: "@raulmoracode-mode fix it", skills: [] } };
    await runPromptHook(mock, event);

    expect(event.prompt.text).toBe("@raulmoracode-mode fix it");
  });

  it("blocks writes until the orchestrator is approved", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, { tool: "write", sessionID: "s2", input: { path: "src/index.ts" } }),
    ).rejects.toThrow(/requires the raulmoracode-mode skill/);
  });

  it("approves after a successful skill load", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runToolAfter(mock, {
      tool: "skill",
      sessionID: "s2",
      status: "completed",
      input: { id: "raulmoracode-mode" },
    });

    expect(isApproved("s2")).toBe(true);
  });

  it("approves after a successful skill load even when already marked loaded", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);
    markSkillLoaded("s-loaded", "raulmoracode-mode");

    await runToolAfter(mock, {
      tool: "skill",
      sessionID: "s-loaded",
      status: "completed",
      input: { id: "raulmoracode-mode" },
    });

    expect(isApproved("s-loaded")).toBe(true);
  });

  it("prefixes subagent prompts after approval", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runToolAfter(mock, {
      tool: "skill",
      sessionID: "s3",
      status: "completed",
      input: { id: "raulmoracode-mode" },
    });

    const event = { tool: "subagent", sessionID: "s3", input: { prompt: "review the diff" } };
    await runToolBefore(mock, event);

    expect(event.input.prompt).toBe("@raulmoracode-mode\n\nreview the diff");
  });

  it("does not approve when the orchestrator skill is missing", async () => {
    const mock = createMock([]);
    await plugin.setup(mock.ctx);

    const event = { sessionID: "s1", prompt: { text: "fix it", skills: [] } };
    await runPromptHook(mock, event);

    expect(isApproved("s1")).toBe(false);
    await expect(
      runToolBefore(mock, { tool: "write", sessionID: "s1", input: { path: "src/index.ts" } }),
    ).rejects.toThrow(/requires the raulmoracode-mode skill/);
  });

  it("injects context once for concurrent context calls", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    const events = [
      { sessionID: "s4", system: [] as Array<{ type: string; text: string }> },
      { sessionID: "s4", system: [] as Array<{ type: string; text: string }> },
    ];
    await Promise.all(events.map((event) => runContextHook(mock, event)));

    const injected = events.flatMap((event) => event.system);
    expect(injected).toHaveLength(1);
    expect(injected[0]?.text).toMatch(/mandatory_skill/);
    expect(isApproved("s4")).toBe(true);
  });

  it("fails closed with a warning when the skill catalog rejects", async () => {
    const mock = createMock();
    Object.assign(mock.ctx.skill, {
      list: async () => {
        throw new Error("catalog unavailable");
      },
    });
    await plugin.setup(mock.ctx);

    const contextEvent = { sessionID: "s5", system: [] as Array<{ type: string; text: string }> };
    await expect(runContextHook(mock, contextEvent)).resolves.toBeUndefined();
    expect(contextEvent.system).toHaveLength(1);
    expect(contextEvent.system[0]?.text).toMatch(/requires the raulmoracode-mode skill/);
    expect(isApproved("s5")).toBe(false);

    const promptEvent = { sessionID: "s5", prompt: { text: "fix it", skills: [] } };
    await expect(runPromptHook(mock, promptEvent)).resolves.toBeUndefined();
    expect(promptEvent.prompt.text).toBe("@raulmoracode-mode\n\nfix it");
    expect(isApproved("s5")).toBe(false);
    expect(getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message)).toContain(
      "Could not load the skill catalog for raulmoracode-mode; failing closed: catalog unavailable",
    );
  });

  it("blocks mutating tools when the skill catalog rejects", async () => {
    const mock = createMock();
    Object.assign(mock.ctx.skill, {
      list: async () => {
        throw new Error("catalog unavailable");
      },
    });
    await plugin.setup(mock.ctx);

    for (const tool of ["write", "edit", "apply_patch"]) {
      await expect(
        runToolBefore(mock, { tool, sessionID: "s6", input: { path: "src/index.ts" } }),
      ).rejects.toThrow(
        /requires the raulmoracode-mode skill.*skill\(\{ id: "raulmoracode-mode" \}\)/,
      );
    }
  });

  it("blocks subagent and task launches when the skill catalog rejects", async () => {
    const mock = createMock();
    Object.assign(mock.ctx.skill, {
      list: async () => {
        throw new Error("catalog unavailable");
      },
    });
    await plugin.setup(mock.ctx);

    for (const tool of ["subagent", "task"]) {
      await expect(
        runToolBefore(mock, { tool, sessionID: "s7", input: { prompt: "review it" } }),
      ).rejects.toThrow(
        /requires the raulmoracode-mode skill.*skill\(\{ id: "raulmoracode-mode" \}\)/,
      );
    }
  });

  it("injects exactly one fallback warning for concurrent context calls when the catalog rejects", async () => {
    const mock = createMock();
    let calls = 0;
    Object.assign(mock.ctx.skill, {
      list: async () => {
        calls += 1;
        await Promise.resolve();
        throw new Error("catalog unavailable");
      },
    });
    await plugin.setup(mock.ctx);

    const events = [
      { sessionID: "s8", system: [] as Array<{ type: string; text: string }> },
      { sessionID: "s8", system: [] as Array<{ type: string; text: string }> },
    ];
    await Promise.all(events.map((event) => runContextHook(mock, event)));

    const injected = events.flatMap((event) => event.system);
    expect(injected).toHaveLength(1);
    expect(injected[0]?.text).toMatch(/requires the raulmoracode-mode skill/);
    expect(calls).toBe(1);
    expect(isApproved("s8")).toBe(false);
  });

  it("does not prefix or approve from a rejected catalog prompt when the skill is already mentioned", async () => {
    const mock = createMock();
    Object.assign(mock.ctx.skill, {
      list: async () => {
        throw new Error("catalog unavailable");
      },
    });
    await plugin.setup(mock.ctx);

    const event = {
      sessionID: "s9",
      prompt: { text: "@raulmoracode-mode fix it", skills: [] },
    };
    await runPromptHook(mock, event);

    expect(event.prompt.text).toBe("@raulmoracode-mode fix it");
    expect(isApproved("s9")).toBe(false);
  });

  it("allows skill tool calls before approval so the orchestrator can be loaded", async () => {
    const mock = createMock();
    Object.assign(mock.ctx.skill, {
      list: async () => {
        throw new Error("catalog unavailable");
      },
    });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, {
        tool: "skill",
        sessionID: "s10",
        input: { id: "raulmoracode-mode" },
      }),
    ).resolves.toBeUndefined();
    expect(isApproved("s10")).toBe(false);
  });

  it("does not prefix a prompt that selects the orchestrator by string id", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    const event = {
      sessionID: "s11",
      prompt: { text: "fix it", skills: ["raulmoracode-mode"] },
    };
    await runPromptHook(mock, event);

    expect(event.prompt.text).toBe("fix it");
    expect(isApproved("s11")).toBe(true);
  });

  it("handles non-array prompt skills without throwing", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    const event = {
      sessionID: "s12",
      prompt: { text: "fix it", skills: "raulmoracode-mode" },
    };
    await expect(runPromptHook(mock, event)).resolves.toBeUndefined();
    expect(event.prompt.text).toBe("@raulmoracode-mode\n\nfix it");
    expect(isApproved("s12")).toBe(true);
  });

  it("ignores malformed or missing prompt events without throwing", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(runPromptHook(mock, null)).resolves.toBeUndefined();
    await expect(runPromptHook(mock, { sessionID: "s12" })).resolves.toBeUndefined();
    await expect(runPromptHook(mock, { sessionID: "s12", prompt: null })).resolves.toBeUndefined();
    await expect(
      runPromptHook(mock, { sessionID: "s12", prompt: { text: 42, skills: "raulmoracode-mode" } }),
    ).resolves.toBeUndefined();
    await expect(
      runPromptHook(mock, {
        sessionID: "s12",
        prompt: { text: "fix it", skills: [null, 42, { id: 7 }, { id: "raulmoracode-mode" }] },
      }),
    ).resolves.toBeUndefined();
  });

  it("ignores null and primitive catalog entries", async () => {
    const mock = createMock([
      null as unknown as { id: string; content: string },
      42 as unknown as { id: string; content: string },
      { id: "raulmoracode-mode", content: "# Skill: raulmoracode-mode" },
    ]);
    await plugin.setup(mock.ctx);

    const event = { sessionID: "s12", prompt: { text: "fix it", skills: [] } };
    await expect(runPromptHook(mock, event)).resolves.toBeUndefined();
    expect(event.prompt.text).toBe("@raulmoracode-mode\n\nfix it");
    expect(isApproved("s12")).toBe(true);
  });

  it("recovers after a synchronous skill catalog throw", async () => {
    const mock = createMock();
    Object.assign(mock.ctx.skill, {
      list: () => {
        throw new Error("catalog unavailable");
      },
    });
    await plugin.setup(mock.ctx);

    const first = { sessionID: "s12", prompt: { text: "fix it", skills: [] } };
    await expect(runPromptHook(mock, first)).resolves.toBeUndefined();
    expect(isApproved("s12")).toBe(false);
    expect(getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message)).toContain(
      "Could not load the skill catalog for raulmoracode-mode; failing closed: catalog unavailable",
    );

    Object.assign(mock.ctx.skill, {
      list: async () => ({
        location: { directory: "/repo" },
        data: [{ id: "raulmoracode-mode", content: "# Skill: raulmoracode-mode" }],
      }),
    });

    const second = { sessionID: "s12", prompt: { text: "fix it", skills: [] } };
    await expect(runPromptHook(mock, second)).resolves.toBeUndefined();
    expect(isApproved("s12")).toBe(true);
  });

  it("refreshes cached orchestrator content on each prompt", async () => {
    let content = "# Skill: raulmoracode-mode v1";
    let calls = 0;
    const mock = createMock();
    Object.assign(mock.ctx.skill, {
      list: async () => {
        calls += 1;
        return {
          location: { directory: "/repo" },
          data: [{ id: "raulmoracode-mode", content }],
        };
      },
    });
    await plugin.setup(mock.ctx);

    const firstContext = { sessionID: "s13", system: [] as Array<{ type: string; text: string }> };
    await runContextHook(mock, firstContext);
    expect(firstContext.system[0]?.text).toContain("v1");

    content = "# Skill: raulmoracode-mode v2";
    await runPromptHook(mock, {
      sessionID: "s14",
      prompt: { text: "fix it", skills: [] },
    });
    expect(calls).toBe(2);

    const secondContext = {
      sessionID: "s15",
      system: [] as Array<{ type: string; text: string }>,
    };
    await runContextHook(mock, secondContext);
    expect(secondContext.system[0]?.text).toContain("v2");
    expect(calls).toBe(2);
  });

  it("starts a fresh catalog load on prompt during an in-flight context load", async () => {
    const resolvers: Array<(value: unknown) => void> = [];
    let calls = 0;
    const mock = createMock();
    Object.assign(mock.ctx.skill, {
      list: () => {
        calls += 1;
        return new Promise((resolve) => {
          resolvers.push(resolve);
        });
      },
    });
    await plugin.setup(mock.ctx);

    const contextEvent = { sessionID: "s16", system: [] as Array<{ type: string; text: string }> };
    const contextRun = runContextHook(mock, contextEvent);
    expect(calls).toBe(1);

    const promptEvent = { sessionID: "s16", prompt: { text: "fix it", skills: [] } };
    const promptRun = runPromptHook(mock, promptEvent);
    expect(calls).toBe(2);

    resolvers[1]?.({
      location: { directory: "/repo" },
      data: [{ id: "raulmoracode-mode", content: "# Skill: raulmoracode-mode v2" }],
    });
    await promptRun;
    expect(isApproved("s16")).toBe(true);

    resolvers[0]?.({
      location: { directory: "/repo" },
      data: [{ id: "raulmoracode-mode", content: "# Skill: raulmoracode-mode v1" }],
    });
    await contextRun;

    const nextContext = {
      sessionID: "s17",
      system: [] as Array<{ type: string; text: string }>,
    };
    await runContextHook(mock, nextContext);
    expect(nextContext.system[0]?.text).toContain("v2");
    expect(calls).toBe(2);
  });

  it("records a diagnostic for a non-array catalog response and fails closed", async () => {
    const mock = createMock();
    Object.assign(mock.ctx.skill, {
      list: async () => ({ data: "not-a-list" }),
    });
    await plugin.setup(mock.ctx);

    const event = { sessionID: "s18", prompt: { text: "fix it", skills: [] } };
    await expect(runPromptHook(mock, event)).resolves.toBeUndefined();
    expect(isApproved("s18")).toBe(false);
    expect(getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message)).toContain(
      "Could not load the skill catalog for raulmoracode-mode; failing closed: catalog data is not an array",
    );
  });

  it("records a diagnostic for invalid orchestrator content and fails closed", async () => {
    for (const content of [42, "", "   "]) {
      resetDiagnostics();
      const mock = createMock([
        { id: "raulmoracode-mode", content } as unknown as { id: string; content: string },
      ]);
      await plugin.setup(mock.ctx);

      const event = { sessionID: "s19", prompt: { text: "fix it", skills: [] } };
      await expect(runPromptHook(mock, event)).resolves.toBeUndefined();
      expect(isApproved("s19")).toBe(false);
      expect(getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message)).toContain(
        "Could not load the skill catalog for raulmoracode-mode; failing closed: orchestrator skill has empty or invalid content",
      );
    }
  });
});
