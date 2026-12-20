import { describe, expect, it } from "vitest";
import { formatError, LABEL, launchArgs, resolveTargetPath, TERMINAL_APPS } from "../src/logic";

describe("terminal helpers", () => {
  it("exports the button label and preferred app order", () => {
    expect(LABEL).toBe("Open in Terminal");
    expect(TERMINAL_APPS).toEqual(["iTerm2", "Terminal"]);
  });

  it("resolves absolute session directories", () => {
    expect(resolveTargetPath("/Users/raul/project")).toBe("/Users/raul/project");
    expect(resolveTargetPath("  /Users/raul/project  ")).toBe("/Users/raul/project");
    expect(resolveTargetPath("C:\\Users\\raul\\project")).toBe("C:\\Users\\raul\\project");
    expect(resolveTargetPath("\\\\server\\share\\project")).toBe("\\\\server\\share\\project");
  });

  it("rejects relative, empty and non-string directories", () => {
    expect(resolveTargetPath("relative/project")).toBeUndefined();
    expect(resolveTargetPath("")).toBeUndefined();
    expect(resolveTargetPath("   ")).toBeUndefined();
    expect(resolveTargetPath(undefined)).toBeUndefined();
    expect(resolveTargetPath(42)).toBeUndefined();
  });

  it("builds the macOS open argument list for both apps", () => {
    expect(launchArgs("iTerm2", "/Users/raul/project")).toEqual([
      "-a",
      "iTerm2",
      "/Users/raul/project",
    ]);
    expect(launchArgs("Terminal", "/Users/raul/project")).toEqual([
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
