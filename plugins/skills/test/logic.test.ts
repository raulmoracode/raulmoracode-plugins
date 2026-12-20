import { describe, expect, it } from "vitest";
import {
  addSkill,
  emptyState,
  hiddenSkills,
  isWithinProject,
  MAX_SKILLS,
  parseIgnore,
  projectRootFrom,
  type SkillsState,
  seedFromMessages,
  visibleSkills,
} from "../src/logic";

function names(state: SkillsState): string[] {
  return state.skills.map((skill) => skill.name);
}

describe("addSkill", () => {
  it("keeps skills in load order and deduplicates by name", () => {
    let state = emptyState();
    state = addSkill(state, { id: "a", name: "alpha" });
    state = addSkill(state, { name: "beta" });
    state = addSkill(state, { id: "a-again", name: "alpha" });

    expect(names(state)).toEqual(["alpha", "beta"]);
    expect(state.skills[0]?.id).toBe("a");
  });

  it("fills a missing id without changing the order", () => {
    let state = emptyState();
    state = addSkill(state, { name: "alpha" });
    state = addSkill(state, { id: "beta-id", name: "beta" });
    state = addSkill(state, { id: "alpha-id", name: "alpha" });

    expect(names(state)).toEqual(["alpha", "beta"]);
    expect(state.skills[0]?.id).toBe("alpha-id");
    expect(state.skills[1]?.id).toBe("beta-id");
  });

  it("reads the skill id from a skill message", () => {
    const state = addSkill(emptyState(), {
      id: "message-id",
      type: "skill",
      skill: "skill-id",
      name: "Alpha",
    });

    expect(state.skills).toEqual([{ id: "skill-id", name: "Alpha" }]);
  });

  it("ignores malformed entries", () => {
    let state = emptyState();
    state = addSkill(state, undefined);
    state = addSkill(state, { name: "" });
    state = addSkill(state, { name: 12 });
    state = addSkill(state, "alpha");

    expect(state.skills).toEqual([]);
  });

  it("stops at the cap", () => {
    let state = emptyState();
    for (let index = 1; index <= MAX_SKILLS + 5; index++) {
      state = addSkill(state, { name: `skill-${index}` });
    }

    expect(state.skills).toHaveLength(MAX_SKILLS);
    expect(state.skills[0]?.name).toBe("skill-1");
    expect(state.skills[state.skills.length - 1]?.name).toBe(`skill-${MAX_SKILLS}`);

    state = addSkill(state, { name: "extra" });
    expect(state.skills).toHaveLength(MAX_SKILLS);
  });
});

describe("seedFromMessages", () => {
  it("seeds from the latest user message and later skill messages", () => {
    const state = seedFromMessages(emptyState(), [
      { type: "user", skills: [{ id: "old", name: "Old Skill" }] },
      { type: "assistant" },
      { type: "skill", id: "message-1", skill: "old-skill", name: "Old Skill" },
      {
        type: "user",
        skills: [
          { id: "a", name: "Alpha" },
          { id: "b", name: "Beta" },
        ],
      },
      { type: "skill", id: "message-2", skill: "c", name: "Gamma" },
      { type: "skill", id: "message-3", skill: "a", name: "Alpha" },
    ]);

    expect(names(state)).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(state.skills[0]?.id).toBe("a");
    expect(state.skills[1]?.id).toBe("b");
    expect(state.skills[2]?.id).toBe("c");
  });

  it("returns the state unchanged without a user message", () => {
    const state = addSkill(emptyState(), { id: "a", name: "alpha" });
    const messages = [{ type: "skill", id: "message-1", skill: "b", name: "Beta" }];

    expect(seedFromMessages(state, messages)).toBe(state);
  });

  it("reads completed skill tool parts", () => {
    const state = seedFromMessages(emptyState(), [
      { type: "user", skills: [{ id: "raulmoracode-mode", name: "raulmoracode-mode" }] },
      {
        type: "assistant",
        content: [
          {
            type: "tool",
            name: "skill",
            state: { status: "completed", input: { id: "git-workflow" } },
          },
          {
            type: "tool",
            name: "skill",
            state: { status: "error", input: { id: "failed-skill" } },
          },
          {
            type: "tool",
            name: "skill",
            state: { status: "running", input: { id: "pending-skill" } },
          },
          { type: "tool", name: "read", state: { status: "completed", input: { path: "x" } } },
        ],
      },
    ]);

    expect(names(state)).toEqual(["raulmoracode-mode", "git-workflow"]);
    expect(state.skills[1]?.id).toBe("git-workflow");
  });

  it("reads the skill id from a tool input alias", () => {
    const state = seedFromMessages(emptyState(), [
      { type: "user", skills: [] },
      {
        type: "assistant",
        content: [
          {
            type: "tool",
            name: "skill",
            state: { status: "completed", input: { skill: "git-merge" } },
          },
        ],
      },
    ]);

    expect(names(state)).toEqual(["git-merge"]);
  });

  it("ignores malformed tool parts", () => {
    const state = seedFromMessages(emptyState(), [
      { type: "user", skills: [] },
      {
        type: "assistant",
        content: [null, { type: "tool" }, { type: "tool", name: "skill" }],
      },
    ]);

    expect(state.skills).toEqual([]);
  });

  it("drops skills from previous turns when the user message changes", () => {
    const first = seedFromMessages(emptyState(), [
      { id: "u1", type: "user", skills: [{ id: "a", name: "Alpha" }] },
      { type: "skill", id: "s1", skill: "b", name: "Beta" },
    ]);
    expect(names(first)).toEqual(["Alpha", "Beta"]);

    const second = seedFromMessages(first, [
      { id: "u1", type: "user", skills: [{ id: "a", name: "Alpha" }] },
      { type: "skill", id: "s1", skill: "b", name: "Beta" },
      { id: "a1", type: "assistant", content: [] },
      { id: "u2", type: "user", skills: [{ id: "c", name: "Gamma" }] },
      {
        id: "a2",
        type: "assistant",
        content: [
          {
            type: "tool",
            name: "skill",
            state: { status: "completed", input: { id: "git-workflow" } },
          },
        ],
      },
    ]);

    expect(names(second)).toEqual(["Gamma", "git-workflow"]);
  });

  it("keeps the current turn's skills across message updates", () => {
    const state = seedFromMessages(emptyState(), [
      { id: "u1", type: "user", skills: [{ id: "a", name: "Alpha" }] },
    ]);

    const next = seedFromMessages(state, [
      { id: "u1", type: "user", skills: [{ id: "a", name: "Alpha" }] },
      {
        id: "a1",
        type: "assistant",
        content: [
          {
            type: "tool",
            name: "skill",
            state: { status: "completed", input: { id: "beta" } },
          },
        ],
      },
    ]);

    expect(names(next)).toEqual(["Alpha", "beta"]);
  });

  it("returns the state unchanged for malformed input", () => {
    const state = emptyState();
    expect(seedFromMessages(state, undefined)).toBe(state);
    expect(seedFromMessages(state, "messages")).toBe(state);
    const malformed = seedFromMessages(state, [null, 1, { type: "user", skills: "nope" }]);
    expect(malformed.skills).toEqual([]);
  });

  it("drops skills from previous turns when user messages have no id", () => {
    const first = seedFromMessages(emptyState(), [
      { type: "user", skills: [{ id: "a", name: "Alpha" }] },
      { type: "skill", id: "s1", skill: "b", name: "Beta" },
    ]);
    expect(names(first)).toEqual(["Alpha", "Beta"]);

    const second = seedFromMessages(first, [
      { type: "user", skills: [{ id: "a", name: "Alpha" }] },
      { type: "skill", id: "s1", skill: "b", name: "Beta" },
      { type: "user", skills: [{ id: "c", name: "Gamma" }] },
      { type: "skill", id: "s2", skill: "d", name: "Delta" },
    ]);
    expect(names(second)).toEqual(["Gamma", "Delta"]);
  });

  it("keeps skills across updates within an id-less turn", () => {
    const first = seedFromMessages(emptyState(), [
      { type: "user", skills: [{ id: "a", name: "Alpha" }] },
    ]);
    const next = seedFromMessages(first, [
      { type: "user", skills: [{ id: "a", name: "Alpha" }] },
      { type: "skill", id: "s1", skill: "b", name: "Beta" },
    ]);
    expect(names(next)).toEqual(["Alpha", "Beta"]);
  });

  it("preserves an activation that arrived before the first message snapshot", () => {
    const activated = addSkill(emptyState(), { id: "live", name: "Live" });
    const next = seedFromMessages(activated, [
      { id: "u1", type: "user", skills: [{ id: "a", name: "Alpha" }] },
    ]);

    expect(names(next)).toEqual(["Live", "Alpha"]);
    expect(next.turnID).toBe("u1");
  });
});

describe("visibleSkills", () => {
  it("filters names in the ignore list", () => {
    let state = emptyState();
    state = addSkill(state, { id: "a", name: "alpha" });
    state = addSkill(state, { id: "b", name: "beta" });
    state = addSkill(state, { id: "c", name: "gamma" });

    expect(visibleSkills(state, ["beta"]).map((skill) => skill.name)).toEqual(["alpha", "gamma"]);
    expect(visibleSkills(state)).toHaveLength(3);
  });

  it("applies the cap to the visible list", () => {
    let state = emptyState();
    for (let index = 1; index <= MAX_SKILLS + 5; index++) {
      state = addSkill(state, { name: `skill-${index}` });
    }

    expect(visibleSkills(state)).toHaveLength(MAX_SKILLS);
  });

  it("shows nothing while the session is idle", () => {
    const state = addSkill(emptyState(), { id: "a", name: "alpha" });
    expect(visibleSkills(state, [], false)).toEqual([]);
  });
});

describe("parseIgnore", () => {
  it("keeps non-empty string names only", () => {
    expect(parseIgnore(["alpha", " alpha ", "beta", 1, null, ""])).toEqual(["alpha", "beta"]);
    expect(parseIgnore(undefined)).toEqual([]);
  });
});

describe("hiddenSkills", () => {
  it("hides the orchestrator by default", () => {
    expect(hiddenSkills([], false)).toEqual(["raulmoracode-mode"]);
    expect(hiddenSkills(["custom"], false)).toEqual(["custom", "raulmoracode-mode"]);
    expect(hiddenSkills(["raulmoracode-mode"], false)).toEqual(["raulmoracode-mode"]);
  });

  it("shows the orchestrator when asked", () => {
    expect(hiddenSkills([], true)).toEqual([]);
    expect(hiddenSkills(["custom"], true)).toEqual(["custom"]);
  });
});

describe("isWithinProject", () => {
  it("accepts the project root and its descendants", () => {
    expect(isWithinProject("/repo", "/repo")).toBe(true);
    expect(isWithinProject("/repo/packages/app", "/repo")).toBe(true);
    expect(isWithinProject("/repo/", "/repo")).toBe(true);
    expect(isWithinProject("/repo/packages", "/repo/")).toBe(true);
  });

  it("rejects sibling and unrelated directories", () => {
    expect(isWithinProject("/repo-other", "/repo")).toBe(false);
    expect(isWithinProject("/other/repo", "/repo")).toBe(false);
    expect(isWithinProject("/", "/repo")).toBe(false);
  });

  it("normalizes Windows separators and rejects missing values", () => {
    expect(isWithinProject("C:\\repo\\app", "C:\\repo")).toBe(true);
    expect(isWithinProject(undefined, "/repo")).toBe(false);
    expect(isWithinProject("", "/repo")).toBe(false);
    expect(isWithinProject("/repo", "")).toBe(false);
  });

  it("rejects traversal outside the project and missing roots", () => {
    expect(isWithinProject("/repo/../other", "/repo")).toBe(false);
    expect(isWithinProject("/repo/packages/../../other", "/repo")).toBe(false);
    expect(isWithinProject("/repo/packages/../app", "/repo")).toBe(true);
    expect(isWithinProject("C:\\repo\\..\\other", "C:\\repo")).toBe(false);
    expect(isWithinProject("../repo", "/repo")).toBe(false);
    expect(isWithinProject(null, "/repo")).toBe(false);
    expect(isWithinProject("/repo/app", undefined)).toBe(false);
    expect(isWithinProject("/repo/app", null)).toBe(false);
  });
});

describe("projectRootFrom", () => {
  it("resolves the project root from a plugin module", () => {
    expect(projectRootFrom("file:///repo/plugins/context/dist/tui.tsx")).toBe("/repo");
    expect(projectRootFrom("file:///repo/plugins/context/src/index.tsx")).toBe("/repo");
  });

  it("returns null for node_modules and malformed URLs", () => {
    expect(
      projectRootFrom("file:///repo/node_modules/@raulmoracode/opencode-context/dist/tui.tsx"),
    ).toBeNull();
    expect(projectRootFrom("not a url")).toBeNull();
  });
});
