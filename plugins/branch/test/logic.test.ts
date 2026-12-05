import { describe, expect, it } from "vitest";
import {
  formatBranchLabel,
  iconSet,
  issueUrl,
  isWithinProject,
  NERD_BRANCH_ICON,
  NERD_ISSUE_ICON,
  NERD_PULL_REQUEST_ICON,
  parseIconMode,
  parseIssueNumber,
  parsePullRequestUrl,
  parseRemoteUrl,
  parseRepoJson,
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
      "--json",
      "number,url",
      "--limit",
      "1",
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
    expect(iconSet("text")).toEqual({ branch: "BR", pullRequest: "PR", issue: "#" });
  });

  it("uses distinct Nerd Font glyphs for the branch, PR and issue", () => {
    expect(iconSet("nerd")).toEqual({
      branch: NERD_BRANCH_ICON,
      pullRequest: NERD_PULL_REQUEST_ICON,
      issue: NERD_ISSUE_ICON,
    });
    expect(NERD_BRANCH_ICON).toBe("\u{F062C}");
    expect(NERD_PULL_REQUEST_ICON).toBe("\uF407");
    expect(NERD_ISSUE_ICON).toBe("\uEB0C");
    for (const icon of [NERD_BRANCH_ICON, NERD_PULL_REQUEST_ICON, NERD_ISSUE_ICON]) {
      expect([...icon]).toHaveLength(1);
    }
  });
});

describe("command output parsing", () => {
  it("reads the first pull request URL", () => {
    expect(
      parsePullRequestUrl(
        '[{"number":35,"url":"https://github.com/raulmoracode/plugins/pull/35"}]',
      ),
    ).toBe("https://github.com/raulmoracode/plugins/pull/35");
  });

  it("returns null without a pull request", () => {
    expect(parsePullRequestUrl("[]")).toBeNull();
    expect(parsePullRequestUrl("{}")).toBeNull();
    expect(parsePullRequestUrl("not json")).toBeNull();
    expect(parsePullRequestUrl(undefined)).toBeNull();
    expect(parsePullRequestUrl('[{"url":"https://example.com/pull/1"}]')).toBeNull();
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
