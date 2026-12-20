import { describe, expect, it } from "vitest";
import {
  type CacheOutcome,
  createLoaderCache,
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
  sameDirectory,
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

describe("createLoaderCache", () => {
  it("caches successful results and deduplicates concurrent loads", async () => {
    const cache = createLoaderCache<string | null>();
    let calls = 0;
    let release: (outcome: CacheOutcome<string | null>) => void = () => {};
    const loader = () => {
      calls += 1;
      return new Promise<CacheOutcome<string | null>>((resolve) => {
        release = resolve;
      });
    };

    const first = cache.load("key", loader);
    const second = cache.load("key", loader);
    expect(calls).toBe(1);
    release({ value: "owner/repo", cacheable: true });

    await expect(first).resolves.toBe("owner/repo");
    await expect(second).resolves.toBe("owner/repo");
    await expect(cache.load("key", loader)).resolves.toBe("owner/repo");
    expect(calls).toBe(1);
  });

  it("does not cache failures and retries on the next load", async () => {
    const cache = createLoaderCache<string | null>();
    let calls = 0;

    await expect(
      cache.load("key", async () => {
        calls += 1;
        return { value: null, cacheable: false };
      }),
    ).resolves.toBeNull();
    await expect(
      cache.load("key", async () => {
        calls += 1;
        return { value: "owner/repo", cacheable: true };
      }),
    ).resolves.toBe("owner/repo");
    expect(calls).toBe(2);
  });

  it("caches a successful empty result separately from a failure", async () => {
    const cache = createLoaderCache<string | null>();
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return { value: null, cacheable: true };
    };

    await expect(cache.load("key", loader)).resolves.toBeNull();
    await expect(cache.load("key", loader)).resolves.toBeNull();
    expect(calls).toBe(1);
  });

  it("does not cache rejected loads", async () => {
    const cache = createLoaderCache<string | null>();
    let calls = 0;

    await expect(
      cache.load("key", async () => {
        calls += 1;
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await expect(
      cache.load("key", async () => {
        calls += 1;
        return { value: "ok", cacheable: true };
      }),
    ).resolves.toBe("ok");
    expect(calls).toBe(2);
  });

  it("clears cached values on invalidate", async () => {
    const cache = createLoaderCache<string | null>();
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return { value: `value-${calls}`, cacheable: true };
    };

    await expect(cache.load("key", loader)).resolves.toBe("value-1");
    cache.invalidate();
    await expect(cache.load("key", loader)).resolves.toBe("value-2");
  });

  it("discards stale pending results after invalidation", async () => {
    const cache = createLoaderCache<string | null>();
    const resolvers: Array<(outcome: CacheOutcome<string | null>) => void> = [];
    const loader = () =>
      new Promise<CacheOutcome<string | null>>((resolve) => {
        resolvers.push(resolve);
      });

    const first = cache.load("key", loader);
    cache.invalidate();
    const second = cache.load("key", loader);
    expect(resolvers).toHaveLength(2);

    resolvers[0]?.({ value: "old", cacheable: true });
    await expect(first).resolves.toBe("old");
    resolvers[1]?.({ value: "new", cacheable: true });
    await expect(second).resolves.toBe("new");

    await expect(cache.load("key", loader)).resolves.toBe("new");
    expect(resolvers).toHaveLength(2);
  });
});

describe("sameDirectory", () => {
  it("compares normalized directories", () => {
    expect(sameDirectory("/repo/", "/repo")).toBe(true);
    expect(sameDirectory("C:\\repo\\app", "C:/repo/app")).toBe(true);
    expect(sameDirectory("/repo", "/repo/other")).toBe(false);
    expect(sameDirectory("/repo", undefined)).toBe(false);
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
