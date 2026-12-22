import {
  getDiagnostics,
  locationScope,
  resetDiagnostics,
  resetPluginOptions,
} from "@raulmoracode/opencode-core";
import {
  createMockContext,
  runPromptHook,
  runToolAfter,
} from "@raulmoracode/opencode-core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
    resetDiagnostics();
  });

  afterEach(() => {
    vi.useRealTimers();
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
    expect(mock.messages[0]).toContain("Errors by tool:\n- none");
  });

  it("summarizes retained tool errors by tool", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    for (const tool of ["bash", "edit", "bash", "read"]) {
      await runToolAfter(mock, {
        tool,
        sessionID: "s1",
        status: "error",
        input: {},
        error: { message: "boom" },
      });
    }

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[0]).toContain(
      "Errors by tool:\n- bash: 2\n- edit: 1\n- read: 1\nRecent errors:",
    );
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

  it("trims the event log when it is loaded from storage", async () => {
    const now = Date.now();
    const storage = new Map<string, unknown>([
      [
        "events",
        [
          {
            at: now - 40 * 24 * 60 * 60 * 1000,
            sessionID: "s1",
            type: "skill",
            skill: "old",
          },
          { at: now, sessionID: "s1", type: "skill", skill: "new" },
        ],
      ],
    ]);
    const mock = createMockContext({ options: { maxEvents: 1 }, storage });
    await plugin.setup(mock.ctx);

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[0]).toContain("1 event(s)");
    expect(mock.messages[0]).toContain("new");
    expect(mock.messages[0]).not.toContain("old");
  });

  it("does not lose events when a cold load overlaps with a report", async () => {
    let resolveLoad: (value: unknown) => void = () => {};
    const loadPromise = new Promise<unknown>((resolve) => {
      resolveLoad = resolve;
    });
    let signalGet: () => void = () => {};
    const getCalled = new Promise<void>((resolve) => {
      signalGet = resolve;
    });
    let getCalls = 0;
    let setCalls = 0;
    let persisted: unknown = [];
    const mock = createMock();
    Object.assign(mock.ctx.storage, {
      get: async () => {
        getCalls += 1;
        signalGet();
        return loadPromise;
      },
      set: async (_key: string, value: unknown) => {
        setCalls += 1;
        persisted = value;
      },
    });
    await plugin.setup(mock.ctx);

    const recordPromise = runPromptHook(mock, {
      sessionID: "s1",
      prompt: { skills: [{ id: "code" }] },
    });
    const command = mock.commands.get("usage");
    const reportPromise = command?.execute({ sessionID: "s1" });
    await getCalled;
    resolveLoad([]);
    await Promise.all([recordPromise, reportPromise]);

    expect(getCalls).toBe(1);
    expect(setCalls).toBe(1);
    expect(mock.messages[mock.messages.length - 1]).toContain("code: 1");
    expect(JSON.stringify(persisted)).toContain("code");
  });

  it("redacts credentials and tokens from recorded tool errors", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runToolAfter(mock, {
      tool: "bash",
      sessionID: "s1",
      status: "error",
      input: {},
      error: {
        message:
          "clone https://user:secret@example.com/repo failed with ghp_abcdefghijklmnopqrstuvwxyz123456",
      },
    });

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[0]).not.toContain("secret");
    expect(mock.messages[0]).not.toContain("ghp_");
    expect(mock.messages[0]).toContain("[redacted]");
  });

  it("redacts underscore-prefixed keys and Basic authorization values", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runToolAfter(mock, {
      tool: "bash",
      sessionID: "s1",
      status: "error",
      input: {},
      error: {
        message:
          "access_token=secret-access client_secret=secret-client refresh_token=secret-refresh Authorization: Basic dXNlcjpzZWNyZXQ=",
      },
    });

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    const message = mock.messages[0] ?? "";
    expect(message).not.toContain("secret-access");
    expect(message).not.toContain("secret-client");
    expect(message).not.toContain("secret-refresh");
    expect(message).not.toContain("dXNlcjpzZWNyZXQ=");
    expect(message).toContain("[redacted]");
  });

  it("handles tool error events without a message", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(
      runToolAfter(mock, {
        tool: "bash",
        sessionID: "s1",
        status: "error",
        input: {},
      }),
    ).resolves.toBeUndefined();

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[0]).toContain("Tool failed");
  });

  it("ignores non-integer limits", async () => {
    const mock = createMock({ maxEvents: 1.5 });
    await plugin.setup(mock.ctx);

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [{ id: "code" }] } });
    await runPromptHook(mock, {
      sessionID: "s1",
      prompt: { skills: [{ id: "git-workflow" }] },
    });

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[0]).toContain("2 event(s)");
    expect(getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message)).toContain(
      'Discarded invalid option "maxEvents" (expected a positive integer); using 1000.',
    );
  });

  it("redacts new credential patterns from recorded tool errors", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runToolAfter(mock, {
      tool: "bash",
      sessionID: "s1",
      status: "error",
      input: {},
      error: {
        message:
          "_token=fake-underscore AWS_SECRET_ACCESS_KEY=fake-aws-secret SECRET_KEY=fake-secret-key PRIVATE_KEY=fake-private-key AKIAFAKEKEY000000000",
      },
    });

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    const message = mock.messages[0] ?? "";
    expect(message).not.toContain("fake-underscore");
    expect(message).not.toContain("fake-aws-secret");
    expect(message).not.toContain("fake-secret-key");
    expect(message).not.toContain("fake-private-key");
    expect(message).not.toContain("AKIAFAKEKEY000000000");
    expect(message).toContain("[redacted]");
  });

  it("reports discarded option values and read failures as diagnostics", async () => {
    const mock = createMock({ enabled: "no", retentionDays: 0, maxEvents: -1 });
    let setCalls = 0;
    Object.assign(mock.ctx.storage, {
      get: async () => {
        throw new Error("read failed");
      },
      set: async () => {
        setCalls += 1;
        throw new Error("write failed");
      },
    });
    await plugin.setup(mock.ctx);

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [{ id: "code" }] } });
    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });

    const messages = getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message);
    expect(messages).toContain(
      'Discarded invalid option "enabled" (expected a boolean); using true.',
    );
    expect(messages).toContain(
      'Discarded invalid option "retentionDays" (expected a positive integer); using 30.',
    );
    expect(messages).toContain(
      'Discarded invalid option "maxEvents" (expected a positive integer); using 1000.',
    );
    expect(messages).toContain("Usage storage read failed: read failed");
    expect(messages).not.toContain(
      "Usage storage write failed; event was not recorded: write failed",
    );
    expect(setCalls).toBe(0);
    expect(mock.messages[mock.messages.length - 1]).toContain("could not be read");
  });

  it("does not write a truncated log after a storage read failure", async () => {
    const existing = {
      at: Date.now(),
      sessionID: "s1",
      type: "skill",
      skill: "existing",
      source: "tool",
    };
    const mock = createMock();
    let failGet = true;
    let setCalls = 0;
    let persisted: unknown;
    Object.assign(mock.ctx.storage, {
      get: async () => {
        if (failGet) {
          failGet = false;
          throw new Error("read failed");
        }
        return [existing];
      },
      set: async (_key: string, value: unknown) => {
        setCalls += 1;
        persisted = value;
      },
    });
    await plugin.setup(mock.ctx);

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [{ id: "code" }] } });
    expect(setCalls).toBe(0);

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [{ id: "code" }] } });
    expect(setCalls).toBe(1);
    expect(JSON.stringify(persisted)).toContain("existing");
    expect(JSON.stringify(persisted)).toContain("code");
  });

  it("applies retention when reporting from cache", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const storage = new Map<string, unknown>([
      [
        "events",
        [
          {
            at: Date.now(),
            sessionID: "s1",
            type: "skill",
            skill: "code",
            source: "prompt",
          },
        ],
      ],
    ]);
    const mock = createMockContext({ options: { retentionDays: 1 }, storage });
    await plugin.setup(mock.ctx);

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[0]).toContain("1 event(s)");

    vi.setSystemTime(new Date("2026-01-03T00:00:00Z"));
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[mock.messages.length - 1]).toContain("No usage recorded yet.");
  });

  it("retries recording a skill after a storage failure", async () => {
    const mock = createMock();
    let setCalls = 0;
    let failNext = true;
    Object.assign(mock.ctx.storage, {
      set: async (key: string, value: unknown) => {
        setCalls += 1;
        if (failNext) {
          failNext = false;
          throw new Error("disk full");
        }
        mock.storage.set(key, value);
      },
    });
    await plugin.setup(mock.ctx);

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [{ id: "code" }] } });
    expect(mock.storage.has("events")).toBe(false);
    expect(getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message)).toContain(
      "Usage storage write failed; event was not recorded: disk full",
    );

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [{ id: "code" }] } });
    expect(setCalls).toBe(2);
    expect(mock.storage.has("events")).toBe(true);

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[0]).toContain("code: 1");
  });

  it("retries a concurrent skill event when the first write fails", async () => {
    const mock = createMock();
    let setCalls = 0;
    let failNext = true;
    Object.assign(mock.ctx.storage, {
      set: async (key: string, value: unknown) => {
        setCalls += 1;
        if (failNext) {
          failNext = false;
          throw new Error("disk full");
        }
        mock.storage.set(key, value);
      },
    });
    await plugin.setup(mock.ctx);

    await Promise.all([
      runPromptHook(mock, { sessionID: "s1", prompt: { skills: [{ id: "code" }] } }),
      runPromptHook(mock, { sessionID: "s1", prompt: { skills: [{ id: "code" }] } }),
    ]);

    expect(setCalls).toBe(2);
    expect(JSON.stringify(mock.storage.get("events"))).toContain("code");

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[0]).toContain("code: 1");
  });

  it("ignores malformed prompt events without rejecting", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(runPromptHook(mock, null)).resolves.toBeUndefined();
    await expect(runPromptHook(mock, { sessionID: "s1" })).resolves.toBeUndefined();
    await expect(runPromptHook(mock, { sessionID: "s1", prompt: null })).resolves.toBeUndefined();
    await expect(
      runPromptHook(mock, { sessionID: "s1", prompt: { skills: "code" } }),
    ).resolves.toBeUndefined();
    await expect(
      runPromptHook(mock, {
        sessionID: "s1",
        prompt: { skills: [null, 42, { id: 7 }, { id: "code" }] },
      }),
    ).resolves.toBeUndefined();

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    expect(mock.messages[mock.messages.length - 1]).toContain("- code: 1");
  });

  it("ignores malformed tool events without rejecting", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await expect(runToolAfter(mock, null)).resolves.toBeUndefined();
    await expect(runToolAfter(mock, {})).resolves.toBeUndefined();
    await expect(runToolAfter(mock, { tool: "bash", status: "error" })).resolves.toBeUndefined();
    await expect(
      runToolAfter(mock, {
        tool: "bash",
        sessionID: null,
        status: "error",
        error: { message: "boom" },
      }),
    ).resolves.toBeUndefined();
    await expect(
      runToolAfter(mock, {
        tool: "skill",
        sessionID: "s1",
        status: "completed",
        input: null,
      }),
    ).resolves.toBeUndefined();
    expect(mock.storage.size).toBe(0);
  });

  it("records nothing when disabled", async () => {
    const mock = createMock({ enabled: false });
    await plugin.setup(mock.ctx);

    await runPromptHook(mock, { sessionID: "s1", prompt: { skills: [{ id: "code" }] } });
    await runToolAfter(mock, {
      tool: "skill",
      sessionID: "s1",
      status: "completed",
      input: { id: "code" },
    });
    await runToolAfter(mock, {
      tool: "bash",
      sessionID: "s1",
      status: "error",
      input: {},
      error: { message: "boom" },
    });

    expect(mock.storage.size).toBe(0);
  });

  it("ignores malformed stored events when building the report", async () => {
    const now = Date.now();
    const storage = new Map<string, unknown>([
      [
        "events",
        [
          null,
          42,
          "bad",
          { at: now, sessionID: "s1", type: "skill" },
          { at: now, sessionID: "s1", type: "skill", skill: 42 },
          { at: Number.NaN, sessionID: "s1", type: "skill", skill: "bad-nan" },
          {
            at: Number.POSITIVE_INFINITY,
            sessionID: "s1",
            type: "error",
            tool: "bash",
            message: "bad-infinite",
          },
          {
            at: 1e300,
            sessionID: "s1",
            type: "error",
            tool: "bash",
            message: "bad-date",
          },
          { at: now, sessionID: "", type: "skill", skill: "bad-session" },
          { at: now, sessionID: "s1", type: "skill", skill: "bad-tool", tool: 42 },
          { at: now, sessionID: "s1", type: "skill", skill: "bad-source", source: "other" },
          { at: now, sessionID: "s1", type: "error", tool: "bash", message: 42 },
          { at: now, sessionID: "s1", type: "other" },
          { at: now, sessionID: "s1", type: "skill", skill: "code", source: "prompt" },
        ],
      ],
    ]);
    const mock = createMockContext({ storage });
    const report = await runUsage(mock);

    expect(report).toContain("Usage: 1 event(s) in the local log.");
    expect(report).toContain("- code: 1");
    expect(report).not.toContain("bad-");
  });

  it("truncates error messages to 200 characters", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runToolAfter(mock, {
      tool: "bash",
      sessionID: "s1",
      status: "error",
      input: {},
      error: { message: "x".repeat(250) },
    });

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    const report = mock.messages[0] ?? "";
    expect(report).toContain("x".repeat(200));
    expect(report).not.toContain("x".repeat(201));
  });

  it("keeps only the five most recent errors in the report", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    for (let index = 1; index <= 6; index += 1) {
      await runToolAfter(mock, {
        tool: "bash",
        sessionID: "s1",
        status: "error",
        input: {},
        error: { message: `failure-${index}` },
      });
    }

    const command = mock.commands.get("usage");
    await command?.execute({ sessionID: "s1" });
    const report = mock.messages[0] ?? "";
    expect(report).toContain("Errors by tool:\n- bash: 6");
    expect(report).toContain("failure-2");
    expect(report).toContain("failure-6");
    expect(report).not.toContain("failure-1");
  });
});
