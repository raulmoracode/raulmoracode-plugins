import { beforeEach, describe, expect, it } from "vitest";
import { getLoadedSkills, resetSessionStore } from "../src/session-store";
import { trackPromptSkills, trackToolResult } from "../src/tracking";

describe("tracking", () => {
  beforeEach(() => {
    resetSessionStore();
  });

  it("tracks prompt-selected skills once in order", () => {
    expect(trackPromptSkills("s1", [{ id: "code" }, "git-workflow"])).toEqual([
      "code",
      "git-workflow",
    ]);
    expect(trackPromptSkills("s1", ["code", { id: "git-pr" }])).toEqual(["git-pr"]);
    expect(getLoadedSkills("s1")).toEqual(["code", "git-workflow", "git-pr"]);
  });

  it("ignores malformed prompt skill inputs", () => {
    expect(trackPromptSkills("s1", null)).toEqual([]);
    expect(trackPromptSkills("s1", [{ nope: true }, 42])).toEqual([]);
    expect(getLoadedSkills("s1")).toEqual([]);
  });

  it("tracks a completed skill tool result once", () => {
    const event = {
      tool: "skill",
      sessionID: "s1",
      status: "completed" as const,
      input: { id: "code" },
    };
    expect(trackToolResult(event)).toBe("code");
    expect(getLoadedSkills("s1")).toEqual(["code"]);
    expect(trackToolResult(event)).toBeNull();
    expect(getLoadedSkills("s1")).toEqual(["code"]);
  });

  it("ignores non-skill, failed and malformed tool results", () => {
    expect(
      trackToolResult({
        tool: "bash",
        sessionID: "s1",
        status: "completed",
        input: { id: "code" },
      }),
    ).toBeNull();
    expect(
      trackToolResult({
        tool: "skill",
        sessionID: "s1",
        status: "error",
        input: { id: "code" },
      }),
    ).toBeNull();
    expect(
      trackToolResult({
        tool: "skill",
        sessionID: "s1",
        status: "completed",
        input: {},
      }),
    ).toBeNull();
    expect(
      trackToolResult({
        tool: "skill",
        sessionID: "s1",
        status: "completed",
        input: { skill: "git-pr" },
      }),
    ).toBe("git-pr");
    expect(getLoadedSkills("s1")).toEqual(["git-pr"]);
  });
});
