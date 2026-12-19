import { describe, expect, it } from "vitest";
import {
  openPullRequestsArgs,
  parseOpenPullRequests,
  parseRepoFromPullRequestUrl,
  parseSelectedPullRequest,
  SELECTION_CONTRACT,
} from "../src/logic";

describe("pull request list helpers", () => {
  it("builds gh list arguments", () => {
    expect(openPullRequestsArgs()).toEqual([
      "pr",
      "list",
      "--state",
      "open",
      "--limit",
      "100",
      "--json",
      "number,title,url",
    ]);
  });

  it("parses open pull requests and drops invalid entries", () => {
    expect(SELECTION_CONTRACT).toBe("raulmoracode-pull-requests.selection");
    expect(parseRepoFromPullRequestUrl("https://github.com/owner/repo/pull/7")).toBe("owner/repo");
    expect(parseRepoFromPullRequestUrl("https://example.com/owner/repo/pull/7")).toBeNull();
    expect(
      parseOpenPullRequests(
        JSON.stringify([
          { number: 7, title: " Add cards ", url: "https://github.com/owner/repo/pull/7" },
          { number: 8, title: "", url: "https://github.com/owner/repo/pull/8" },
          { number: 7, title: "Duplicate", url: "https://github.com/owner/repo/pull/7" },
          { number: 9, title: "Wrong number", url: "https://github.com/owner/repo/pull/10" },
          { number: 0, title: "Bad number", url: "https://github.com/owner/repo/pull/0" },
          { number: 11, title: "Bad url", url: "https://example.com/owner/repo/pull/11" },
          "not an item",
        ]),
      ),
    ).toEqual([
      {
        number: 7,
        title: "Add cards",
        url: "https://github.com/owner/repo/pull/7",
        repo: "owner/repo",
      },
      { number: 8, title: "#8", url: "https://github.com/owner/repo/pull/8", repo: "owner/repo" },
    ]);
    expect(parseOpenPullRequests("[]")).toEqual([]);
    expect(parseOpenPullRequests("{}")).toBeNull();
    expect(parseOpenPullRequests("not json")).toBeNull();
  });

  it("validates selected pull requests", () => {
    expect(
      parseSelectedPullRequest({ repo: "owner/repo", number: 7, title: " Add cards " }),
    ).toEqual({ repo: "owner/repo", number: 7, title: "Add cards" });
    expect(parseSelectedPullRequest({ repo: "owner/repo", number: 7 })).toEqual({
      repo: "owner/repo",
      number: 7,
      title: "",
    });
    expect(parseSelectedPullRequest({ repo: "bad", number: 7 })).toBeNull();
    expect(parseSelectedPullRequest({ repo: "owner/repo", number: -1 })).toBeNull();
    expect(parseSelectedPullRequest({ repo: "owner/repo", number: 1.5 })).toBeNull();
    expect(parseSelectedPullRequest(null)).toBeNull();
  });
});
