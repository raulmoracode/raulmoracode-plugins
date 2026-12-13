import { describe, expect, it } from "vitest";
import {
  formatError,
  GITHUB_URL,
  ICON,
  isWithinProject,
  LABEL,
  LABEL_BUSY,
  launchPlan,
  openerForPlatform,
  projectRootFrom,
} from "../src/logic";

describe("github", () => {
  it("points at the maintainer profile", () => {
    expect(GITHUB_URL).toBe("https://github.com/raulmoracode");
  });

  it("renders the action labels", () => {
    expect(LABEL).toBe("GitHub profile");
    expect(LABEL_BUSY).toBe("Opening GitHub…");
  });

  it("uses a single glyph for the icon", () => {
    expect(ICON).toBe("\u{F09B}");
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
    expect(launchPlan(GITHUB_URL, "darwin")).toEqual({
      command: "open",
      args: [GITHUB_URL],
    });
    expect(launchPlan(GITHUB_URL, "linux")).toEqual({
      command: "xdg-open",
      args: [GITHUB_URL],
    });
  });

  it("returns null when the platform has no opener", () => {
    expect(launchPlan(GITHUB_URL, "win32")).toBeNull();
  });
});

describe("formatError", () => {
  it("prefixes the error message", () => {
    expect(formatError(new Error("boom"))).toBe("GitHub: boom");
    expect(formatError("boom")).toBe("GitHub: boom");
  });

  it("falls back for empty or unknown errors", () => {
    expect(formatError(undefined)).toBe("GitHub: could not open the GitHub profile");
    expect(formatError("   ")).toBe("GitHub: could not open the GitHub profile");
    expect(formatError({})).toBe("GitHub: could not open the GitHub profile");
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
    expect(projectRootFrom("file:///repo/plugins/github/dist/tui.tsx")).toBe("/repo");
    expect(projectRootFrom("file:///repo/plugins/github/src/index.tsx")).toBe("/repo");
  });

  it("returns null for node_modules and malformed URLs", () => {
    expect(
      projectRootFrom("file:///repo/node_modules/@raulmoracode/opencode-github/dist/tui.tsx"),
    ).toBeNull();
    expect(projectRootFrom("not a url")).toBeNull();
  });
});
