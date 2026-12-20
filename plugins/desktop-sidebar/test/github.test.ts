import { describe, expect, it } from "vitest";
import {
  checkStatusTone,
  compareArgs,
  formatBranchLabel,
  formatCheckSummary,
  formatCommitSummary,
  formatFileCount,
  formatIssueLabel,
  githubActionLinks,
  isMergedPullRequest,
  isPullRequestQueryUnavailable,
  issueUrl,
  issueViewArgs,
  labelTextColor,
  mergeStatusLabel,
  mergeStatusTone,
  parseCompare,
  parseIssueInfo,
  parseIssueNumber,
  parseLabelColor,
  parseLabels,
  parsePullRequest,
  parseRemoteUrl,
  parseRepoJson,
  pullRequestArgs,
  pullRequestLabel,
  pullRequestRepo,
  refreshDirectoriesForVisibleSidebar,
  summarizeChecks,
  visiblePullRequest,
} from "../src/github";

describe("branch helpers", () => {
  it("parses issue branches, remotes, PRs and issues", () => {
    expect(parseIssueNumber("feat/70-desktop-sidebar")).toBe(70);
    expect(parseIssueNumber("main")).toBeNull();
    expect(parseIssueNumber("feat/0-bad")).toBeNull();
    expect(parseRemoteUrl("git@github.com:owner/repo.git")).toBe("owner/repo");
    expect(parseRemoteUrl("https://github.com/owner/repo.git")).toBe("owner/repo");
    expect(parseRemoteUrl("https://user:token@github.com/owner/repo.git")).toBe("owner/repo");
    expect(parseRemoteUrl("ssh://git@github.com:22/owner/repo.git")).toBe("owner/repo");
    expect(parseRemoteUrl("git://github.com/owner/repo.GIT")).toBe("owner/repo");
    expect(parseRemoteUrl("https://github.com/owner/repo/")).toBe("owner/repo");
    expect(parseRemoteUrl("git@github.com:owner/repo.git/")).toBe("owner/repo");
    expect(parseRemoteUrl("https://github.com/owner/repo/tree/main")).toBeNull();
    expect(parseRemoteUrl("https://gitlab.com/owner/repo.git")).toBeNull();
    expect(parseRemoteUrl("not a remote")).toBeNull();
    expect(parseRemoteUrl("https://github.com/../repo")).toBeNull();
    expect(parseRemoteUrl("")).toBeNull();
    expect(parseRemoteUrl(undefined)).toBeNull();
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
    expect(parseRepoJson("not json")).toBeNull();
    expect(parseRepoJson("null")).toBeNull();
    expect(parseRepoJson("[]")).toBeNull();
    expect(parseRepoJson('{"nameWithOwner":"not-a-repo"}')).toBeNull();
    expect(parseRepoJson('{"nameWithOwner":"../repo"}')).toBeNull();
    expect(parseRepoJson('{"nameWithOwner":"owner/.."}')).toBeNull();
    expect(parseRepoJson('{"nameWithOwner":42}')).toBeNull();
    expect(parseRepoJson(undefined)).toBeNull();
  });

  it("builds GitHub links and arguments", () => {
    expect(pullRequestRepo("https://github.com/owner/repo/pull/71")).toBe("owner/repo");
    expect(pullRequestRepo("https://example.com/owner/repo/pull/71")).toBeNull();
    expect(pullRequestRepo("https://github.com/../repo/pull/71")).toBeNull();
    expect(pullRequestRepo("https://github.com/owner/../pull/71")).toBeNull();
    expect(issueUrl("owner/repo", 12)).toBe("https://github.com/owner/repo/issues/12");
    expect(issueViewArgs("owner/repo", 12)).toEqual([
      "issue",
      "view",
      "12",
      "--repo",
      "owner/repo",
      "--json",
      "state,labels,title",
    ]);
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
    expect(
      githubActionLinks("main", "https://user:token@github.com/o/r/pull/1", "javascript:alert(1)"),
    ).toEqual({ pullRequestUrl: null, issueUrl: null });
    expect(
      githubActionLinks("main", "https://evil.example/o/r/pull/1", "https://github.com/o/r/pull/2"),
    ).toEqual({ pullRequestUrl: null, issueUrl: null });
    expect(
      githubActionLinks("main", "http://github.com/o/r/pull/1", "https://github.com/o/r/issues/2"),
    ).toEqual({
      pullRequestUrl: "http://github.com/o/r/pull/1",
      issueUrl: "https://github.com/o/r/issues/2",
    });
    expect(
      githubActionLinks(
        "main",
        "https://github.com/o/r/pull/1?redirect=x",
        "https://github.com/o/r/issues/0",
      ),
    ).toEqual({ pullRequestUrl: null, issueUrl: null });
    expect(
      githubActionLinks(
        "main",
        "https://github.com/o/r/pull/1",
        "https://github.com/../repo/issues/2",
      ),
    ).toEqual({ pullRequestUrl: "https://github.com/o/r/pull/1", issueUrl: null });
    expect(pullRequestArgs("feat/70-desktop-sidebar")).toContain(
      "number,url,state,labels,title,isDraft,mergeable,reviewDecision,statusCheckRollup,additions,deletions,changedFiles,commits,baseRefName,headRefName",
    );
    expect(parseCompare('{"ahead_by":11,"behind_by":2}')).toEqual({ aheadBy: 11, behindBy: 2 });
    expect(parseCompare('{"ahead_by":"11"}')).toBeNull();
    expect(parseCompare('{"ahead_by":-2,"behind_by":2.6}')).toEqual({ aheadBy: 0, behindBy: 3 });
    expect(parseCompare("not json")).toBeNull();
    expect(parseCompare(undefined)).toBeNull();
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
    expect(pullRequestLabel(null, true)).toBe("Unavailable");
    expect(mergeStatusLabel(null, true)).toBe("Unavailable");
    expect(isPullRequestQueryUnavailable(false, false)).toBe(false);
    expect(isPullRequestQueryUnavailable(true, false)).toBe(true);
    expect(isPullRequestQueryUnavailable(false, true)).toBe(true);
    expect(isPullRequestQueryUnavailable(true, true)).toBe(true);
    expect(formatIssueLabel(null, null)).toBe("None");
    expect(formatIssueLabel(12, null)).toBe("#12 (loading)");
    expect(formatIssueLabel(12, { closed: null, title: "", labels: [] })).toBe("#12 (unknown)");
    expect(formatIssueLabel(12, { closed: false, title: "", labels: [] })).toBe("#12 (open)");
    expect(formatIssueLabel(12, { closed: true, title: "", labels: [] })).toBe("#12 (closed)");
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
