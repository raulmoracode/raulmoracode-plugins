import { describe, expect, it } from "vitest";
import {
  buttonHelp,
  formatError,
  LABEL,
  LABEL_BUSY,
  parseGhRepoUrl,
  parseRemoteUrl,
  pullRequestsUrl,
  resolveRepositoryUrl,
} from "../src/logic";

describe("parseRemoteUrl", () => {
  it("normalizes common git remotes", () => {
    expect(parseRemoteUrl("git@github.com:owner/repo.git")).toBe("https://github.com/owner/repo");
    expect(parseRemoteUrl("ssh://git@github.com/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("git://github.com/owner/repo.git")).toBe("https://github.com/owner/repo");
    expect(parseRemoteUrl("https://github.com/owner/repo/")).toBe("https://github.com/owner/repo");
  });

  it("strips credentials, uppercase suffixes and SSH ports", () => {
    expect(parseRemoteUrl("https://user:token@github.com/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("https://user:token@github.com/owner/repo.GIT")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("ssh://git@github.com:22/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("git+https://github.com/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("git@gitlab.com:group/sub/repo.git")).toBe(
      "https://gitlab.com/group/sub/repo",
    );
    expect(parseRemoteUrl("https://github.com/owner/repo.git?tab=readme#top")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("https://gitlab.example.com:8443/group/repo.git")).toBe(
      "https://gitlab.example.com:8443/group/repo",
    );
  });

  it("rejects values that are not web remotes", () => {
    expect(parseRemoteUrl("file:///repo")).toBeNull();
    expect(parseRemoteUrl("/Users/me/repo")).toBeNull();
    expect(parseRemoteUrl("../repo")).toBeNull();
    expect(parseRemoteUrl("C:\\repo\\project")).toBeNull();
    expect(parseRemoteUrl("C:/repo/project")).toBeNull();
    expect(parseRemoteUrl("C:owner/repo")).toBeNull();
    expect(parseRemoteUrl("https://github.com/owner")).toBeNull();
    expect(parseRemoteUrl("not a url")).toBeNull();
    expect(parseRemoteUrl("")).toBeNull();
    expect(parseRemoteUrl(undefined)).toBeNull();
    expect(parseRemoteUrl(42)).toBeNull();
  });
});

describe("parseGhRepoUrl", () => {
  it("reads the url field", () => {
    expect(parseGhRepoUrl('{"url":"https://github.com/owner/repo"}')).toBe(
      "https://github.com/owner/repo",
    );
  });

  it("rejects malformed or missing fields", () => {
    expect(parseGhRepoUrl("not json")).toBeNull();
    expect(parseGhRepoUrl("[]")).toBeNull();
    expect(parseGhRepoUrl("null")).toBeNull();
    expect(parseGhRepoUrl("")).toBeNull();
    expect(parseGhRepoUrl('{"nameWithOwner":"owner/repo"}')).toBeNull();
    expect(parseGhRepoUrl('{"url":42}')).toBeNull();
    expect(parseGhRepoUrl(undefined)).toBeNull();
  });
});

describe("resolveRepositoryUrl", () => {
  it("uses the git origin without calling gh when it parses", async () => {
    const calls: string[] = [];
    const url = await resolveRepositoryUrl("/repo", async (program) => {
      calls.push(program);
      return { ok: true, stdout: "git@github.com:owner/repo.git\n" };
    });

    expect(url).toBe("https://github.com/owner/repo");
    expect(calls).toEqual(["git"]);
  });

  it("falls back to gh when git returns non-ok", async () => {
    const calls: string[] = [];
    const url = await resolveRepositoryUrl("/repo", async (program) => {
      calls.push(program);
      return program === "git"
        ? { ok: false, stdout: "" }
        : { ok: true, stdout: '{"url":"https://github.com/owner/repo"}' };
    });

    expect(url).toBe("https://github.com/owner/repo");
    expect(calls).toEqual(["git", "gh"]);
  });

  it("falls back to gh when the git remote does not parse", async () => {
    const calls: string[] = [];
    const url = await resolveRepositoryUrl("/repo", async (program) => {
      calls.push(program);
      return program === "git"
        ? { ok: true, stdout: "/Users/me/local" }
        : { ok: true, stdout: '{"url":"https://github.com/owner/repo"}' };
    });

    expect(url).toBe("https://github.com/owner/repo");
    expect(calls).toEqual(["git", "gh"]);
  });

  it("returns null when both lookups return non-ok or unparsable output", async () => {
    const url = await resolveRepositoryUrl("/repo", async (program) =>
      program === "git"
        ? { ok: false, stdout: "" }
        : { ok: true, stdout: '{"url":"file:///repo"}' },
    );

    expect(url).toBeNull();
  });

  it("propagates a git rejection without calling gh", async () => {
    const calls: string[] = [];
    await expect(
      resolveRepositoryUrl("/repo", async (program) => {
        calls.push(program);
        throw new Error("git failed");
      }),
    ).rejects.toThrow("git failed");

    expect(calls).toEqual(["git"]);
  });

  it("propagates a gh rejection", async () => {
    await expect(
      resolveRepositoryUrl("/repo", async (program) => {
        if (program === "git") {
          return { ok: false, stdout: "" };
        }
        throw new Error("gh failed");
      }),
    ).rejects.toThrow("gh failed");
  });
});

describe("pullRequestsUrl", () => {
  it("appends the pull requests page to a repository URL", () => {
    expect(pullRequestsUrl("https://github.com/owner/repo")).toBe(
      "https://github.com/owner/repo/pulls",
    );
    expect(pullRequestsUrl("https://github.com/owner/repo/")).toBe(
      "https://github.com/owner/repo/pulls",
    );
    expect(pullRequestsUrl("https://gitlab.example.com/group/repo")).toBe(
      "https://gitlab.example.com/group/repo/-/merge_requests",
    );
  });

  it("supports nested GitLab groups", () => {
    expect(pullRequestsUrl("https://gitlab.com/group/sub/repo")).toBe(
      "https://gitlab.com/group/sub/repo/-/merge_requests",
    );
    expect(pullRequestsUrl("https://gitlab.com/group/sub/repo/")).toBe(
      "https://gitlab.com/group/sub/repo/-/merge_requests",
    );
    expect(pullRequestsUrl("https://code.gitlab.company.com/group/sub/repo")).toBe(
      "https://code.gitlab.company.com/group/sub/repo/-/merge_requests",
    );
  });

  it("rejects missing or invalid repository URLs", () => {
    expect(pullRequestsUrl(undefined)).toBeNull();
    expect(pullRequestsUrl("")).toBeNull();
    expect(pullRequestsUrl("owner/repo")).toBeNull();
    expect(pullRequestsUrl("file:///repo")).toBeNull();
    expect(pullRequestsUrl("javascript:alert(1)")).toBeNull();
    expect(pullRequestsUrl("https://user:token@github.com/owner/repo")).toBeNull();
    expect(pullRequestsUrl("https://github.com/owner")).toBeNull();
    expect(pullRequestsUrl("https://github.com/owner/repo?tab=1")).toBeNull();
    expect(pullRequestsUrl("https://github.com/owner/repo#top")).toBeNull();
    expect(pullRequestsUrl("https://github.com/owner/../repo")).toBeNull();
    expect(pullRequestsUrl("https://github.com/owner/repo ")).toBeNull();
    expect(pullRequestsUrl("https://github.com/owner/ repo")).toBeNull();
  });
});

describe("labels and errors", () => {
  it("renders the action labels and busy help", () => {
    expect(LABEL).toBe("Open pull requests");
    expect(LABEL_BUSY).toBe("Opening…");
    expect(buttonHelp(LABEL, false)).toBe("Open pull requests");
    expect(buttonHelp(LABEL, true)).toBe("Opening…");
  });

  it("maps errors to a generic actionable message without raw details", () => {
    const message = formatError(new Error("boom: /secret/path stderr"));
    expect(message).toBe(
      "Pull requests: could not open the pull requests page. Check that the folder has a web remote and that git or gh is available.",
    );
    expect(message).not.toContain("boom");
    expect(formatError("boom")).toBe(message);
    expect(formatError(undefined)).toBe(message);
    expect(formatError("   ")).toBe(message);
  });
});
