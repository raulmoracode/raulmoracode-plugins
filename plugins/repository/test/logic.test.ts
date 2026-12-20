import { describe, expect, it } from "vitest";
import {
  formatError,
  ICON,
  isWithinProject,
  LABEL,
  LABEL_BUSY,
  launchPlan,
  openerForPlatform,
  parseGhRepoUrl,
  parseRemoteUrl,
  projectRootFrom,
} from "../src/logic";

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

describe("repository", () => {
  it("renders the action labels", () => {
    expect(LABEL).toBe("Repository");
    expect(LABEL_BUSY).toBe("Opening repository…");
  });

  it("uses a single glyph for the icon", () => {
    expect(ICON).toBe("\u{F401}");
    expect([...ICON]).toHaveLength(1);
  });
});

describe("openerForPlatform", () => {
  it("uses open on macOS and xdg-open on Linux", () => {
    expect(openerForPlatform("darwin")).toBe("open");
    expect(openerForPlatform("linux")).toBe("xdg-open");
  });

  it("returns null when the platform has no opener", () => {
    expect(openerForPlatform("win32")).toBeNull();
    expect(openerForPlatform("freebsd")).toBeNull();
  });
});

describe("launchPlan", () => {
  it("passes the URL as an argument, never through a shell", () => {
    const url = "https://github.com/owner/repo";
    expect(launchPlan(url, "darwin")).toEqual({ command: "open", args: [url] });
    expect(launchPlan(url, "linux")).toEqual({ command: "xdg-open", args: [url] });
  });

  it("returns null when the platform has no opener", () => {
    expect(launchPlan("https://github.com/owner/repo", "win32")).toBeNull();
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
    expect(projectRootFrom("file:///repo/plugins/repository/dist/tui.tsx")).toBe("/repo");
    expect(projectRootFrom("file:///repo/plugins/repository/src/index.tsx")).toBe("/repo");
  });

  it("returns null for node_modules and malformed URLs", () => {
    expect(
      projectRootFrom("file:///repo/node_modules/@raulmoracode/opencode-repository/dist/tui.tsx"),
    ).toBeNull();
    expect(projectRootFrom("not a url")).toBeNull();
  });
});
