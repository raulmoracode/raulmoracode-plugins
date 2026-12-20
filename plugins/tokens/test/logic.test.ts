import { describe, expect, it } from "vitest";
import {
  aggregateUsage,
  formatInt,
  formatModelTotals,
  formatMoney,
  isWithinProject,
  messageTokens,
  projectRootFrom,
  shortModelLabel,
  viewStorageKey,
} from "../src/logic";

describe("messageTokens", () => {
  it("sums input, output, reasoning and cache write", () => {
    expect(
      messageTokens({
        input: 100,
        output: 50,
        reasoning: 10,
        cache: { read: 999, write: 5 },
      }),
    ).toBe(165);
  });

  it("excludes cache reads", () => {
    expect(messageTokens({ input: 1, cache: { read: 100 } })).toBe(1);
  });

  it("ignores missing and malformed fields", () => {
    expect(messageTokens(undefined)).toBe(0);
    expect(messageTokens({ input: "10", output: "nope", cache: { write: "2" } })).toBe(12);
  });
});

describe("aggregateUsage", () => {
  it("returns an empty summary without messages", () => {
    expect(aggregateUsage([], undefined)).toEqual({
      totalTokens: 0,
      totalCost: 0,
      hasCost: false,
      hasPerModelCost: false,
      perModel: [],
    });
  });

  it("deduplicates messages by id", () => {
    const result = aggregateUsage(
      [
        { id: "m1", model: { id: "model-a" }, tokens: { input: 10, output: 5 } },
        { id: "m1", model: { id: "model-a" }, tokens: { input: 1000, output: 1000 } },
      ],
      undefined,
    );

    expect(result.totalTokens).toBe(15);
    expect(result.perModel).toEqual([{ model: "model-a", tokens: 15, cost: 0 }]);
  });

  it("keeps messages without an id", () => {
    const result = aggregateUsage(
      [
        { model: { id: "model-a" }, tokens: { input: 10 } },
        { model: { id: "model-a" }, tokens: { input: 5 } },
      ],
      undefined,
    );

    expect(result.totalTokens).toBe(15);
  });

  it("totals tokens and costs per model", () => {
    const result = aggregateUsage(
      [
        {
          id: "m1",
          model: { id: "model-a" },
          cost: 0.1,
          tokens: { input: 10, output: 5, reasoning: 1, cache: { read: 50, write: 2 } },
        },
        {
          id: "m2",
          model: { id: "model-a" },
          cost: 0.2,
          tokens: { input: 8 },
        },
        {
          id: "m3",
          model: { id: "model-b" },
          cost: 0.4,
          tokens: { input: 4 },
        },
      ],
      undefined,
    );

    expect(result.totalTokens).toBe(30);
    expect(result.totalCost).toBeCloseTo(0.7);
    expect(result.hasCost).toBe(true);
    expect(result.hasPerModelCost).toBe(true);
    expect(result.perModel).toHaveLength(2);
    expect(result.perModel[0].model).toBe("model-a");
    expect(result.perModel[0].tokens).toBe(26);
    expect(result.perModel[0].cost).toBeCloseTo(0.3);
    expect(result.perModel[1]).toEqual({ model: "model-b", tokens: 4, cost: 0.4 });
  });

  it("sorts by tokens and then by cost", () => {
    const result = aggregateUsage(
      [
        { id: "m1", model: { id: "model-a" }, tokens: { input: 10 } },
        { id: "m2", model: { id: "model-b" }, cost: 2, tokens: { input: 10 } },
        { id: "m3", model: { id: "model-c" }, tokens: { input: 100 } },
      ],
      undefined,
    );

    expect(result.perModel.map((row) => row.model)).toEqual(["model-c", "model-b", "model-a"]);
  });

  it("labels messages without a model as unknown", () => {
    const result = aggregateUsage([{ id: "m1", tokens: { input: 3 } }], undefined);

    expect(result.perModel).toEqual([{ model: "unknown", tokens: 3, cost: 0 }]);
  });

  it("falls back to session totals when messages have no usage", () => {
    const result = aggregateUsage([], {
      cost: 1.5,
      tokens: { input: 7, output: 3, reasoning: 0, cache: { read: 9, write: 2 } },
    });

    expect(result.totalTokens).toBe(12);
    expect(result.totalCost).toBe(1.5);
    expect(result.hasCost).toBe(true);
  });

  it("prefers message token totals but falls back to session cost", () => {
    const result = aggregateUsage([{ id: "m1", model: { id: "model-a" }, tokens: { input: 10 } }], {
      cost: 9,
      tokens: { input: 500 },
    });

    expect(result.totalTokens).toBe(10);
    expect(result.totalCost).toBe(9);
    expect(result.hasCost).toBe(true);
  });
});

describe("formatters", () => {
  it("formats integers", () => {
    expect(formatInt(219242)).toBe("219,242");
    expect(formatInt(-1)).toBe("0");
    expect(formatInt(Number.NaN)).toBe("0");
  });

  it("formats money with the upstream rules", () => {
    expect(formatMoney(0)).toBe("$0.00");
    expect(formatMoney(0.004)).toBe("<$0.01");
    expect(formatMoney(0.5)).toBe("$0.500");
    expect(formatMoney(1.239)).toBe("$1.24");
    expect(formatMoney(-1)).toBe("$0.00");
  });

  it("formats per-model totals", () => {
    expect(formatModelTotals(1200, 0.25, true)).toBe("1,200 ($0.250)");
    expect(formatModelTotals(1200, 0.25, false)).toBe("1,200");
  });

  it("shortens long model labels to 28 characters", () => {
    expect(shortModelLabel("claude-sonnet-4-20250514")).toBe("claude-sonnet-4-20250514");
    expect(shortModelLabel("a-very-long-model-name-that-exceeds-limit")).toBe(
      "a-very-long-model-name-th...",
    );
    expect(shortModelLabel("a".repeat(29))).toHaveLength(28);
  });
});

describe("viewStorageKey", () => {
  it("scopes the stored open state to the session", () => {
    expect(viewStorageKey("session-1")).toBe("view:session-1");
    expect(viewStorageKey("session-1")).not.toBe(viewStorageKey("session-2"));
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
