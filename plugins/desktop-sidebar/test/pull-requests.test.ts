import { describe, expect, it } from "vitest";
import type { OpenPullRequest } from "../src/pull-requests";
import {
  checkoutPullRequestArgs,
  isCurrentPullRequestBranch,
  mergeableStatus,
  openPullRequestsArgs,
  otherOpenPullRequests,
  parseOpenPullRequests,
} from "../src/pull-requests";

describe("open pull request helpers", () => {
  it("builds open pull request arguments and parses cards", () => {
    expect(openPullRequestsArgs()).toEqual([
      "pr",
      "list",
      "--state",
      "open",
      "--limit",
      "100",
      "--json",
      "number,title,headRefName,isCrossRepository,mergeable",
    ]);
    expect(checkoutPullRequestArgs(71)).toEqual(["pr", "checkout", "71"]);
    expect(
      parseOpenPullRequests(
        JSON.stringify([
          { number: 71, title: " Open PR ", headRefName: " feat/71-card ", mergeable: "MERGEABLE" },
          { number: 72, headRefName: "fix/72", isCrossRepository: true },
          { number: 75, title: "Conflict", headRefName: "fix/75", mergeable: "CONFLICTING" },
          { number: 76, title: "Invalid status", mergeable: "BOGUS" },
          { number: 71, title: "Duplicate" },
          { number: 0, title: "Invalid" },
          { number: "73", title: "Invalid" },
          null,
        ]),
      ),
    ).toEqual([
      {
        number: 71,
        title: "Open PR",
        headRefName: "feat/71-card",
        isCrossRepository: false,
        mergeable: "MERGEABLE",
      },
      {
        number: 72,
        title: "#72",
        headRefName: "fix/72",
        isCrossRepository: true,
        mergeable: "UNKNOWN",
      },
      {
        number: 75,
        title: "Conflict",
        headRefName: "fix/75",
        isCrossRepository: false,
        mergeable: "CONFLICTING",
      },
      {
        number: 76,
        title: "Invalid status",
        headRefName: "",
        isCrossRepository: false,
        mergeable: "UNKNOWN",
      },
    ]);
    expect(parseOpenPullRequests("[]")).toEqual([]);
    expect(parseOpenPullRequests("{}")).toBeNull();
    expect(parseOpenPullRequests("not json")).toBeNull();
    expect(parseOpenPullRequests(null)).toBeNull();
    const open: OpenPullRequest[] = [
      {
        number: 71,
        title: "Current",
        headRefName: "feat/71-current",
        isCrossRepository: false,
        mergeable: "MERGEABLE",
      },
      {
        number: 72,
        title: "Other number",
        headRefName: "feat/72-other",
        isCrossRepository: false,
        mergeable: "CONFLICTING",
      },
      {
        number: 73,
        title: "Other branch",
        headRefName: "fix/73-branch",
        isCrossRepository: false,
        mergeable: "UNKNOWN",
      },
    ];
    expect(otherOpenPullRequests(open, 71, "feat/71-current")).toEqual([
      {
        number: 72,
        title: "Other number",
        headRefName: "feat/72-other",
        isCrossRepository: false,
        mergeable: "CONFLICTING",
      },
      {
        number: 73,
        title: "Other branch",
        headRefName: "fix/73-branch",
        isCrossRepository: false,
        mergeable: "UNKNOWN",
      },
    ]);
    expect(otherOpenPullRequests(open, null, "feat/72-other")).toEqual([
      {
        number: 71,
        title: "Current",
        headRefName: "feat/71-current",
        isCrossRepository: false,
        mergeable: "MERGEABLE",
      },
      {
        number: 73,
        title: "Other branch",
        headRefName: "fix/73-branch",
        isCrossRepository: false,
        mergeable: "UNKNOWN",
      },
    ]);
    expect(otherOpenPullRequests(open, null, null)).toEqual(open);
    expect(otherOpenPullRequests(open, 71, "  ")).toHaveLength(2);
    expect(otherOpenPullRequests([], 71, "feat/71-current")).toEqual([]);
    const fork: OpenPullRequest = {
      number: 74,
      title: "Fork PR",
      headRefName: "feat/71-current",
      isCrossRepository: true,
      mergeable: "MERGEABLE",
    };
    expect(otherOpenPullRequests([...open, fork], 71, "feat/71-current")).toContainEqual(fork);
    expect(otherOpenPullRequests([fork], 74, "feat/71-current")).toEqual([]);
    const sameRepo = {
      headRefName: "feat/71-current",
      isCrossRepository: false,
    };
    const forkPullRequest = {
      headRefName: "feat/71-current",
      isCrossRepository: true,
    };
    expect(isCurrentPullRequestBranch("feat/71-current", sameRepo)).toBe(true);
    expect(isCurrentPullRequestBranch("  feat/71-current  ", sameRepo)).toBe(true);
    expect(isCurrentPullRequestBranch("feat/71-current", forkPullRequest)).toBe(false);
    expect(isCurrentPullRequestBranch("main", sameRepo)).toBe(false);
    expect(isCurrentPullRequestBranch("", sameRepo)).toBe(false);
    expect(isCurrentPullRequestBranch(null, sameRepo)).toBe(false);
    expect(
      isCurrentPullRequestBranch("feat/71-current", {
        headRefName: "",
        isCrossRepository: false,
      }),
    ).toBe(false);
  });

  it("describes mergeable status labels and tones", () => {
    expect(mergeableStatus("MERGEABLE")).toEqual({ label: "Mergeable", tone: "success" });
    expect(mergeableStatus("CONFLICTING")).toEqual({ label: "Conflicts", tone: "danger" });
    expect(mergeableStatus("UNKNOWN")).toEqual({ label: "Checking", tone: "warning" });
  });
});
