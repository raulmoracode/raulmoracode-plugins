import { describe, expect, it } from "vitest";
import {
  checkoutPullRequestArgs,
  isCurrentPullRequestBranch,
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
      "number,title,headRefName,isCrossRepository",
    ]);
    expect(checkoutPullRequestArgs(71)).toEqual(["pr", "checkout", "71"]);
    expect(
      parseOpenPullRequests(
        JSON.stringify([
          { number: 71, title: " Open PR ", headRefName: " feat/71-card " },
          { number: 72, headRefName: "fix/72", isCrossRepository: true },
          { number: 71, title: "Duplicate" },
          { number: 0, title: "Invalid" },
          { number: "73", title: "Invalid" },
          null,
        ]),
      ),
    ).toEqual([
      { number: 71, title: "Open PR", headRefName: "feat/71-card", isCrossRepository: false },
      { number: 72, title: "#72", headRefName: "fix/72", isCrossRepository: true },
    ]);
    expect(parseOpenPullRequests("[]")).toEqual([]);
    expect(parseOpenPullRequests("{}")).toBeNull();
    expect(parseOpenPullRequests("not json")).toBeNull();
    expect(parseOpenPullRequests(null)).toBeNull();
    const open = [
      { number: 71, title: "Current", headRefName: "feat/71-current", isCrossRepository: false },
      { number: 72, title: "Other number", headRefName: "feat/72-other", isCrossRepository: false },
      { number: 73, title: "Other branch", headRefName: "fix/73-branch", isCrossRepository: false },
    ];
    expect(otherOpenPullRequests(open, 71, "feat/71-current")).toEqual([
      { number: 72, title: "Other number", headRefName: "feat/72-other", isCrossRepository: false },
      { number: 73, title: "Other branch", headRefName: "fix/73-branch", isCrossRepository: false },
    ]);
    expect(otherOpenPullRequests(open, null, "feat/72-other")).toEqual([
      { number: 71, title: "Current", headRefName: "feat/71-current", isCrossRepository: false },
      { number: 73, title: "Other branch", headRefName: "fix/73-branch", isCrossRepository: false },
    ]);
    expect(otherOpenPullRequests(open, null, null)).toEqual(open);
    expect(otherOpenPullRequests(open, 71, "  ")).toHaveLength(2);
    expect(otherOpenPullRequests([], 71, "feat/71-current")).toEqual([]);
    const fork = {
      number: 74,
      title: "Fork PR",
      headRefName: "feat/71-current",
      isCrossRepository: true,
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
});
