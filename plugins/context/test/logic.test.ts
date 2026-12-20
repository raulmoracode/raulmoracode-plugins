import { describe, expect, it } from "vitest";
import {
  BAR_WIDTH,
  buildBar,
  contextPercent,
  contextTone,
  formatInt,
  formatMoney,
  isWithinProject,
  messageTokenCount,
  outputTokens,
  projectRootFrom,
  safeNumber,
  selectContextUsage,
  selectSessionCost,
} from "../src/logic";

describe("safeNumber", () => {
  it("accepts finite numbers", () => {
    expect(safeNumber(12)).toBe(12);
  });

  it("accepts numeric strings", () => {
    expect(safeNumber("12")).toBe(12);
  });

  it("falls back to zero", () => {
    expect(safeNumber(undefined)).toBe(0);
    expect(safeNumber(null)).toBe(0);
    expect(safeNumber("nope")).toBe(0);
    expect(safeNumber(Number.NaN)).toBe(0);
  });
});

describe("buildBar", () => {
  it("renders an empty bar at zero", () => {
    const result = buildBar(0);
    expect(result.clamped).toBe(0);
    expect(result.bar).toBe("░".repeat(BAR_WIDTH));
  });

  it("fills half the bar at 50%", () => {
    const result = buildBar(50);
    expect(result.clamped).toBe(50);
    expect(result.bar).toBe(`${"█".repeat(BAR_WIDTH / 2)}${"░".repeat(BAR_WIDTH / 2)}`);
  });

  it("clamps above 100%", () => {
    const result = buildBar(150);
    expect(result.clamped).toBe(100);
    expect(result.bar).toBe("█".repeat(BAR_WIDTH));
  });

  it("clamps below zero and non-finite values", () => {
    expect(buildBar(-10).clamped).toBe(0);
    expect(buildBar(Number.NaN).clamped).toBe(0);
  });
});

describe("contextPercent", () => {
  it("computes the rounded percentage", () => {
    expect(contextPercent(500, 1000)).toBe(50);
    expect(contextPercent(1, 3)).toBe(33);
  });

  it("returns zero without a usable window", () => {
    expect(contextPercent(500, 0)).toBe(0);
    expect(contextPercent(500, -1)).toBe(0);
  });

  it("never returns a negative percentage", () => {
    expect(contextPercent(-5, 1000)).toBe(0);
  });
});

describe("messageTokenCount", () => {
  it("sums input, output, reasoning and cache", () => {
    expect(
      messageTokenCount({
        input: 1,
        output: 2,
        reasoning: 3,
        cache: { read: 4, write: 5 },
      }),
    ).toBe(15);
  });

  it("ignores missing and malformed fields", () => {
    expect(messageTokenCount(undefined)).toBe(0);
    expect(messageTokenCount({ input: "10", cache: { read: "5" } })).toBe(15);
    expect(messageTokenCount({ input: "nope" })).toBe(0);
  });
});

describe("outputTokens", () => {
  it("reads only the output counter", () => {
    expect(outputTokens({ output: 7, input: 100 })).toBe(7);
    expect(outputTokens(undefined)).toBe(0);
  });
});

describe("formatters", () => {
  it("formats integers", () => {
    expect(formatInt(219242)).toBe("219,242");
    expect(formatInt(-1)).toBe("0");
  });

  it("formats money", () => {
    expect(formatMoney(1.239)).toBe("$1.24");
    expect(formatMoney(0)).toBe("$0.00");
    expect(formatMoney(-1)).toBe("$0.00");
    expect(formatMoney(Number.NaN)).toBe("$0.00");
  });
});

describe("contextTone", () => {
  it("maps thresholds to the theme tone", () => {
    expect(contextTone(-1)).toBe("accent");
    expect(contextTone(69)).toBe("accent");
    expect(contextTone(70)).toBe("warning");
    expect(contextTone(89)).toBe("warning");
    expect(contextTone(90)).toBe("error");
    expect(contextTone(120)).toBe("error");
    expect(contextTone(Number.NaN)).toBe("accent");
  });
});

describe("selectContextUsage", () => {
  const models = [{ providerID: "provider", id: "model", limit: { context: 1000 } }];

  it("selects the latest assistant message with output tokens", () => {
    const usage = selectContextUsage(
      [
        {
          type: "assistant",
          model: { providerID: "provider", id: "model" },
          tokens: { input: 500, output: 5 },
        },
        {
          type: "assistant",
          model: { providerID: "provider", id: "model" },
          tokens: { input: 10, output: 0 },
        },
      ],
      models,
    );

    expect(usage).toEqual({ tokens: 505, contextWindow: 1000, percent: 51 });
  });

  it("matches by model id alias and tolerates missing metadata", () => {
    expect(
      selectContextUsage(
        [
          {
            type: "assistant",
            model: { providerID: "provider", id: "model" },
            tokens: { input: 200, output: 1 },
          },
        ],
        [{ providerID: "provider", modelID: "model", limit: { context: 500 } }],
      ),
    ).toEqual({ tokens: 201, contextWindow: 500, percent: 40 });

    expect(selectContextUsage([], models)).toEqual({
      tokens: 0,
      contextWindow: 0,
      percent: 0,
    });
    expect(
      selectContextUsage([{ type: "assistant", tokens: { input: 10, output: 1 } }], []),
    ).toEqual({ tokens: 11, contextWindow: 0, percent: 0 });
  });
});

describe("selectSessionCost", () => {
  it("prefers a positive session cost and otherwise sums assistant costs", () => {
    expect(selectSessionCost({ cost: 1.5 }, [{ type: "assistant", cost: 2 }])).toBe(1.5);
    expect(
      selectSessionCost({ cost: 0 }, [
        { type: "assistant", cost: 0.25 },
        { type: "user", cost: 5 },
        { type: "assistant", cost: 0.5 },
      ]),
    ).toBe(0.75);
    expect(selectSessionCost(undefined, undefined)).toBe(0);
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
