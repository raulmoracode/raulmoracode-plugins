import { isApproved, resetSessionStore } from "@raulmoracode/opencode-core";
import {
  createMockContext,
  runPromptHook,
  runToolAfter,
  runToolBefore,
} from "@raulmoracode/opencode-core/testing";
import { beforeEach, describe, expect, it } from "vitest";
import plugin from "../src/index";

function createMock() {
  return createMockContext({
    skills: [{ id: "raulmoracode-mode", content: "# Skill: raulmoracode-mode" }],
  });
}

describe("require plugin", () => {
  beforeEach(() => {
    resetSessionStore();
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
});
