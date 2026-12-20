import { describe, expect, it } from "vitest";
import { formatError, parseGhRepoUrl, parseRemoteUrl } from "../src/logic";

describe("parseRemoteUrl", () => {
  it("normalizes the common git remote forms", () => {
    expect(parseRemoteUrl("git@github.com:owner/repo.git")).toBe("https://github.com/owner/repo");
    expect(parseRemoteUrl("ssh://git@github.com/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("git://github.com/owner/repo.git")).toBe("https://github.com/owner/repo");
    expect(parseRemoteUrl("https://github.com/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("https://github.com/owner/repo/")).toBe("https://github.com/owner/repo");
  });

  it("strips credentials from an HTTPS remote", () => {
    expect(parseRemoteUrl("https://user:token@github.com/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("https://user:token@github.com/owner/repo.GIT")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("git+https://github.com/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("https://github.com/owner/repo.git?tab=readme#top")).toBe(
      "https://github.com/owner/repo",
    );
  });

  it("keeps nested GitLab groups and a web port", () => {
    expect(parseRemoteUrl("git@gitlab.com:group/sub/repo.git")).toBe(
      "https://gitlab.com/group/sub/repo",
    );
    expect(parseRemoteUrl("https://gitlab.example.com:8443/group/repo.git")).toBe(
      "https://gitlab.example.com:8443/group/repo",
    );
  });

  it("drops an SSH port from the web URL", () => {
    expect(parseRemoteUrl("ssh://git@github.com:22/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
  });

  it("rejects paths that are not a web remote", () => {
    expect(parseRemoteUrl("file:///repo")).toBeNull();
    expect(parseRemoteUrl("/Users/me/repo")).toBeNull();
    expect(parseRemoteUrl("../repo")).toBeNull();
    expect(parseRemoteUrl("C:\\repo\\project")).toBeNull();
    expect(parseRemoteUrl("C:/repo/project")).toBeNull();
    expect(parseRemoteUrl("c:/repo/project")).toBeNull();
    expect(parseRemoteUrl("C:/owner/repo.git")).toBeNull();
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

describe("formatError", () => {
  it("prefixes the error message", () => {
    expect(formatError(new Error("boom"))).toBe("Repository: boom");
    expect(formatError("boom")).toBe("Repository: boom");
  });

  it("falls back for empty or unknown errors", () => {
    expect(formatError(undefined)).toBe("Repository: could not open the project repository");
    expect(formatError("   ")).toBe("Repository: could not open the project repository");
    expect(formatError({})).toBe("Repository: could not open the project repository");
  });
});
