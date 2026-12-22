import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  discoverGuiPlugins,
  findDesktopBinary,
  parsePluginIndex,
  resolveTimeoutMs,
  validatePluginIndex,
} from "./check-desktop.mjs";

const scriptPath = join(dirname(fileURLToPath(import.meta.url)), "check-desktop.mjs");

function pluginToml({ id, version = "0.1.0", contract = "1.22" }) {
  return [
    `id = "${id}"`,
    'name = "Test Plugin"',
    `version = "${version}"`,
    `contract = "${contract}"`,
    'entry = "gui/init.ts"',
    "",
  ].join("\n");
}

async function writeGuiPlugin(root, dirName, toml) {
  const dir = join(root, "plugins", dirName);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "plugin.toml"), toml);
  return dir;
}

async function writeFakeDesktop(root, body) {
  const fakePath = join(root, "fake-desktop");
  await writeFile(fakePath, `#!/bin/sh\n${body}`);
  await chmod(fakePath, 0o755);
  return fakePath;
}

function runCheck(cwd, env) {
  return spawnSync(process.execPath, [scriptPath], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

describe("findDesktopBinary", () => {
  it("prefers an executable OPENCODE_DESKTOP_BIN override", () => {
    expect(
      findDesktopBinary({
        env: { OPENCODE_DESKTOP_BIN: "/custom/opencode-desktop" },
        platform: "darwin",
        isExecutable: (path) => path === "/custom/opencode-desktop" || path.endsWith("OpenCode"),
      }),
    ).toBe("/custom/opencode-desktop");
  });

  it("does not fall back when an override is set but missing", () => {
    expect(
      findDesktopBinary({
        env: { OPENCODE_DESKTOP_BIN: "/missing/opencode-desktop" },
        platform: "darwin",
        isExecutable: (path) => path !== "/missing/opencode-desktop",
      }),
    ).toBeNull();
  });

  it("uses the macOS app bundle by default", () => {
    expect(
      findDesktopBinary({
        env: {},
        platform: "darwin",
        isExecutable: (path) => path === "/Applications/OpenCode.app/Contents/MacOS/OpenCode",
      }),
    ).toBe("/Applications/OpenCode.app/Contents/MacOS/OpenCode");
  });

  it("falls back to opencode-desktop on PATH", () => {
    expect(
      findDesktopBinary({
        env: { PATH: "/usr/local/bin:/opt/homebrew/bin" },
        platform: "darwin",
        isExecutable: (path) => path === "/opt/homebrew/bin/opencode-desktop",
      }),
    ).toBe("/opt/homebrew/bin/opencode-desktop");
  });

  it("returns null when no binary exists", () => {
    expect(
      findDesktopBinary({
        env: { PATH: "/usr/bin" },
        platform: "linux",
        isExecutable: () => false,
      }),
    ).toBeNull();
  });
});

describe("resolveTimeoutMs", () => {
  it("defaults and accepts a positive integer override", () => {
    expect(resolveTimeoutMs({})).toBe(30000);
    expect(resolveTimeoutMs({ OPENCODE_DESKTOP_TIMEOUT_MS: "5000" })).toBe(5000);
  });

  it("rejects invalid overrides", () => {
    expect(() => resolveTimeoutMs({ OPENCODE_DESKTOP_TIMEOUT_MS: "0" })).toThrow(
      /positive integer number of milliseconds/,
    );
    expect(() => resolveTimeoutMs({ OPENCODE_DESKTOP_TIMEOUT_MS: "fast" })).toThrow(
      /positive integer number of milliseconds/,
    );
  });
});

describe("discoverGuiPlugins", () => {
  let tempDir;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "check-desktop-discover-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("discovers sorted plugins containing plugin.toml", async () => {
    await writeGuiPlugin(tempDir, "beta", pluginToml({ id: "example-beta", version: "0.2.0" }));
    await writeGuiPlugin(tempDir, "alpha", pluginToml({ id: "example-alpha" }));
    const serverDir = join(tempDir, "plugins", "server");
    await mkdir(serverDir, { recursive: true });
    await writeFile(join(serverDir, "package.json"), "{}");

    const plugins = await discoverGuiPlugins(join(tempDir, "plugins"));
    expect(plugins).toEqual([
      {
        dirName: "alpha",
        dir: join(tempDir, "plugins", "alpha"),
        id: "example-alpha",
        version: "0.1.0",
        contract: "1.22",
      },
      {
        dirName: "beta",
        dir: join(tempDir, "plugins", "beta"),
        id: "example-beta",
        version: "0.2.0",
        contract: "1.22",
      },
    ]);
  });

  it("rejects plugin.toml missing required fields", async () => {
    const dir = join(tempDir, "plugins", "broken");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "plugin.toml"), 'name = "Broken"\nversion = "0.1.0"\n');

    await expect(discoverGuiPlugins(join(tempDir, "plugins"))).rejects.toThrow(
      'plugins/broken/plugin.toml: missing required non-empty string "id"',
    );
  });
});

describe("plugin index parsing and validation", () => {
  const output = [
    "noise line",
    "plugin index: plugin: raulmoracode-sidebar 0.1.0 (contract 1.22, Dev, On) from /repo/plugins/desktop-sidebar",
    "plugin index: panel: raulmoracode-sidebar.main Sidebar, no launcher",
    "plugin index: plugin: raulmoracode-issues 0.1.0 (contract 1.22, Dev, On) from /repo/plugins/issues",
    "plugin index: slot: raulmoracode-issues.issues session.panel.end (order 49)",
  ].join("\n");

  it("parses plugin, panel and slot lines while ignoring logs", () => {
    expect(parsePluginIndex(output)).toEqual({
      plugins: [
        { id: "raulmoracode-sidebar", version: "0.1.0", contract: "1.22" },
        { id: "raulmoracode-issues", version: "0.1.0", contract: "1.22" },
      ],
      entries: [
        { kind: "panel", id: "raulmoracode-sidebar.main" },
        { kind: "slot", id: "raulmoracode-issues.issues" },
      ],
    });
  });

  it("accepts a matching plugin line with a panel or slot entry", () => {
    const panelResult = validatePluginIndex(output, {
      id: "raulmoracode-sidebar",
      version: "0.1.0",
    });
    expect(panelResult.errors).toEqual([]);
    expect(panelResult.entries).toEqual([{ kind: "panel", id: "raulmoracode-sidebar.main" }]);

    const slotResult = validatePluginIndex(output, {
      id: "raulmoracode-issues",
      version: "0.1.0",
    });
    expect(slotResult.errors).toEqual([]);
    expect(slotResult.entries).toEqual([{ kind: "slot", id: "raulmoracode-issues.issues" }]);
  });

  it("rejects missing plugin lines and mismatched versions or contracts", () => {
    const missingPlugin = validatePluginIndex(
      "plugin index: panel: raulmoracode-links.links session.panel.end (order 40)\n",
      { id: "raulmoracode-links", version: "0.1.0" },
    );
    expect(missingPlugin.errors).toEqual([
      'missing "plugin index: plugin: raulmoracode-links 0.1.0 (contract 1.22, ...)" line',
    ]);

    const wrongVersion = validatePluginIndex(
      [
        "plugin index: plugin: raulmoracode-links 0.2.0 (contract 1.22, Dev, On) from /repo/plugins/links",
        "plugin index: slot: raulmoracode-links.links session.panel.end (order 40)",
      ].join("\n"),
      { id: "raulmoracode-links", version: "0.1.0" },
    );
    expect(wrongVersion.errors).toEqual([
      'plugin line version "0.2.0" does not match plugin.toml version "0.1.0"',
    ]);

    const wrongContract = validatePluginIndex(
      [
        "plugin index: plugin: raulmoracode-links 0.1.0 (contract 1.21, Dev, On) from /repo/plugins/links",
        "plugin index: slot: raulmoracode-links.links session.panel.end (order 40)",
      ].join("\n"),
      { id: "raulmoracode-links", version: "0.1.0" },
    );
    expect(wrongContract.errors).toEqual([
      'plugin line contract "1.21" is not supported (expected "1.22")',
    ]);
  });

  it("rejects a plugin line with only another plugin's entries", () => {
    const result = validatePluginIndex(
      [
        "plugin index: plugin: raulmoracode-links 0.1.0 (contract 1.22, Dev, On) from /repo/plugins/links",
        "plugin index: panel: raulmoracode-sidebar.main Sidebar, no launcher",
      ].join("\n"),
      { id: "raulmoracode-links", version: "0.1.0" },
    );
    expect(result.errors).toEqual([
      'missing "plugin index: panel:" or "plugin index: slot:" entry for "raulmoracode-links"',
    ]);
  });
});

describe("check-desktop CLI", () => {
  let tempDir;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "check-desktop-cli-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("passes for plugins that report a plugin line and a panel or slot entry", async () => {
    await writeGuiPlugin(tempDir, "alpha", pluginToml({ id: "example-alpha" }));
    await writeGuiPlugin(tempDir, "beta", pluginToml({ id: "example-beta", version: "0.2.0" }));
    const fakeBinary = await writeFakeDesktop(
      tempDir,
      [
        'if [ "$1" != "--plugin-dir" ] || [ "$3" != "--plugin-index" ]; then',
        '  echo "unexpected args: $*" >&2',
        "  exit 9",
        "fi",
        'case "$2" in',
        "  */alpha)",
        "    printf '%s\\n' \\",
        "      'plugin index: plugin: example-alpha 0.1.0 (contract 1.22, Dev, On) from /fixture/plugins/alpha' \\",
        "      'plugin index: panel: example-alpha.main Sidebar, no launcher' >&2",
        "    ;;",
        "  */beta)",
        "    printf '%s\\n' \\",
        "      'plugin index: plugin: example-beta 0.2.0 (contract 1.22, Dev, On) from /fixture/plugins/beta' \\",
        "      'plugin index: slot: example-beta.action session.panel.end (order 1)' >&2",
        "    ;;",
        "  *)",
        '    echo "unknown plugin dir: $2" >&2',
        "    exit 8",
        "    ;;",
        "esac",
        "",
      ].join("\n"),
    );

    const result = runCheck(tempDir, { OPENCODE_DESKTOP_BIN: fakeBinary });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      "Checked alpha: example-alpha 0.1.0 (contract 1.22; panel example-alpha.main)",
    );
    expect(result.stdout).toContain(
      "Checked beta: example-beta 0.2.0 (contract 1.22; slot example-beta.action)",
    );
    expect(result.stdout).toContain("Checked 2 Desktop GUI plugins");
    expect(result.stderr).toBe("");
  });

  it("fails when the Desktop app exits nonzero", async () => {
    await writeGuiPlugin(tempDir, "alpha", pluginToml({ id: "example-alpha" }));
    const fakeBinary = await writeFakeDesktop(
      tempDir,
      [
        "echo 'plugin index: plugin: example-alpha 0.1.0 (contract 1.22, Dev, On) from /fixture' >&2",
        "echo 'plugin index: panel: example-alpha.main Sidebar' >&2",
        "echo 'boom' >&2",
        "exit 3",
        "",
      ].join("\n"),
    );

    const result = runCheck(tempDir, { OPENCODE_DESKTOP_BIN: fakeBinary });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Desktop check failed: alpha: exited with status 3: boom");
  });

  it("fails when the plugin line is missing", async () => {
    await writeGuiPlugin(tempDir, "alpha", pluginToml({ id: "example-alpha" }));
    const fakeBinary = await writeFakeDesktop(
      tempDir,
      ["echo 'plugin index: panel: example-alpha.main Sidebar' >&2", "exit 0", ""].join("\n"),
    );

    const result = runCheck(tempDir, { OPENCODE_DESKTOP_BIN: fakeBinary });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'Desktop check failed: alpha: missing "plugin index: plugin: example-alpha 0.1.0 (contract 1.22, ...)" line',
    );
  });

  it("fails clearly when the Desktop binary is missing", async () => {
    await writeGuiPlugin(tempDir, "alpha", pluginToml({ id: "example-alpha" }));
    const missingBinary = join(tempDir, "missing-desktop");

    const result = runCheck(tempDir, { OPENCODE_DESKTOP_BIN: missingBinary });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      `Desktop check failed: OPENCODE_DESKTOP_BIN is not an executable file: ${missingBinary}`,
    );
  });

  it("fails with a timeout when the Desktop app hangs", async () => {
    await writeGuiPlugin(tempDir, "alpha", pluginToml({ id: "example-alpha" }));
    const fakeBinary = await writeFakeDesktop(tempDir, "exec sleep 5\n");

    const result = runCheck(tempDir, {
      OPENCODE_DESKTOP_BIN: fakeBinary,
      OPENCODE_DESKTOP_TIMEOUT_MS: "200",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Desktop check failed: alpha: timed out after 200ms");
  });
});
