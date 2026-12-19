import { describe, expect, it } from "vitest";
import {
  addSkill,
  aggregateUsage,
  checkStatusTone,
  compareArgs,
  compareUrl,
  contextPercent,
  formatBranchLabel,
  formatCheckSummary,
  formatCommitSummary,
  formatFileCount,
  formatInt,
  formatMoney,
  hiddenSkills,
  labelTextColor,
  mergeStatusLabel,
  mergeStatusTone,
  messageTokens,
  parseCompare,
  parseIssueInfo,
  parseIssueNumber,
  parseLabelColor,
  parseLabels,
  parsePullRequest,
  parsePullRequestView,
  parseRemoteUrl,
  parseRepoJson,
  parseSelectedPullRequest,
  pullRequestArgs,
  pullRequestLabel,
  pullRequestRepo,
  seedFromMessages,
  selectedPullRequestArgs,
  sessionContextTokens,
  sessionUsageTokens,
  summarizeChecks,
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
            title: "  Add feature  ",
            isDraft: false,
            mergeable: "MERGEABLE",
            reviewDecision: "APPROVED",
            statusCheckRollup: [
              { __typename: "CheckRun", status: "COMPLETED", conclusion: "SUCCESS" },
              { __typename: "CheckRun", status: "IN_PROGRESS", conclusion: "" },
              { __typename: "StatusContext", state: "FAILURE" },
            ],
            additions: 12,
            deletions: 3,
            changedFiles: 2,
            commits: [{}, {}],
            baseRefName: "main",
            headRefName: "feat/70-desktop-sidebar",
            labels: [
              { name: "type:feat", color: "a2eeef" },
              { name: "risk:consequential", color: "fbca04" },
            ],
          },
        ]),
      ),
    ).toEqual({
      number: 1,
      url: "https://github.com/owner/repo/pull/1",
      state: "MERGED",
      title: "Add feature",
      isDraft: false,
      mergeable: "MERGEABLE",
      reviewDecision: "APPROVED",
      checks: { total: 3, passed: 1, failed: 1, pending: 1 },
      additions: 12,
      deletions: 3,
      changedFiles: 2,
      commitCount: 2,
      baseRefName: "main",
      headRefName: "feat/70-desktop-sidebar",
      aheadBy: null,
      behindBy: null,
      labels: [
        { name: "type:feat", color: "#a2eeef" },
        { name: "risk:consequential", color: "#fbca04" },
      ],
    });
    expect(parsePullRequest("[]")).toBeNull();
    expect(
      parsePullRequest(JSON.stringify([{ url: "https://github.com/owner/repo/pull/71" }])),
    ).toEqual({
      number: 71,
      url: "https://github.com/owner/repo/pull/71",
      state: "OPEN",
      title: "",
      isDraft: false,
      mergeable: "UNKNOWN",
      reviewDecision: "",
      checks: { total: 0, passed: 0, failed: 0, pending: 0 },
      additions: 0,
      deletions: 0,
      changedFiles: 0,
      commitCount: 0,
      baseRefName: "",
      headRefName: "",
      aheadBy: null,
      behindBy: null,
      labels: [],
    });
    expect(
      parseIssueInfo(
        '{"state":"OPEN","title":"Add feature","labels":[{"name":"type:feat","color":"a2eeef"},{"name":"area:frontend","color":"84b6eb"}]}',
      ),
    ).toEqual({
      closed: false,
      title: "Add feature",
      labels: [
        { name: "type:feat", color: "#a2eeef" },
        { name: "area:frontend", color: "#84b6eb" },
      ],
    });
    expect(parseLabels(["a", { name: " b ", color: "abc" }, { name: "a" }, {}])).toEqual([
      { name: "a", color: null },
      { name: "b", color: "#aabbcc" },
    ]);
    expect(parseLabelColor("84B6EB")).toBe("#84b6eb");
    expect(parseLabelColor("xyz")).toBeNull();
    expect(labelTextColor("#fbca04")).toBe("#000000");
    expect(labelTextColor("#1b1f23")).toBe("#ffffff");
    expect(labelTextColor(null)).toBe("#ffffff");
    expect(parseRepoJson('{"nameWithOwner":"owner/repo"}')).toBe("owner/repo");
  });

  it("builds GitHub links and arguments", () => {
    expect(pullRequestRepo("https://github.com/owner/repo/pull/71")).toBe("owner/repo");
    expect(pullRequestRepo("https://example.com/owner/repo/pull/71")).toBeNull();
    expect(compareUrl("owner/repo", "feat/70-desktop-sidebar")).toBe(
      "https://github.com/owner/repo/compare/feat/70-desktop-sidebar?expand=1",
    );
    expect(compareArgs("owner/repo", "main", "feat/70-desktop-sidebar")).toEqual([
      "api",
      "repos/owner/repo/compare/main...feat%2F70-desktop-sidebar",
    ]);
    expect(pullRequestArgs("feat/70-desktop-sidebar")).toContain(
      "number,url,state,labels,title,isDraft,mergeable,reviewDecision,statusCheckRollup,additions,deletions,changedFiles,commits,baseRefName,headRefName",
    );
    expect(selectedPullRequestArgs("owner/repo", 71)).toEqual([
      "pr",
      "view",
      "71",
      "--repo",
      "owner/repo",
      "--json",
      "number,url,state,labels,title,isDraft,mergeable,reviewDecision,statusCheckRollup,additions,deletions,changedFiles,commits,baseRefName,headRefName",
    ]);
    expect(
      parsePullRequestView(
        JSON.stringify({
          url: "https://github.com/owner/repo/pull/71",
          state: "OPEN",
          title: "Selected PR",
          labels: [{ name: "type:feat", color: "a2eeef" }],
        }),
      ),
    ).toEqual({
      number: 71,
      url: "https://github.com/owner/repo/pull/71",
      state: "OPEN",
      title: "Selected PR",
      isDraft: false,
      mergeable: "UNKNOWN",
      reviewDecision: "",
      checks: { total: 0, passed: 0, failed: 0, pending: 0 },
      additions: 0,
      deletions: 0,
      changedFiles: 0,
      commitCount: 0,
      baseRefName: "",
      headRefName: "",
      aheadBy: null,
      behindBy: null,
      labels: [{ name: "type:feat", color: "#a2eeef" }],
    });
    expect(parsePullRequestView("[]")).toBeNull();
    expect(parsePullRequestView("not json")).toBeNull();
    expect(
      parseSelectedPullRequest({ repo: "owner/repo", number: 71, title: " Selected PR " }),
    ).toEqual({ repo: "owner/repo", number: 71, title: "Selected PR" });
    expect(parseSelectedPullRequest({ repo: "not-a-repo", number: 71 })).toBeNull();
    expect(parseSelectedPullRequest({ repo: "owner/repo", number: 0 })).toBeNull();
    expect(parseSelectedPullRequest(null)).toBeNull();
    expect(parseCompare('{"ahead_by":11,"behind_by":2}')).toEqual({ aheadBy: 11, behindBy: 2 });
    expect(parseCompare('{"ahead_by":"11"}')).toBeNull();
  });

  it("summarizes checks and formats GitHub status text", () => {
    expect(
      summarizeChecks([
        { status: "COMPLETED", conclusion: "SUCCESS" },
        { status: "COMPLETED", conclusion: "SKIPPED" },
        { status: "IN_PROGRESS", conclusion: "" },
        { conclusion: "FAILURE" },
        { state: "PENDING" },
      ]),
    ).toEqual({ total: 5, passed: 2, failed: 1, pending: 2 });
    expect(formatCheckSummary({ total: 0, passed: 0, failed: 0, pending: 0 })).toBe("None");
    expect(formatCheckSummary({ total: 4, passed: 3, failed: 1, pending: 0 })).toBe("× 1 failing");
    expect(formatCheckSummary({ total: 4, passed: 3, failed: 0, pending: 1 })).toBe("… 1 pending");
    expect(formatCheckSummary({ total: 4, passed: 4, failed: 0, pending: 0 })).toBe("✓ 4/4");
    expect(checkStatusTone({ total: 0, passed: 0, failed: 0, pending: 0 })).toBe("neutral");
    expect(checkStatusTone({ total: 1, passed: 0, failed: 1, pending: 0 })).toBe("danger");
    expect(checkStatusTone({ total: 1, passed: 0, failed: 0, pending: 1 })).toBe("warning");
    expect(checkStatusTone({ total: 1, passed: 1, failed: 0, pending: 0 })).toBe("success");

    const pullRequest = parsePullRequest(
      JSON.stringify([
        {
          url: "https://github.com/owner/repo/pull/71",
          state: "OPEN",
          isDraft: true,
          mergeable: "MERGEABLE",
          reviewDecision: "REVIEW_REQUIRED",
          additions: 1985,
          deletions: 233,
          changedFiles: 63,
          commits: [{}, {}],
        },
      ]),
    );
    expect(pullRequest).not.toBeNull();
    expect(pullRequestLabel(pullRequest)).toBe("#71 (open · draft)");
    expect(mergeStatusLabel(pullRequest)).toBe("Draft");
    expect(mergeStatusTone(pullRequest)).toBe("warning");
    expect(formatFileCount(1)).toBe("1 file");
    expect(formatFileCount(63)).toBe("63 files");
    expect(formatCommitSummary(pullRequest)).toBe("2 commits");
    expect(
      formatCommitSummary(pullRequest ? { ...pullRequest, aheadBy: 2, behindBy: 0 } : null),
    ).toBe("2 ahead");
    expect(
      formatCommitSummary(pullRequest ? { ...pullRequest, aheadBy: 2, behindBy: 1 } : null),
    ).toBe("2 ahead · 1 behind");
    expect(
      formatCommitSummary(pullRequest ? { ...pullRequest, aheadBy: 0, behindBy: 0 } : null),
    ).toBe("Up to date");
    expect(formatCommitSummary(null)).toBe("None");

    const status = (mergeable: string, reviewDecision: string) =>
      parsePullRequest(
        JSON.stringify([
          {
            url: "https://github.com/owner/repo/pull/71",
            mergeable,
            reviewDecision,
          },
        ]),
      );
    expect(mergeStatusLabel(status("CONFLICTING", "APPROVED"))).toBe("Conflicts");
    expect(mergeStatusTone(status("CONFLICTING", "APPROVED"))).toBe("danger");
    expect(mergeStatusLabel(status("MERGEABLE", "CHANGES_REQUESTED"))).toBe("Changes requested");
    expect(mergeStatusLabel(status("MERGEABLE", "APPROVED"))).toBe("Approved");
    expect(mergeStatusLabel(status("MERGEABLE", "REVIEW_REQUIRED"))).toBe("Review required");
    expect(mergeStatusLabel(status("MERGEABLE", ""))).toBe("Ready to merge");
    expect(mergeStatusLabel(status("UNKNOWN", ""))).toBe("Checking");
    expect(mergeStatusLabel(null)).toBe("None");
    expect(pullRequestLabel(null)).toBe("None");
  });
});
