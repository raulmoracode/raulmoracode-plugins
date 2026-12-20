import { describe, expect, it } from "vitest";
import { formatError, LABEL, resolveTargetPath } from "../src/logic";

describe("resolveTargetPath", () => {
  it("keeps an absolute POSIX path", () => {
    expect(resolveTargetPath("/Users/me/project")).toBe("/Users/me/project");
    expect(resolveTargetPath("  /Users/me/project  ")).toBe("/Users/me/project");
  });

  it("rejects relative and non-POSIX paths", () => {
    expect(resolveTargetPath("relative/folder")).toBeUndefined();
    expect(resolveTargetPath("C:\\Users\\me\\project")).toBeUndefined();
    expect(resolveTargetPath("C:/Users/me/project")).toBeUndefined();
    expect(resolveTargetPath("\\\\server\\share\\project")).toBeUndefined();
    expect(resolveTargetPath("")).toBeUndefined();
    expect(resolveTargetPath("   ")).toBeUndefined();
    expect(resolveTargetPath(undefined)).toBeUndefined();
    expect(resolveTargetPath(42)).toBeUndefined();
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
