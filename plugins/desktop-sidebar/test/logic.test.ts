import { describe, expect, it } from "vitest";
import {
  addSkill,
  aggregateUsage,
  contextPercent,
  formatBranchLabel,
  formatInt,
  formatMoney,
  hiddenSkills,
  messageTokens,
  parseIssueClosed,
  parseIssueInfo,
  parseIssueNumber,
  parseLabels,
  parsePullRequest,
  parseRemoteUrl,
  parseRepoJson,
  seedFromMessages,
  sessionContextTokens,
  sessionUsageTokens,
  visibleSkills,
} from "../src/logic";

describe("context helpers", () => {
  it("computes context percentage and counts session usage", () => {
    expect(contextPercent(500, 1000)).toBe(50);
    expect(contextPercent(500, 0)).toBe(0);
    expect(
      sessionContextTokens({ input: 1, output: 2, reasoning: 3, cacheRead: 4, cacheWrite: 5 }),
    ).toBe(15);
    expect(sessionContextTokens(undefined)).toBe(0);
  });

  it("formats numbers and money", () => {
    expect(formatInt(219242)).toBe("219,242");
    expect(formatMoney(0)).toBe("$0.00");
    expect(formatMoney(0.004)).toBe("<$0.01");
    expect(formatMoney(0.5)).toBe("$0.500");
    expect(formatMoney(1.239)).toBe("$1.24");
  });
});

describe("token usage", () => {
  it("excludes cache reads and aggregates per model with deduplication", () => {
    expect(
      messageTokens({ input: 100, output: 50, reasoning: 10, cache: { read: 999, write: 5 } }),
    ).toBe(165);

    const summary = aggregateUsage(
      [
        { id: "a", model: { id: "m1" }, tokens: { input: 10, output: 5, cache: { write: 1 } } },
        { id: "a", model: { id: "m1" }, tokens: { input: 999 } },
        { id: "b", model: { id: "m2" }, cost: 0.25, tokens: { input: 2 } },
      ],
      {
        tokens: sessionUsageTokens({ input: 100, output: 20, cacheRead: 500, cacheWrite: 3 }),
        cost: 1,
      },
    );

    expect(summary.totalTokens).toBe(18);
    expect(summary.totalCost).toBe(0.25);
    expect(summary.hasPerModelCost).toBe(true);
    expect(summary.perModel.map((row) => row.model)).toEqual(["m1", "m2"]);
  });
});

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
    expect(
      visibleSkills(seeded, hiddenSkills([], false), true).map((skill) => skill.name),
    ).toContain("alpha");
    expect(visibleSkills(seeded, [], false)).toEqual([]);
  });
});

describe("branch helpers", () => {
  it("parses issue branches, remotes, PRs and issues", () => {
    expect(parseIssueNumber("feat/70-desktop-sidebar")).toBe(70);
    expect(parseIssueNumber("main")).toBeNull();
    expect(parseIssueNumber("feat/0-bad")).toBeNull();
    expect(parseRemoteUrl("git@github.com:owner/repo.git")).toBe("owner/repo");
    expect(parseRemoteUrl("https://github.com/owner/repo.git")).toBe("owner/repo");
    expect(parseRemoteUrl("not a remote")).toBeNull();
    expect(formatBranchLabel("  main  ")).toBe("main");
    expect(formatBranchLabel("")).toBe("detached");

    expect(
      parsePullRequest(
        JSON.stringify([
          {
            url: "https://github.com/owner/repo/pull/1",
            state: "MERGED",
            labels: [{ name: "type:feat" }, { name: "risk:consequential" }],
          },
        ]),
      ),
    ).toEqual({
      url: "https://github.com/owner/repo/pull/1",
      state: "MERGED",
      labels: ["type:feat", "risk:consequential"],
    });
    expect(parsePullRequest("[]")).toBeNull();
    expect(parseIssueClosed('{"state":"CLOSED"}')).toBe(true);
    expect(parseIssueClosed('{"state":"OPEN"}')).toBe(false);
    expect(
      parseIssueInfo('{"state":"OPEN","labels":[{"name":"type:feat"},{"name":"area:frontend"}]}'),
    ).toEqual({ closed: false, labels: ["type:feat", "area:frontend"] });
    expect(parseLabels(["a", { name: " b " }, { name: "a" }, {}])).toEqual(["a", "b"]);
    expect(parseRepoJson('{"nameWithOwner":"owner/repo"}')).toBe("owner/repo");
  });
});
