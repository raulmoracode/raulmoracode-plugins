import { describe, expect, it } from "vitest";
import {
  buttonHelp,
  formatError,
  LABEL,
  LABEL_BUSY,
  launchSteps,
  launchWithFallback,
  resolveTargetPath,
} from "../src/logic";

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

describe("launch steps", () => {
  it("orders the code CLI before the application fallback", () => {
    expect(launchSteps("/Users/me/project")).toEqual([
      { program: "code", args: ["/Users/me/project"] },
      { program: "open", args: ["-a", "Visual Studio Code", "/Users/me/project"] },
    ]);
  });

  it("stops at the first successful launch step", async () => {
    const calls: string[] = [];
    const launched = await launchWithFallback(
      launchSteps("/Users/me/project"),
      async (step) => {
        calls.push(step.program);
        return { ok: true };
      },
      10,
    );

    expect(launched).toBe(true);
    expect(calls).toEqual(["code"]);
  });

  it("falls back only after a non-ok result", async () => {
    const calls: string[] = [];
    const launched = await launchWithFallback(
      launchSteps("/Users/me/project"),
      async (step) => {
        calls.push(step.program);
        return { ok: step.program === "open" };
      },
      10,
    );

    expect(launched).toBe(true);
    expect(calls).toEqual(["code", "open"]);
  });

  it("reports failure when every step returns non-ok", async () => {
    const launched = await launchWithFallback(
      launchSteps("/Users/me/project"),
      async () => ({ ok: false }),
      10,
    );

    expect(launched).toBe(false);
  });

  it("shares one total timeout budget across launch attempts", async () => {
    let now = 0;
    const calls: Array<{ program: string; timeout: number }> = [];
    const launched = await launchWithFallback(
      launchSteps("/Users/me/project"),
      async (step, timeoutSeconds) => {
        calls.push({ program: step.program, timeout: timeoutSeconds });
        if (step.program === "code") {
          now += 7000;
        }
        return { ok: false };
      },
      10,
      () => now,
    );

    expect(launched).toBe(false);
    expect(calls).toEqual([
      { program: "code", timeout: 10 },
      { program: "open", timeout: 3 },
    ]);
  });

  it("skips the fallback when the shared budget is exhausted", async () => {
    let now = 0;
    const calls: string[] = [];
    const launched = await launchWithFallback(
      launchSteps("/Users/me/project"),
      async (step, timeoutSeconds) => {
        calls.push(`${step.program}:${timeoutSeconds}`);
        now += 10000;
        return { ok: false };
      },
      10,
      () => now,
    );

    expect(launched).toBe(false);
    expect(calls).toEqual(["code:10"]);
  });

  it("propagates a rejected launch without trying the fallback", async () => {
    const calls: string[] = [];
    await expect(
      launchWithFallback(
        launchSteps("/Users/me/project"),
        async (step) => {
          calls.push(step.program);
          throw new Error("code failed");
        },
        10,
      ),
    ).rejects.toThrow("code failed");

    expect(calls).toEqual(["code"]);
  });
});

describe("formatError", () => {
  it("maps errors to a generic actionable message without raw details", () => {
    const message = formatError(new Error("boom: /secret/path stderr"));
    expect(message).toBe(
      "VS Code: could not open the session folder. Check that Visual Studio Code is installed.",
    );
    expect(message).not.toContain("boom");
    expect(formatError("boom")).toBe(message);
    expect(formatError(undefined)).toBe(message);
    expect(formatError({})).toBe(message);
  });
});

describe("label", () => {
  it("renders the action label and busy help", () => {
    expect(LABEL).toBe("Open in VS Code");
    expect(LABEL_BUSY).toBe("Opening…");
    expect(buttonHelp(LABEL, false)).toBe("Open in VS Code");
    expect(buttonHelp(LABEL, true)).toBe("Opening…");
  });
});
