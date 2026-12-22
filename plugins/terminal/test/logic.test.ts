import { describe, expect, it } from "vitest";
import {
  buttonHelp,
  formatError,
  ITERM_BRANCH_VARIABLE,
  ITERM_SCRIPT,
  iTermLaunchArgs,
  LABEL,
  LABEL_BUSY,
  launchSteps,
  launchWithFallback,
  resolveTargetPath,
  terminalLaunchArgs,
} from "../src/logic";

describe("terminal helpers", () => {
  it("exports the button label and busy help", () => {
    expect(LABEL).toBe("Open in Terminal");
    expect(LABEL_BUSY).toBe("Opening…");
    expect(buttonHelp(LABEL, false)).toBe("Open in Terminal");
    expect(buttonHelp(LABEL, true)).toBe("Opening…");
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

  it("builds the iTerm2 AppleScript arguments with quoted paths and branch matching", () => {
    const args = iTermLaunchArgs("/Users/raul/my project");
    expect(args).toEqual(["-e", ITERM_SCRIPT, "/Users/raul/my project"]);
    expect(ITERM_BRANCH_VARIABLE).toBe("user.RAULMORACODE_BRANCH");
    expect(ITERM_BRANCH_VARIABLE.startsWith("user.")).toBe(true);
    expect(ITERM_SCRIPT).toContain("quoted form of targetPath");
    expect(ITERM_SCRIPT).toContain('tell application "iTerm"');
    expect(ITERM_SCRIPT).toContain('variable named "path"');
    expect(ITERM_SCRIPT).not.toContain('variable "path"');
    expect(ITERM_SCRIPT).toContain('application "iTerm" is running');
    expect(ITERM_SCRIPT).toContain(
      'do shell script "git -C " & quoted form of targetPath & " branch --show-current"',
    );
    expect(ITERM_SCRIPT).toContain('set targetBranch to ""');
    expect(ITERM_SCRIPT).toContain("on error");
    expect(ITERM_SCRIPT).toContain('set branchMatches to (targetBranch is "")');
    expect(ITERM_SCRIPT).toContain(
      `set sessionBranch to (variable named "${ITERM_BRANCH_VARIABLE}")`,
    );
    expect(ITERM_SCRIPT).toContain("set branchMatches to (sessionBranch is targetBranch)");
    expect(ITERM_SCRIPT).toContain('if targetBranch is not "" then');
    expect(ITERM_SCRIPT).toContain(`set variable named "${ITERM_BRANCH_VARIABLE}" to targetBranch`);
    expect(ITERM_SCRIPT.split(`variable named "${ITERM_BRANCH_VARIABLE}"`).length - 1).toBe(2);
    expect(ITERM_SCRIPT).not.toContain(`variable "${ITERM_BRANCH_VARIABLE}"`);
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

  it("orders the iTerm2 launch before the Terminal fallback", () => {
    expect(launchSteps("/Users/raul/project")).toEqual([
      { program: "osascript", args: iTermLaunchArgs("/Users/raul/project") },
      { program: "open", args: terminalLaunchArgs("/Users/raul/project") },
    ]);
  });

  it("stops at the first successful launch step", async () => {
    const calls: string[] = [];
    const launched = await launchWithFallback(
      launchSteps("/Users/raul/project"),
      async (step) => {
        calls.push(step.program);
        return { ok: true };
      },
      10,
    );

    expect(launched).toBe(true);
    expect(calls).toEqual(["osascript"]);
  });

  it("falls back only after a non-ok result", async () => {
    const calls: string[] = [];
    const launched = await launchWithFallback(
      launchSteps("/Users/raul/project"),
      async (step) => {
        calls.push(step.program);
        return { ok: step.program === "open" };
      },
      10,
    );

    expect(launched).toBe(true);
    expect(calls).toEqual(["osascript", "open"]);
  });

  it("reports failure when every step returns non-ok", async () => {
    const launched = await launchWithFallback(
      launchSteps("/Users/raul/project"),
      async () => ({ ok: false }),
      10,
    );

    expect(launched).toBe(false);
  });

  it("shares one total timeout budget across launch attempts", async () => {
    let now = 0;
    const calls: Array<{ program: string; timeout: number }> = [];
    const launched = await launchWithFallback(
      launchSteps("/Users/raul/project"),
      async (step, timeoutSeconds) => {
        calls.push({ program: step.program, timeout: timeoutSeconds });
        if (step.program === "osascript") {
          now += 8000;
        }
        return { ok: false };
      },
      10,
      () => now,
    );

    expect(launched).toBe(false);
    expect(calls).toEqual([
      { program: "osascript", timeout: 10 },
      { program: "open", timeout: 2 },
    ]);
  });

  it("skips the fallback when the shared budget is exhausted", async () => {
    let now = 0;
    const calls: string[] = [];
    const launched = await launchWithFallback(
      launchSteps("/Users/raul/project"),
      async (step, timeoutSeconds) => {
        calls.push(`${step.program}:${timeoutSeconds}`);
        now += 10000;
        return { ok: false };
      },
      10,
      () => now,
    );

    expect(launched).toBe(false);
    expect(calls).toEqual(["osascript:10"]);
  });

  it("propagates a rejected launch without trying the fallback", async () => {
    const calls: string[] = [];
    await expect(
      launchWithFallback(
        launchSteps("/Users/raul/project"),
        async (step) => {
          calls.push(step.program);
          throw new Error("osascript failed");
        },
        10,
      ),
    ).rejects.toThrow("osascript failed");

    expect(calls).toEqual(["osascript"]);
  });

  it("maps errors to a generic actionable message without raw details", () => {
    const message = formatError(new Error("boom: /secret/path stderr"));
    expect(message).toBe(
      "Terminal: could not open the session folder. Check that iTerm2 or Terminal is available.",
    );
    expect(message).not.toContain("boom");
    expect(formatError("failed")).toBe(message);
    expect(formatError(undefined)).toBe(message);
  });
});
