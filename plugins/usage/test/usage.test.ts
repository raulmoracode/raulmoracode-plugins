import { resetPluginOptions } from "@raulmoracode/opencode-core";
import {
  createMockContext,
  runPromptHook,
  runToolAfter,
} from "@raulmoracode/opencode-core/testing";
import { beforeEach, describe, expect, it } from "vitest";
import plugin from "../src/index";

function createMock(options: Record<string, unknown> = {}) {
  return createMockContext({ options });
}

async function runUsage(mock: ReturnType<typeof createMock>): Promise<string> {
  await plugin.setup(mock.ctx);
  const command = mock.commands.get("usage");
  expect(command).toBeDefined();
  await command?.execute({ sessionID: "s1" });
  return mock.messages[0] ?? "";
}

describe("usage plugin", () => {
  beforeEach(() => {
    resetPluginOptions();
  });

  it("records a skill once across prompt and tool", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [{ id: "code" }] } });
    await runToolAfter(mock, {
      tool: "skill",
      sessionID: "s1",
      status: "completed",
      input: { id: "code" },
    });

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[0]).toContain("- code: 1");
  });

  it("records tool errors", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runToolAfter(mock, {
      tool: "bash",
      sessionID: "s1",
      status: "error",
      input: { command: "false" },
      error: { message: "boom" },
    });

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[0]).toContain("boom");
  });

  it("can be disabled", async () => {
    const mock = createMock({ enabled: false });
    const report = await runUsage(mock);
    expect(report).toContain("disabled");
  });

  it("trims the event log", async () => {
    const mock = createMock({ maxEvents: 1 });
    await plugin.setup(mock.ctx);

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [{ id: "code" }] } });
    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [{ id: "git-workflow" }] } });

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[0]).toContain("1 event(s)");
  });
});
