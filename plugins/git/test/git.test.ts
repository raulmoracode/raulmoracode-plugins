import {
  markSkillLoaded,
  resetPluginOptions,
  resetSessionStore,
} from "@raulmoracode/opencode-core";
import {
  createMockContext,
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
      { id: "safe-git", content: "# Skill: safe-git" },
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
  });

  it("adds a persistent reminder to use git-workflow", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [] } });

    expect(mock.instructions.get("plugin.git.policy")).toMatch(/git-workflow/);
    expect(mock.instructions.get("plugin.git.policy")).toMatch(/safe-git/);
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

  it("requires safe-git for a destructive command", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "git-workflow");

    await expect(runToolBefore(mock, shell("git reset --hard"))).rejects.toThrow(/safe-git/);

    markSkillLoaded("s1", "safe-git");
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
});
