import { describe, expect, it } from "vitest";
import {
  CONSOLE_URL,
  formatError,
  ICON,
  isWithinProject,
  LABEL,
  LABEL_BUSY,
  launchPlan,
  openerForPlatform,
  projectRootFrom,
} from "../src/logic";

describe("console", () => {
  it("points at the personal OpenCode console", () => {
    expect(CONSOLE_URL).toBe("https://opencode.ai/console");
  });

  it("renders the action labels", () => {
    expect(LABEL).toBe("OpenCode console");
    expect(LABEL_BUSY).toBe("Opening console…");
  });

  it("uses a single glyph for the icon", () => {
    expect(ICON).toBe("\u{F120}");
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
    expect(launchPlan(CONSOLE_URL, "darwin")).toEqual({
      command: "open",
      args: [CONSOLE_URL],
    });
    expect(launchPlan(CONSOLE_URL, "linux")).toEqual({
      command: "xdg-open",
      args: [CONSOLE_URL],
    });
  });

  it("returns null when the platform has no opener", () => {
    expect(launchPlan(CONSOLE_URL, "win32")).toBeNull();
  });
});

describe("formatError", () => {
  it("prefixes the error message", () => {
    expect(formatError(new Error("boom"))).toBe("Console: boom");
    expect(formatError("boom")).toBe("Console: boom");
  });

  it("falls back for empty or unknown errors", () => {
    expect(formatError(undefined)).toBe("Console: could not open the OpenCode console");
    expect(formatError("   ")).toBe("Console: could not open the OpenCode console");
    expect(formatError({})).toBe("Console: could not open the OpenCode console");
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
    expect(projectRootFrom("file:///repo/plugins/console/dist/tui.tsx")).toBe("/repo");
    expect(projectRootFrom("file:///repo/plugins/console/src/index.tsx")).toBe("/repo");
  });

  it("returns null for node_modules and malformed URLs", () => {
    expect(
      projectRootFrom("file:///repo/node_modules/@raulmoracode/opencode-console/dist/tui.tsx"),
    ).toBeNull();
    expect(projectRootFrom("not a url")).toBeNull();
  });
});
