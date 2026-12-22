import { describe, expect, it } from "vitest";
import { formatFileCount } from "../src/github";
import {
  aggregateUsage,
  contextPercent,
  formatInt,
  formatModelTotals,
  formatMoney,
  messageTokens,
  sessionContextTokens,
  sessionUsageTokens,
  shortModelLabel,
} from "../src/usage";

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
    expect(formatInt(-5)).toBe("0");
    expect(formatInt(1.6)).toBe("2");
    expect(formatMoney(0)).toBe("$0.00");
    expect(formatMoney(0.004)).toBe("<$0.01");
    expect(formatMoney(0.01)).toBe("$0.010");
    expect(formatMoney(0.5)).toBe("$0.500");
    expect(formatMoney(1)).toBe("$1.00");
    expect(formatMoney(1.239)).toBe("$1.24");
    expect(contextPercent(-10, 1000)).toBe(0);
    expect(contextPercent(1500, 1000)).toBe(150);
    expect(contextPercent(Number.NaN, 1000)).toBe(0);
    expect(contextPercent(500, Number.NaN)).toBe(0);
    expect(formatModelTotals(1200, 0.5, true)).toBe("1,200 ($0.500)");
    expect(formatModelTotals(1200, 0, true)).toBe("1,200");
    expect(formatModelTotals(1200, 0.5, false)).toBe("1,200");
    expect(shortModelLabel("a".repeat(28))).toBe("a".repeat(28));
    expect(shortModelLabel("a".repeat(29))).toBe(`${"a".repeat(25)}...`);
    expect(formatFileCount(-2)).toBe("0 files");
    expect(formatFileCount(1.4)).toBe("1 file");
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

    expect(summary.totalTokens).toBe(123);
    expect(summary.totalCost).toBe(0.25);
    expect(summary.hasPerModelCost).toBe(true);
    expect(summary.perModel.map((row) => row.model)).toEqual(["m1", "m2"]);
    expect(summary.perModel.map((row) => row.tokens)).toEqual([16, 2]);
  });

  it("prefers the session token total and falls back to the breakdown", () => {
    const messages = [
      { id: "a", model: { id: "m1" }, tokens: { input: 10, output: 5, cache: { write: 1 } } },
      { id: "b", model: { id: "m2" }, tokens: { input: 2 } },
    ];
    const withSession = aggregateUsage(messages, {
      tokens: sessionUsageTokens({ input: 100, output: 20, reasoning: 4, cacheWrite: 3 }),
    });
    expect(withSession.totalTokens).toBe(127);
    expect(withSession.perModel.map((row) => row.tokens)).toEqual([16, 2]);

    const withoutSession = aggregateUsage(messages, {});
    expect(withoutSession.totalTokens).toBe(18);
    expect(withoutSession.perModel.map((row) => row.tokens)).toEqual([16, 2]);
  });
});
