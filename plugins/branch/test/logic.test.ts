import { describe, expect, it } from "vitest";
import {
  formatBranchLabel,
  iconSet,
  issueUrl,
  issueViewArgs,
  isWithinProject,
  NERD_BRANCH_ICON,
  NERD_ISSUE_CLOSED_ICON,
  NERD_ISSUE_ICON,
  NERD_PULL_REQUEST_CLOSED_ICON,
  NERD_PULL_REQUEST_ICON,
  NERD_PULL_REQUEST_MERGED_ICON,
  parseIconMode,
  parseIssueClosed,
  parseIssueNumber,
  parsePullRequest,
  parseRemoteUrl,
  parseRepoJson,
  projectRootFrom,
  pullRequestArgs,
} from "../src/logic";

describe("parseIssueNumber", () => {
  it("reads the issue number from the branch convention", () => {
    expect(parseIssueNumber("feat/35-branch")).toBe(35);
    expect(parseIssueNumber("fix/7-short-slug")).toBe(7);
    expect(parseIssueNumber("chore/123-a_b.c")).toBe(123);
    expect(parseIssueNumber("  docs/1-guide  ")).toBe(1);
  });

  it("rejects branches outside the convention", () => {
    expect(parseIssueNumber(undefined)).toBeNull();
    expect(parseIssueNumber("")).toBeNull();
    expect(parseIssueNumber("main")).toBeNull();
    expect(parseIssueNumber("feat/35")).toBeNull();
    expect(parseIssueNumber("feat/35-")).toBeNull();
    expect(parseIssueNumber("35-branch")).toBeNull();
    expect(parseIssueNumber("feat/35-branch/extra")).toBeNull();
    expect(parseIssueNumber("feat/abc-branch")).toBeNull();
    expect(parseIssueNumber("feat/0-zero")).toBeNull();
    expect(parseIssueNumber("Feat/35-branch")).toBeNull();
  });
});

describe("parseRemoteUrl", () => {
  it("parses SSH remotes", () => {
    expect(parseRemoteUrl("git@github.com:raulmoracode/plugins.git")).toBe("raulmoracode/plugins");
    expect(parseRemoteUrl("git@github.com:raulmoracode/plugins")).toBe("raulmoracode/plugins");
    expect(parseRemoteUrl("ssh://git@github.com/raulmoracode/plugins.git")).toBe(
      "raulmoracode/plugins",
    );
  });

  it("parses HTTPS remotes", () => {
    expect(parseRemoteUrl("https://github.com/raulmoracode/plugins.git")).toBe(
      "raulmoracode/plugins",
    );
    expect(parseRemoteUrl("https://github.com/raulmoracode/plugins")).toBe("raulmoracode/plugins");
    expect(parseRemoteUrl("http://github.com/raulmoracode/plugins/")).toBe("raulmoracode/plugins");
  });

  it("rejects other remotes and malformed values", () => {
    expect(parseRemoteUrl(undefined)).toBeNull();
    expect(parseRemoteUrl("https://gitlab.com/raulmoracode/plugins.git")).toBeNull();
    expect(parseRemoteUrl("https://github.com/raulmoracode/plugins/tree/main")).toBeNull();
    expect(parseRemoteUrl("not a url")).toBeNull();
  });
});

describe("URL builders", () => {
  it("builds issue URLs", () => {
    expect(issueUrl("raulmoracode/plugins", 35)).toBe(
      "https://github.com/raulmoracode/plugins/issues/35",
    );
  });

  it("builds gh pull request arguments as an array", () => {
    expect(pullRequestArgs("feat/35-branch")).toEqual([
      "pr",
      "list",
      "--head",
      "feat/35-branch",
      "--state",
      "all",
      "--json",
      "number,url,state",
      "--limit",
      "1",
    ]);
  });

  it("builds gh issue view arguments as an array", () => {
    expect(issueViewArgs("raulmoracode/plugins", 35)).toEqual([
      "issue",
      "view",
      "35",
      "--repo",
      "raulmoracode/plugins",
      "--json",
      "state",
    ]);
  });
});

describe("formatBranchLabel", () => {
  it("shows the branch name", () => {
    expect(formatBranchLabel("feat/35-branch")).toBe("feat/35-branch");
    expect(formatBranchLabel("  main  ")).toBe("main");
  });

  it("falls back to detached", () => {
    expect(formatBranchLabel(undefined)).toBe("detached");
    expect(formatBranchLabel("")).toBe("detached");
    expect(formatBranchLabel("   ")).toBe("detached");
  });
});

describe("icon selection", () => {
  it("defaults to Nerd Font glyphs", () => {
    expect(parseIconMode(undefined)).toBe("nerd");
    expect(parseIconMode("nerd")).toBe("nerd");
    expect(parseIconMode("TEXT")).toBe("nerd");
  });

  it("accepts the text fallback", () => {
    expect(parseIconMode("text")).toBe("text");
    expect(iconSet("text")).toEqual({
      branch: "BR",
      pullRequest: "PR",
      pullRequestMerged: "MG",
      pullRequestClosed: "CL",
      issue: "#",
      issueClosed: "OK",
    });
  });

  it("uses distinct Nerd Font glyphs for every state", () => {
    expect(iconSet("nerd")).toEqual({
      branch: NERD_BRANCH_ICON,
      pullRequest: NERD_PULL_REQUEST_ICON,
      pullRequestMerged: NERD_PULL_REQUEST_MERGED_ICON,
      pullRequestClosed: NERD_PULL_REQUEST_CLOSED_ICON,
      issue: NERD_ISSUE_ICON,
      issueClosed: NERD_ISSUE_CLOSED_ICON,
    });
    expect(NERD_BRANCH_ICON).toBe("\u{F062C}");
    expect(NERD_PULL_REQUEST_ICON).toBe("\uF407");
    expect(NERD_PULL_REQUEST_MERGED_ICON).toBe("\uF419");
    expect(NERD_PULL_REQUEST_CLOSED_ICON).toBe("\uEBDA");
    expect(NERD_ISSUE_ICON).toBe("\uEB0C");
    expect(NERD_ISSUE_CLOSED_ICON).toBe("\u{F05E1}");
    for (const icon of [
      NERD_BRANCH_ICON,
      NERD_PULL_REQUEST_ICON,
      NERD_PULL_REQUEST_MERGED_ICON,
      NERD_PULL_REQUEST_CLOSED_ICON,
      NERD_ISSUE_ICON,
      NERD_ISSUE_CLOSED_ICON,
    ]) {
      expect([...icon]).toHaveLength(1);
    }
  });
});

describe("command output parsing", () => {
  const pullRequest = (state: string) =>
    `[{"number":35,"url":"https://github.com/raulmoracode/plugins/pull/35","state":"${state}"}]`;

  it("reads the pull request URL and state", () => {
    expect(parsePullRequest(pullRequest("OPEN"))).toEqual({
      url: "https://github.com/raulmoracode/plugins/pull/35",
      state: "OPEN",
    });
    expect(parsePullRequest(pullRequest("MERGED"))?.state).toBe("MERGED");
    expect(parsePullRequest(pullRequest("CLOSED"))?.state).toBe("CLOSED");
  });

  it("defaults a missing or unknown state to OPEN", () => {
    expect(
      parsePullRequest('[{"url":"https://github.com/raulmoracode/plugins/pull/35"}]')?.state,
    ).toBe("OPEN");
    expect(parsePullRequest(pullRequest("UNKNOWN"))?.state).toBe("OPEN");
  });

  it("returns null without a valid pull request", () => {
    expect(parsePullRequest("[]")).toBeNull();
    expect(parsePullRequest("{}")).toBeNull();
    expect(parsePullRequest("not json")).toBeNull();
    expect(parsePullRequest(undefined)).toBeNull();
    expect(parsePullRequest('[{"url":"https://example.com/pull/1"}]')).toBeNull();
  });

  it("reads the closed state of an issue", () => {
    expect(parseIssueClosed('{"state":"CLOSED"}')).toBe(true);
    expect(parseIssueClosed('{"state":"OPEN"}')).toBe(false);
    expect(parseIssueClosed('{"state":"OTHER"}')).toBeNull();
    expect(parseIssueClosed("{}")).toBeNull();
    expect(parseIssueClosed("not json")).toBeNull();
    expect(parseIssueClosed(undefined)).toBeNull();
  });

  it("reads nameWithOwner from gh repo view", () => {
    expect(parseRepoJson('{"nameWithOwner":"raulmoracode/plugins"}')).toBe("raulmoracode/plugins");
    expect(parseRepoJson('{"nameWithOwner":"not-a-repo"}')).toBeNull();
    expect(parseRepoJson("not json")).toBeNull();
    expect(parseRepoJson(undefined)).toBeNull();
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
