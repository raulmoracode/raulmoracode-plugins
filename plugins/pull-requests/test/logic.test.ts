import { describe, expect, it } from "vitest";
import {
  formatError,
  LABEL,
  LABEL_BUSY,
  parseGhRepoUrl,
  parseRemoteUrl,
  pullRequestsUrl,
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

describe("pullRequestsUrl", () => {
  it("appends the pull requests page to a repository URL", () => {
    expect(pullRequestsUrl("https://github.com/owner/repo")).toBe(
      "https://github.com/owner/repo/pulls",
    );
    expect(pullRequestsUrl("https://github.com/owner/repo/")).toBe(
      "https://github.com/owner/repo/pulls",
    );
    expect(pullRequestsUrl("https://gitlab.example.com/group/repo")).toBe(
      "https://gitlab.example.com/group/repo/pulls",
    );
  });

  it("rejects missing or invalid repository URLs", () => {
    expect(pullRequestsUrl(undefined)).toBeNull();
    expect(pullRequestsUrl("")).toBeNull();
    expect(pullRequestsUrl("owner/repo")).toBeNull();
    expect(pullRequestsUrl("file:///repo")).toBeNull();
    expect(pullRequestsUrl("javascript:alert(1)")).toBeNull();
    expect(pullRequestsUrl("https://user:token@github.com/owner/repo")).toBeNull();
  });
});

describe("labels and errors", () => {
  it("renders the action labels", () => {
    expect(LABEL).toBe("Open pull requests");
    expect(LABEL_BUSY).toBe("Opening…");
  });

  it("prefixes error messages", () => {
    expect(formatError(new Error("boom"))).toBe("Pull requests: boom");
    expect(formatError("boom")).toBe("Pull requests: boom");
    expect(formatError(undefined)).toBe("Pull requests: could not open the page");
    expect(formatError("   ")).toBe("Pull requests: could not open the page");
  });
});
