import { describe, expect, it } from "vitest";
import {
  addSkill,
  aggregateUsage,
  checkoutPullRequestArgs,
  checkStatusTone,
  compareArgs,
  contextPercent,
  formatBranchLabel,
  formatCheckSummary,
  formatCommitSummary,
  formatFileCount,
  formatInt,
  formatMoney,
  githubActionLinks,
  hiddenSkills,
  isMergedPullRequest,
  labelTextColor,
  mergeStatusLabel,
  mergeStatusTone,
  messageTokens,
  openPullRequestsArgs,
  otherOpenPullRequests,
  parseCompare,
  parseIssueInfo,
  parseIssueNumber,
  parseLabelColor,
  parseLabels,
  parseOpenPullRequests,
  parsePullRequest,
  parseRemoteUrl,
  parseRepoJson,
  pullRequestArgs,
  pullRequestLabel,
  pullRequestRepo,
  refreshDirectoriesForVisibleSidebar,
  seedFromMessages,
  sessionContextTokens,
  sessionUsageTokens,
  summarizeChecks,
  visiblePullRequest,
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
    expect(compareArgs("owner/repo", "main", "feat/70-desktop-sidebar")).toEqual([
      "api",
      "repos/owner/repo/compare/main...feat%2F70-desktop-sidebar",
    ]);
    expect(
      githubActionLinks(
        "feat/70-desktop-sidebar",
        "https://github.com/o/r/pull/1",
        "https://github.com/o/r/issues/2",
      ),
    ).toEqual({
      pullRequestUrl: "https://github.com/o/r/pull/1",
      issueUrl: "https://github.com/o/r/issues/2",
    });
    expect(
      githubActionLinks(null, "https://github.com/o/r/pull/1", "https://github.com/o/r/issues/2"),
    ).toEqual({
      pullRequestUrl: null,
      issueUrl: null,
    });
    expect(
      githubActionLinks("  ", "https://github.com/o/r/pull/1", "https://github.com/o/r/issues/2"),
    ).toEqual({
      pullRequestUrl: null,
      issueUrl: null,
    });
    expect(githubActionLinks("main", null, "https://github.com/o/r/issues/2")).toEqual({
      pullRequestUrl: null,
      issueUrl: "https://github.com/o/r/issues/2",
    });
    expect(githubActionLinks("main", "https://github.com/o/r/pull/1", "")).toEqual({
      pullRequestUrl: "https://github.com/o/r/pull/1",
      issueUrl: null,
    });
    expect(pullRequestArgs("feat/70-desktop-sidebar")).toContain(
      "number,url,state,labels,title,isDraft,mergeable,reviewDecision,statusCheckRollup,additions,deletions,changedFiles,commits,baseRefName,headRefName",
    );
    expect(openPullRequestsArgs()).toEqual([
      "pr",
      "list",
      "--state",
      "open",
      "--limit",
      "100",
      "--json",
      "number,title,headRefName",
    ]);
    expect(checkoutPullRequestArgs(71)).toEqual(["pr", "checkout", "71"]);
    expect(
      parseOpenPullRequests(
        JSON.stringify([
          { number: 71, title: " Open PR ", headRefName: " feat/71-card " },
          { number: 72, headRefName: "fix/72" },
          { number: 71, title: "Duplicate" },
          { number: 0, title: "Invalid" },
          { number: "73", title: "Invalid" },
          null,
        ]),
      ),
    ).toEqual([
      { number: 71, title: "Open PR", headRefName: "feat/71-card" },
      { number: 72, title: "#72", headRefName: "fix/72" },
    ]);
    expect(parseOpenPullRequests("[]")).toEqual([]);
    expect(parseOpenPullRequests("{}")).toBeNull();
    expect(parseOpenPullRequests("not json")).toBeNull();
    expect(parseOpenPullRequests(null)).toBeNull();
    const open = [
      { number: 71, title: "Current", headRefName: "feat/71-current" },
      { number: 72, title: "Other number", headRefName: "feat/72-other" },
      { number: 73, title: "Other branch", headRefName: "fix/73-branch" },
    ];
    expect(otherOpenPullRequests(open, 71, "feat/71-current")).toEqual([
      { number: 72, title: "Other number", headRefName: "feat/72-other" },
      { number: 73, title: "Other branch", headRefName: "fix/73-branch" },
    ]);
    expect(otherOpenPullRequests(open, null, "feat/72-other")).toEqual([
      { number: 71, title: "Current", headRefName: "feat/71-current" },
      { number: 73, title: "Other branch", headRefName: "fix/73-branch" },
    ]);
    expect(otherOpenPullRequests(open, null, null)).toEqual(open);
    expect(otherOpenPullRequests(open, 71, "  ")).toHaveLength(2);
    expect(otherOpenPullRequests([], 71, "feat/71-current")).toEqual([]);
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

  it("refreshes visible GitHub directories for sidebar events and reloads", () => {
    expect(
      refreshDirectoriesForVisibleSidebar({ directory: "/repo" }, true, ["/other", "/repo"]),
    ).toEqual(["/repo", "/other"]);
    expect(refreshDirectoriesForVisibleSidebar({ directory: "/repo" }, false, ["/repo"])).toEqual(
      [],
    );
    expect(refreshDirectoriesForVisibleSidebar(null, true, ["/repo"])).toEqual([]);
    expect(refreshDirectoriesForVisibleSidebar({}, true, ["/repo", ""])).toEqual(["/repo"]);
  });

  it("hides merged pull requests from the GitHub panel", () => {
    const open = parsePullRequest(
      JSON.stringify([{ url: "https://github.com/owner/repo/pull/1", state: "OPEN" }]),
    );
    const closed = parsePullRequest(
      JSON.stringify([{ url: "https://github.com/owner/repo/pull/1", state: "CLOSED" }]),
    );
    const merged = parsePullRequest(
      JSON.stringify([{ url: "https://github.com/owner/repo/pull/1", state: "MERGED" }]),
    );
    expect(isMergedPullRequest(open)).toBe(false);
    expect(isMergedPullRequest(closed)).toBe(false);
    expect(isMergedPullRequest(merged)).toBe(true);
    expect(isMergedPullRequest(null)).toBe(false);
    expect(visiblePullRequest(open)).toEqual(open);
    expect(visiblePullRequest(closed)).toEqual(closed);
    expect(visiblePullRequest(merged)).toBeNull();
    expect(visiblePullRequest(null)).toBeNull();
  });
});
