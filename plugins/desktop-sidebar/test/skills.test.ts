import { describe, expect, it } from "vitest";
import {
  addSkill,
  emptyState,
  hiddenSkills,
  inspectIgnore,
  inspectShowOrchestrator,
  parseActivation,
  parseSessionStatus,
  parseSkill,
  seedFromMessages,
  visibleSkills,
} from "../src/skills";

describe("skills helpers", () => {
  it("deduplicates and seeds skills from the latest turn", () => {
    let state = addSkill({ skills: [] }, { id: "a", name: "alpha" });
    state = addSkill(state, { id: "b", name: "alpha" });
    expect(state.skills).toEqual([{ id: "a", name: "alpha" }]);

    const seeded = seedFromMessages(state, [
      { id: "u1", type: "user", skills: [{ id: "prompt-skill", name: "Prompt" }] },
      {
        id: "a1",
        type: "assistant",
        content: [
          {
            type: "tool",
            name: "skill",
            state: { status: "completed", input: { id: "tool-skill" } },
          },
        ],
      },
    ]);

    expect(seeded.skills.map((skill) => skill.name)).toEqual(["alpha", "Prompt", "tool-skill"]);
    expect(visibleSkills(seeded, hiddenSkills([], false)).map((skill) => skill.name)).toContain(
      "alpha",
    );
  });

  it("filters ignored skills and the orchestrator unless showOrchestrator is enabled", () => {
    let state = addSkill(emptyState(), { name: "alpha" });
    state = addSkill(state, { name: "raulmoracode-mode" });
    state = addSkill(state, { name: "beta" });

    expect(hiddenSkills([], false)).toEqual(["raulmoracode-mode"]);
    expect(hiddenSkills([], true)).toEqual([]);
    expect(hiddenSkills(["alpha"], false)).toEqual(["alpha", "raulmoracode-mode"]);
    expect(hiddenSkills(["alpha"], true)).toEqual(["alpha"]);

    expect(visibleSkills(state, hiddenSkills([], false)).map((skill) => skill.name)).toEqual([
      "alpha",
      "beta",
    ]);
    expect(visibleSkills(state, hiddenSkills([], true)).map((skill) => skill.name)).toEqual([
      "alpha",
      "raulmoracode-mode",
      "beta",
    ]);
    expect(
      visibleSkills(state, hiddenSkills(["alpha", "beta"], true)).map((skill) => skill.name),
    ).toEqual(["raulmoracode-mode"]);
    expect(visibleSkills(state, hiddenSkills(["alpha"], false)).map((skill) => skill.name)).toEqual(
      ["beta"],
    );
  });

  it("parses skills and activations", () => {
    expect(parseSkill({ name: "Alpha", skill: "alpha-id" })).toEqual({
      id: "alpha-id",
      name: "Alpha",
    });
    expect(parseSkill({ name: "  " })).toBeUndefined();
    expect(parseSkill("alpha")).toBeUndefined();
    expect(parseActivation({ sessionID: "s1", name: "Alpha", skill: "alpha-id" })).toEqual({
      sessionID: "s1",
      skill: { id: "alpha-id", name: "Alpha" },
    });
    expect(parseActivation({ sessionID: "s1", skill: "Alpha" })).toEqual({
      sessionID: "s1",
      skill: { id: "Alpha", name: "Alpha" },
    });
    expect(parseActivation({ sessionID: 1, name: "Alpha" })).toBeUndefined();
    expect(parseActivation({ sessionID: "s1" })).toBeUndefined();
  });

  it("parses session lifecycle status events", () => {
    expect(
      parseSessionStatus("session.status", { sessionID: "s1", status: { type: "busy" } }),
    ).toEqual({ sessionID: "s1", activity: "active", executionStarted: false });
    expect(
      parseSessionStatus("session.status", { sessionID: "s1", status: { type: "retry" } }),
    ).toEqual({ sessionID: "s1", activity: "active", executionStarted: false });
    expect(
      parseSessionStatus("session.status", { sessionID: "s1", status: { type: "idle" } }),
    ).toEqual({ sessionID: "s1", activity: "inactive", executionStarted: false });
    expect(parseSessionStatus("session.idle", { sessionID: "s1" })).toEqual({
      sessionID: "s1",
      activity: "inactive",
      executionStarted: false,
    });
    expect(parseSessionStatus("session.execution.started", { sessionID: "s1" })).toEqual({
      sessionID: "s1",
      activity: "active",
      executionStarted: true,
    });
    for (const name of [
      "session.execution.succeeded",
      "session.execution.failed",
      "session.execution.interrupted",
    ]) {
      expect(parseSessionStatus(name, { sessionID: "s1" })).toEqual({
        sessionID: "s1",
        activity: "inactive",
        executionStarted: false,
      });
    }
    expect(parseSessionStatus("session.status", undefined)).toBeUndefined();
    expect(parseSessionStatus("session.status", null)).toBeUndefined();
    expect(parseSessionStatus("session.status", "busy")).toBeUndefined();
    expect(
      parseSessionStatus("session.status", { sessionID: 1, status: { type: "busy" } }),
    ).toBeUndefined();
    expect(parseSessionStatus("session.status", { sessionID: "s1" })).toBeUndefined();
    expect(
      parseSessionStatus("session.status", { sessionID: "s1", status: { type: "unknown" } }),
    ).toBeUndefined();
    expect(
      parseSessionStatus("session.status", { sessionID: "s1", status: "busy" }),
    ).toBeUndefined();
    expect(parseSessionStatus("session.idle", {})).toBeUndefined();
    expect(parseSessionStatus("session.unknown", { sessionID: "s1" })).toBeUndefined();
  });

  it("reports discarded ignore option entries", () => {
    expect(inspectIgnore(undefined)).toEqual({ ignore: [], diagnostics: [] });
    expect(inspectIgnore("alpha")).toEqual({
      ignore: [],
      diagnostics: ["ignore option must be an array of non-empty strings; ignoring it."],
    });
    expect(inspectIgnore(["alpha", 1, null, ""])).toEqual({
      ignore: ["alpha"],
      diagnostics: [
        "ignore entry #2 is invalid: expected a non-empty string.",
        "ignore entry #3 is invalid: expected a non-empty string.",
        "ignore entry #4 is invalid: expected a non-empty string.",
      ],
    });
    expect(inspectShowOrchestrator(undefined)).toEqual({
      showOrchestrator: false,
      diagnostics: [],
    });
    expect(inspectShowOrchestrator(true)).toEqual({
      showOrchestrator: true,
      diagnostics: [],
    });
    expect(inspectShowOrchestrator("yes")).toEqual({
      showOrchestrator: false,
      diagnostics: ["showOrchestrator option must be a boolean; using false."],
    });
  });

  it("returns the state unchanged without a user message", () => {
    const state = addSkill(emptyState(), { id: "a", name: "alpha" });
    const messages = [{ type: "skill", id: "message-1", skill: "b", name: "Beta" }];
    expect(seedFromMessages(state, messages)).toBe(state);
    expect(seedFromMessages(state, undefined)).toBe(state);
  });

  it("resets skills when the user turn changes and keeps missing ids stable", () => {
    const first = seedFromMessages(emptyState(), [
      { id: "u1", type: "user", skills: [{ id: "a", name: "Alpha" }] },
      { type: "skill", id: "s1", skill: "b", name: "Beta" },
    ]);
    expect(first.skills.map((skill) => skill.name)).toEqual(["Alpha", "Beta"]);

    const second = seedFromMessages(first, [
      { id: "u1", type: "user", skills: [{ id: "a", name: "Alpha" }] },
      { type: "skill", id: "s1", skill: "b", name: "Beta" },
      { id: "u2", type: "user", skills: [{ id: "c", name: "Gamma" }] },
    ]);
    expect(second.turnID).toBe("u2");
    expect(second.skills.map((skill) => skill.name)).toEqual(["Gamma"]);

    const noId = seedFromMessages(first, [{ type: "user", skills: [{ name: "No ID" }] }]);
    expect(noId.turnID).toBe("u1");
    expect(noId.skills.map((skill) => skill.name)).toEqual(["Alpha", "Beta", "No ID"]);
  });
});
