import { describe, expect, it } from "vitest";
import {
  createTimeoutBudget,
  parseGhRepoUrl,
  parseRemoteUrl,
  repositoryPageUrl,
  resolveRepositoryUrl,
} from "../src/desktop";

describe("createTimeoutBudget", () => {
  it("returns the remaining seconds from one shared deadline", () => {
    let now = 0;
    const budget = createTimeoutBudget(10, () => now);
    expect(budget.remaining()).toBe(10);

    now = 4000;
    expect(budget.remaining()).toBe(6);

    now = 10000;
    expect(budget.remaining()).toBeNull();

    now = 15000;
    expect(budget.remaining()).toBeNull();
  });
});

describe("parseRemoteUrl", () => {
  it("normalizes common remote forms to an https repository URL", () => {
    expect(parseRemoteUrl("git@github.com:owner/repo.git")).toBe("https://github.com/owner/repo");
    expect(parseRemoteUrl("ssh://git@github.com/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("https://user:token@github.com/owner/repo.GIT")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("ssh://git@github.com:22/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("https://gitlab.example.com:8443/group/sub/repo")).toBe(
      "https://gitlab.example.com:8443/group/sub/repo",
    );
    expect(parseRemoteUrl("github.com:owner/repo")).toBe("https://github.com/owner/repo");
  });

  it("rejects invalid, local and traversal remotes", () => {
    expect(parseRemoteUrl("C:/repo/project")).toBeNull();
    expect(parseRemoteUrl("file:///repo")).toBeNull();
    expect(parseRemoteUrl("https://github.com/owner")).toBeNull();
    expect(parseRemoteUrl("https://github.com/../repo")).toBeNull();
    expect(parseRemoteUrl("")).toBeNull();
    expect(parseRemoteUrl(undefined)).toBeNull();
  });

  it("rejects unsupported URL schemes before SCP parsing", () => {
    expect(parseRemoteUrl("file:///Users/me/repo")).toBeNull();
    expect(parseRemoteUrl("file://host/owner/repo")).toBeNull();
    expect(parseRemoteUrl("ftp://example.com/owner/repo")).toBeNull();
    expect(parseRemoteUrl("file:/repo/project")).toBeNull();
    expect(parseRemoteUrl("git@github.com:owner/repo.git")).toBe("https://github.com/owner/repo");
  });
});

describe("repositoryPageUrl", () => {
  it("appends a page segment to valid http/https repository URLs", () => {
    expect(repositoryPageUrl("https://github.com/owner/repo", "issues")).toBe(
      "https://github.com/owner/repo/issues",
    );
    expect(repositoryPageUrl("https://github.com/owner/repo/", "issues")).toBe(
      "https://github.com/owner/repo/issues",
    );
    expect(repositoryPageUrl("https://gitlab.example.com/group/sub/repo", "pulls")).toBe(
      "https://gitlab.example.com/group/sub/repo/pulls",
    );
    expect(repositoryPageUrl("http://gitlab.example.com:8443/group/repo//", "pulls")).toBe(
      "http://gitlab.example.com:8443/group/repo/pulls",
    );
  });

  it("rejects malformed repository URLs", () => {
    expect(repositoryPageUrl(undefined, "issues")).toBeNull();
    expect(repositoryPageUrl("", "issues")).toBeNull();
    expect(repositoryPageUrl("owner/repo", "issues")).toBeNull();
    expect(repositoryPageUrl("file:///repo", "issues")).toBeNull();
    expect(repositoryPageUrl("javascript:alert(1)", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/repo?tab=1", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/repo#top", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/../repo", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/./repo", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/repo ", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/ repo", "issues")).toBeNull();
    expect(repositoryPageUrl("https://user:token@github.com/owner/repo", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/repo", "../issues")).toBeNull();
  });
});

describe("parseGhRepoUrl", () => {
  it("reads the url field from gh repo view JSON", () => {
    expect(parseGhRepoUrl('{"url":"https://github.com/owner/repo"}')).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseGhRepoUrl("not json")).toBeNull();
    expect(parseGhRepoUrl('{"url":42}')).toBeNull();
  });
});

describe("resolveRepositoryUrl", () => {
  it("shares one timeout budget across git and the gh fallback", async () => {
    let now = 0;
    const timeouts: Array<{ program: string; timeout: number }> = [];
    const url = await resolveRepositoryUrl(
      "/repo",
      async (program, _args, _cwd, timeoutSeconds) => {
        timeouts.push({ program, timeout: timeoutSeconds });
        if (program === "git") {
          now += 6000;
          return { ok: false, stdout: "" };
        }
        return { ok: true, stdout: '{"url":"https://github.com/owner/repo"}' };
      },
      8,
      () => now,
    );

    expect(url).toBe("https://github.com/owner/repo");
    expect(timeouts).toEqual([
      { program: "git", timeout: 8 },
      { program: "gh", timeout: 2 },
    ]);
  });

  it("skips the gh fallback when the shared budget is exhausted", async () => {
    let now = 0;
    const calls: string[] = [];
    const url = await resolveRepositoryUrl(
      "/repo",
      async (program, _args, _cwd, timeoutSeconds) => {
        calls.push(`${program}:${timeoutSeconds}`);
        now += 8000;
        return { ok: false, stdout: "" };
      },
      8,
      () => now,
    );

    expect(url).toBeNull();
    expect(calls).toEqual(["git:8"]);
  });
});
