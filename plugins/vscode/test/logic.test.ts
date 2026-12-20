import { describe, expect, it } from "vitest";
import { formatError, isWithinProject, LABEL, resolveTargetPath } from "../src/logic";

describe("resolveTargetPath", () => {
  it("keeps an absolute subpath", () => {
    expect(resolveTargetPath("/Users/me/other", "/Users/me/project")).toBe("/Users/me/other");
  });

  it("resolves a relative subpath against the directory", () => {
    expect(resolveTargetPath("packages/app", "/Users/me/project")).toBe(
      "/Users/me/project/packages/app",
    );
    expect(resolveTargetPath("./packages/app", "/Users/me/project")).toBe(
      "/Users/me/project/packages/app",
    );
  });

  it("rejects a relative subpath that escapes the directory", () => {
    expect(resolveTargetPath("../other", "/Users/me/project")).toBeUndefined();
    expect(resolveTargetPath("packages/../../other", "/Users/me/project")).toBeUndefined();
    expect(resolveTargetPath("..\\other", "C:\\Users\\me\\project")).toBeUndefined();
  });

  it("keeps a relative subpath that traverses but stays inside the directory", () => {
    expect(resolveTargetPath("packages/../app", "/Users/me/project")).toBe("/Users/me/project/app");
    expect(resolveTargetPath("packages/../app", "C:\\Users\\me\\project")).toBe(
      "C:/Users/me/project/app",
    );
  });

  it("uses the directory when there is no subpath", () => {
    expect(resolveTargetPath(undefined, "/Users/me/project")).toBe("/Users/me/project");
    expect(resolveTargetPath("", "/Users/me/project")).toBe("/Users/me/project");
    expect(resolveTargetPath("   ", "/Users/me/project")).toBe("/Users/me/project");
  });

  it("returns undefined when nothing can be resolved", () => {
    expect(resolveTargetPath(undefined, undefined)).toBeUndefined();
    expect(resolveTargetPath(undefined, "")).toBeUndefined();
    expect(resolveTargetPath(undefined, "relative/folder")).toBeUndefined();
    expect(resolveTargetPath("packages/app", "relative/folder")).toBeUndefined();
    expect(resolveTargetPath("packages/app", undefined)).toBeUndefined();
    expect(resolveTargetPath("packages/app", "")).toBeUndefined();
  });

  it("ignores non-string values", () => {
    expect(resolveTargetPath(42, "/Users/me/project")).toBe("/Users/me/project");
    expect(resolveTargetPath(null, 42)).toBeUndefined();
  });
});

describe("formatError", () => {
  it("prefixes the error message", () => {
    expect(formatError(new Error("boom"))).toBe("VS Code: boom");
    expect(formatError("boom")).toBe("VS Code: boom");
  });

  it("falls back for empty or unknown errors", () => {
    expect(formatError(undefined)).toBe("VS Code: could not open the session folder");
    expect(formatError("   ")).toBe("VS Code: could not open the session folder");
    expect(formatError({})).toBe("VS Code: could not open the session folder");
  });
});

describe("label", () => {
  it("renders the action label", () => {
    expect(LABEL).toBe("Open in VS Code");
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
