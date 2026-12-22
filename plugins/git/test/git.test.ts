import {
  getDiagnostics,
  getPluginOptions,
  hasSessionFlag,
  locationScope,
  markSkillLoaded,
  resetDiagnostics,
  resetPluginOptions,
  resetSessionStore,
} from "@raulmoracode/opencode-core";
import {
  createMockContext,
  runContextHook,
  runPromptHook,
  runToolBefore,
} from "@raulmoracode/opencode-core/testing";
import { beforeEach, describe, expect, it } from "vitest";
import plugin from "../src/index";

function createMock(options: Record<string, unknown> = {}) {
  return createMockContext({
    options,
    skills: [
      { id: "git-workflow", content: "# Skill: git-workflow" },
      { id: "git-safe", content: "# Skill: git-safe" },
    ],
  });
}

function shell(command: string) {
  return { tool: "shell", sessionID: "s1", input: { command } };
}

describe("git plugin", () => {
  beforeEach(() => {
    resetSessionStore();
    resetPluginOptions();
    resetDiagnostics();
  });

  it("adds a persistent reminder to use git-workflow", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [] } });

    expect(mock.instructions.get("plugin.git.policy")).toMatch(/git-workflow/);
    expect(mock.instructions.get("plugin.git.policy")).toMatch(/git-safe/);
  });

  it("allows read-only commands without a skill", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(runToolBefore(mock, shell("git status"))).resolves.toBeUndefined();
  });

  it("requires git-workflow for a commit", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(runToolBefore(mock, shell('git commit -m "feat: x"'))).rejects.toThrow(
      /git-workflow/,
    );

    markSkillLoaded("s1", "git-workflow");
    await expect(runToolBefore(mock, shell('git commit -m "feat: x"'))).resolves.toBeUndefined();
  });

  it("requires git-workflow for a bare stash", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(runToolBefore(mock, shell("git stash"))).rejects.toThrow(/git-workflow/);

    markSkillLoaded("s1", "git-workflow");
    await expect(runToolBefore(mock, shell("git stash"))).resolves.toBeUndefined();
  });

  it("requires git-safe for a destructive command", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "git-workflow");

    await expect(runToolBefore(mock, shell("git reset --hard"))).rejects.toThrow(/git-safe/);

    markSkillLoaded("s1", "git-safe");
    await expect(runToolBefore(mock, shell("git reset --hard"))).resolves.toBeUndefined();
  });

  it("gates mutating GitHub commands but not reads", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(runToolBefore(mock, shell("gh pr view 1"))).resolves.toBeUndefined();
    await expect(runToolBefore(mock, shell("gh pr create --title x"))).rejects.toThrow(
      /git-workflow/,
    );
  });

  it("can require git-workflow for read-only commands", async () => {
    const mock = createMock({ requireForReadOnly: true });
    await plugin.setup(mock.ctx);

    await expect(runToolBefore(mock, shell("git status"))).rejects.toThrow(/git-workflow/);
  });

  it("ignores non-git shell commands", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(runToolBefore(mock, shell("pnpm typecheck"))).resolves.toBeUndefined();
  });

  it("does not include raw command arguments in gate errors", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    let error: Error | undefined;
    try {
      await runToolBefore(mock, shell("git clone https://user:secret-token@example.com/repo.git"));
    } catch (caught) {
      error = caught as Error;
    }

    expect(error?.message).toContain("git clone");
    expect(error?.message).not.toContain("secret-token");
  });

  it("does not leak a credential URL used as the subcommand", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    let error: Error | undefined;
    try {
      await runToolBefore(mock, shell("git https://user:secret-token@example.com/repo.git"));
    } catch (caught) {
      error = caught as Error;
    }

    expect(error?.message).toContain("git <redacted>");
    expect(error?.message).not.toContain("secret-token");
    expect(error?.message).not.toContain("example.com");
  });

  it("writes the reminder once for concurrent prompt and context hooks", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);
    const entry = mock.ctx.session.instructions.entry;
    const originalPut = entry.put;
    let attempts = 0;
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    Object.assign(entry, {
      put: async (input: never) => {
        attempts += 1;
        await gate;
        return originalPut(input);
      },
    });

    const promptRun = runPromptHook(mock, { sessionID: "s1", prompt: { skills: [] } });
    const contextRun = runContextHook(mock, { sessionID: "s1", system: [] });
    expect(attempts).toBe(1);
    release?.();
    await Promise.all([promptRun, contextRun]);

    expect(attempts).toBe(1);
    expect(hasSessionFlag("s1", "git.reminded")).toBe(true);
  });

  it("registers normalized options", async () => {
    const mock = createMock({
      requireForReadOnly: "yes",
      requireSafeGitForDestructive: false,
      remind: "no",
    });
    await plugin.setup(mock.ctx);

    expect(getPluginOptions("raulmoracode.git", locationScope(mock.ctx))).toEqual({
      requireForReadOnly: false,
      requireSafeGitForDestructive: false,
      remind: true,
    });
  });

  it("retries the reminder after an advisory storage failure", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);
    const entry = mock.ctx.session.instructions.entry;
    const originalPut = entry.put;
    let attempts = 0;
    Object.assign(entry, {
      put: async (input: never) => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error("advisory storage unavailable");
        }
        return originalPut(input);
      },
    });

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [] } });
    expect(hasSessionFlag("s1", "git.reminded")).toBe(false);
    expect(getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message)).toContain(
      "Could not store the git reminder instruction; will retry: advisory storage unavailable",
    );

    await runContextHook(mock, { sessionID: "s1", system: [] });
    expect(attempts).toBe(2);
    expect(hasSessionFlag("s1", "git.reminded")).toBe(true);
  });

  it("records diagnostics for discarded option values", async () => {
    const mock = createMock({
      requireForReadOnly: "yes",
      requireSafeGitForDestructive: "no",
      remind: 1,
    });
    await plugin.setup(mock.ctx);

    const messages = getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message);
    expect(messages).toHaveLength(3);
    expect(messages.join("\n")).toMatch(/requireForReadOnly/);
    expect(messages.join("\n")).toMatch(/requireSafeGitForDestructive/);
    expect(messages.join("\n")).toMatch(/remind/);
  });

  it("suppresses the reminder when remind is false", async () => {
    const mock = createMock({ remind: false });
    await plugin.setup(mock.ctx);

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [] } });
    await runContextHook(mock, { sessionID: "s1", system: [] });

    expect(mock.instructions.get("plugin.git.policy")).toBeUndefined();
    expect(hasSessionFlag("s1", "git.reminded")).toBe(false);
  });

  it("allows destructive commands with only git-workflow when git-safe is not required", async () => {
    const mock = createMock({ requireSafeGitForDestructive: false });
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "git-workflow");

    await expect(runToolBefore(mock, shell("git reset --hard"))).resolves.toBeUndefined();
  });

  it("ignores malformed prompt and context events without throwing", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(runPromptHook(mock, null)).resolves.toBeUndefined();
    await expect(runPromptHook(mock, undefined)).resolves.toBeUndefined();
    await expect(runPromptHook(mock, "not-an-event")).resolves.toBeUndefined();
    await expect(runPromptHook(mock, { sessionID: "s1" })).resolves.toBeUndefined();
    await expect(
      runPromptHook(mock, { sessionID: "", prompt: { skills: [] } }),
    ).resolves.toBeUndefined();
    await expect(
      runPromptHook(mock, { sessionID: 42, prompt: { skills: [] } }),
    ).resolves.toBeUndefined();
    await expect(runPromptHook(mock, { sessionID: "s1", prompt: null })).resolves.toBeUndefined();
    await expect(runContextHook(mock, null)).resolves.toBeUndefined();
    await expect(runContextHook(mock, { sessionID: "" })).resolves.toBeUndefined();
    await expect(runContextHook(mock, { sessionID: 42 })).resolves.toBeUndefined();
    expect(mock.instructions.get("plugin.git.policy")).toBeUndefined();
  });
});
