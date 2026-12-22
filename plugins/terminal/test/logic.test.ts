import { describe, expect, it } from "vitest";
import {
  formatError,
  ITERM_SCRIPT,
  iTermLaunchArgs,
  LABEL,
  resolveTargetPath,
  terminalLaunchArgs,
} from "../src/logic";

describe("terminal helpers", () => {
  it("exports the button label", () => {
    expect(LABEL).toBe("Open in Terminal");
  });

  it("resolves absolute session directories", () => {
    expect(resolveTargetPath("/Users/raul/project")).toBe("/Users/raul/project");
    expect(resolveTargetPath("  /Users/raul/project  ")).toBe("/Users/raul/project");
  });

  it("rejects relative, Windows, empty and non-string directories", () => {
    expect(resolveTargetPath("relative/project")).toBeUndefined();
    expect(resolveTargetPath("C:\\Users\\raul\\project")).toBeUndefined();
    expect(resolveTargetPath("C:/Users/raul/project")).toBeUndefined();
    expect(resolveTargetPath("\\\\server\\share\\project")).toBeUndefined();
    expect(resolveTargetPath("")).toBeUndefined();
    expect(resolveTargetPath("   ")).toBeUndefined();
    expect(resolveTargetPath(undefined)).toBeUndefined();
    expect(resolveTargetPath(42)).toBeUndefined();
  });

  it("builds the iTerm2 AppleScript arguments with quoted paths", () => {
    const args = iTermLaunchArgs("/Users/raul/my project");
    expect(args).toEqual(["-e", ITERM_SCRIPT, "/Users/raul/my project"]);
    expect(ITERM_SCRIPT).toContain("quoted form of targetPath");
    expect(ITERM_SCRIPT).toContain('tell application "iTerm"');
    expect(ITERM_SCRIPT).toContain('variable named "path"');
    expect(ITERM_SCRIPT).not.toContain('variable "path"');
    expect(ITERM_SCRIPT).toContain('application "iTerm" is running');
    expect(ITERM_SCRIPT).toContain("tell w to select");
    expect(ITERM_SCRIPT).toContain("tell t to select");
    expect(ITERM_SCRIPT).toContain("tell s to select");
    expect(ITERM_SCRIPT).toContain("set newWindow to first window");
    expect(ITERM_SCRIPT).toContain("create window with default profile");
    expect(ITERM_SCRIPT).toContain('write text ("cd " & quoted form of targetPath)');
  });

  it("builds the macOS Terminal fallback arguments", () => {
    expect(terminalLaunchArgs("/Users/raul/project")).toEqual([
      "-a",
      "Terminal",
      "/Users/raul/project",
    ]);
  });

  it("formats errors with the Terminal prefix and fallback", () => {
    expect(formatError(new Error("boom"))).toBe("Terminal: boom");
    expect(formatError("  failed  ")).toBe("Terminal: failed");
    expect(formatError("")).toBe("Terminal: could not open the session folder");
    expect(formatError(undefined)).toBe("Terminal: could not open the session folder");
  });
});
