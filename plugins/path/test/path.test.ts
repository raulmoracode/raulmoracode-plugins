import {
  getDiagnostics,
  getPluginOptions,
  locationScope,
  markSkillLoaded,
  resetDiagnostics,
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

const RULES = [
  { glob: "**/*.kicad_pcb", skill: "kicad" },
  { glob: "web/**", skill: "frontend-engineering" },
];

function createMock(options: Record<string, unknown> = {}) {
  return createMockContext({
    directory: "/repo",
    options: { rules: RULES, ...options },
    skills: [
      { id: "kicad", content: "# Skill: kicad" },
      { id: "frontend-engineering", content: "# Skill: frontend-engineering" },
    ],
  });
}

describe("path plugin", () => {
  beforeEach(() => {
    resetSessionStore();
    resetPluginOptions();
    resetDiagnostics();
  });

  it("warns when a matching file is edited without the skill", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);

    await runToolBefore(mock, {
      tool: "write",
      sessionID: "s1",
      input: { path: "hardware/board.kicad_pcb" },
    });

    expect(mock.instructions.get("plugin.path.warning")).toMatch(/requires the kicad skill/);
  });

  it("blocks in block mode", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, {
        tool: "write",
        sessionID: "s1",
        input: { path: "hardware/board.kicad_pcb" },
      }),
    ).rejects.toThrow(/requires the kicad skill/);
  });

  it("allows the write after the skill is loaded", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);
    markSkillLoaded("s1", "kicad");

    await expect(
      runToolBefore(mock, {
        tool: "edit",
        sessionID: "s1",
        input: { path: "hardware/board.kicad_pcb" },
      }),
    ).resolves.toBeUndefined();
  });

  it("ignores non-matching paths and non-file tools", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, { tool: "write", sessionID: "s1", input: { path: "README.md" } }),
    ).resolves.toBeUndefined();

    await expect(
      runToolBefore(mock, {
        tool: "shell",
        sessionID: "s1",
        input: { command: "kicad-cli pcb render hardware/board.kicad_pcb" },
      }),
    ).resolves.toBeUndefined();
  });

  it("warns instead of trapping on an unknown skill", async () => {
    const mock = createMock({
      mode: "block",
      rules: [{ glob: "**/*.kicad_pcb", skill: "missing-skill" }],
    });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, {
        tool: "write",
        sessionID: "s1",
        input: { path: "board.kicad_pcb" },
      }),
    ).resolves.toBeUndefined();

    expect(mock.instructions.get("plugin.path.warning")).toMatch(/unknown skill missing-skill/);
  });

  it("applies path rules to every file in an apply_patch payload", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);
    const input = {
      input: [
        "*** Begin Patch",
        "*** Update File: hardware/board.kicad_pcb",
        "@@",
        "-old",
        "+new",
        "*** Add File: web/app.ts",
        "+hello",
        "*** End Patch",
      ].join("\n"),
    };

    await expect(
      runToolBefore(mock, { tool: "apply_patch", sessionID: "s1", input }),
    ).rejects.toThrow(/kicad/);

    markSkillLoaded("s1", "kicad");
    await expect(
      runToolBefore(mock, { tool: "apply_patch", sessionID: "s1", input }),
    ).rejects.toThrow(/frontend-engineering/);

    markSkillLoaded("s1", "frontend-engineering");
    await expect(
      runToolBefore(mock, { tool: "apply_patch", sessionID: "s1", input }),
    ).resolves.toBeUndefined();
  });

  it("keeps warnings for every matched rule in one warning instruction", async () => {
    const mock = createMock();
    await plugin.setup(mock.ctx);
    const input = {
      input: [
        "*** Begin Patch",
        "*** Update File: hardware/board.kicad_pcb",
        "@@",
        "-old",
        "+new",
        "*** Add File: web/app.ts",
        "+hello",
        "*** End Patch",
      ].join("\n"),
    };

    await runToolBefore(mock, { tool: "apply_patch", sessionID: "s1", input });

    const warning = mock.instructions.get("plugin.path.warning") ?? "";
    expect(warning).toMatch(/requires the kicad skill/);
    expect(warning).toMatch(/requires the frontend-engineering skill/);
  });

  it("registers invalid rules for doctor instead of dropping them silently", async () => {
    const mock = createMock({
      rules: [
        { glob: "", skill: "kicad" },
        { glob: "web/**", skill: "" },
        "not-a-rule",
        { glob: "ok/**", skill: "kicad" },
      ],
    });
    await plugin.setup(mock.ctx);

    const registered = getPluginOptions<{ rules: unknown[]; invalidRules: string[] }>(
      "raulmoracode.path",
      locationScope(mock.ctx),
    );
    expect(registered?.rules).toEqual([{ glob: "ok/**", skill: "kicad" }]);
    expect(registered?.invalidRules).toHaveLength(3);
  });

  it("fails open when the skill catalog rejects", async () => {
    const mock = createMock({ mode: "block" });
    Object.assign(mock.ctx.skill, {
      list: async () => {
        throw new Error("catalog unavailable");
      },
    });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, {
        tool: "write",
        sessionID: "s1",
        input: { path: "hardware/board.kicad_pcb" },
      }),
    ).resolves.toBeUndefined();

    expect(mock.instructions.get("plugin.path.warning")).toMatch(/unknown skill kicad/);
    expect(getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message)).toContain(
      "Skill catalog request failed; failing open: catalog unavailable",
    );
  });

  it("reports discarded mode options and failed warning writes as diagnostics", async () => {
    const mock = createMock({ mode: "invalid" });
    Object.assign(mock.ctx.session.instructions.entry, {
      put: async () => {
        throw new Error("instruction store unavailable");
      },
    });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, {
        tool: "write",
        sessionID: "s1",
        input: { path: "hardware/board.kicad_pcb" },
      }),
    ).resolves.toBeUndefined();

    const messages = getDiagnostics(locationScope(mock.ctx)).map((entry) => entry.message);
    expect(messages).toContain(
      'Discarded invalid option "mode" (expected "warn" or "block"); using "warn".',
    );
    expect(messages).toContain(
      "Could not store path warning instruction: instruction store unavailable",
    );
  });

  it("applies path rules to apply_patch Delete File and Move to targets", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);
    const input = {
      input: [
        "*** Begin Patch",
        "*** Delete File: hardware/board.kicad_pcb",
        "*** Update File: docs/readme.md",
        "*** Move to: web/app.ts",
        "*** End Patch",
      ].join("\n"),
    };

    await expect(
      runToolBefore(mock, { tool: "apply_patch", sessionID: "s1", input }),
    ).rejects.toThrow(/kicad/);

    markSkillLoaded("s1", "kicad");
    await expect(
      runToolBefore(mock, { tool: "apply_patch", sessionID: "s1", input }),
    ).rejects.toThrow(/frontend-engineering/);

    markSkillLoaded("s1", "frontend-engineering");
    await expect(
      runToolBefore(mock, { tool: "apply_patch", sessionID: "s1", input }),
    ).resolves.toBeUndefined();
  });

  it("resolves relative and absolute paths against the location directory", async () => {
    const mock = createMock({ mode: "block" });
    await plugin.setup(mock.ctx);

    await expect(
      runToolBefore(mock, {
        tool: "write",
        sessionID: "s1",
        input: { path: "/repo/web/app.ts" },
      }),
    ).rejects.toThrow(/frontend-engineering/);

    await expect(
      runToolBefore(mock, {
        tool: "write",
        sessionID: "s1",
        input: { path: "./web/app.ts" },
      }),
    ).rejects.toThrow(/frontend-engineering/);
  });

  it("ignores malformed prompt events without throwing", async () => {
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
  });
});
