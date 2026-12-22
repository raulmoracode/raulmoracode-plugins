import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const checkGuiScript = join(scriptsDir, "check-gui.mjs");
const buildScript = join(scriptsDir, "build.mjs");

function runScript(scriptPath, cwd) {
  return spawnSync(process.execPath, [scriptPath], { cwd, encoding: "utf8" });
}

describe("check-gui CLI", () => {
  let tempDir;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "check-gui-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("passes when there are no GUI packages", async () => {
    await mkdir(join(tempDir, "plugins"), { recursive: true });
    const result = runScript(checkGuiScript, tempDir);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("No GUI plugins to check.");
  });

  it("fails when a package declares a GUI export but its entry is missing", async () => {
    const pluginDir = join(tempDir, "plugins", "alpha");
    await mkdir(pluginDir, { recursive: true });
    await writeFile(
      join(pluginDir, "package.json"),
      JSON.stringify({ exports: { "./gui-experimental": "./plugin.toml" } }),
    );

    const result = runScript(checkGuiScript, tempDir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Failed alpha: package exports "./gui-experimental"');
    expect(result.stdout).not.toContain("No GUI plugins to check.");
  });

  it("bundles a valid GUI entry", async () => {
    const pluginDir = join(tempDir, "plugins", "alpha");
    await mkdir(join(pluginDir, "gui"), { recursive: true });
    await writeFile(
      join(pluginDir, "package.json"),
      JSON.stringify({ exports: { "./gui-experimental": "./plugin.toml" } }),
    );
    await writeFile(
      join(pluginDir, "gui", "init.ts"),
      "export default { ready: true } as const;\n",
    );

    const result = runScript(checkGuiScript, tempDir);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Checked alpha -> gui/init.ts");
    expect(result.stderr).toBe("");
  });
});

describe("build CLI", () => {
  let tempDir;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "build-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("fails instead of skipping when a server package is missing src/index.ts", async () => {
    const pluginDir = join(tempDir, "plugins", "alpha");
    await mkdir(pluginDir, { recursive: true });
    await writeFile(
      join(pluginDir, "package.json"),
      JSON.stringify({
        name: "@example/alpha",
        exports: { ".": "./dist/index.js" },
      }),
    );

    const result = runScript(buildScript, tempDir);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      'alpha: package.json exports["."] points at "./dist/index.js" but src/index.ts is missing',
    );
  });

  it("builds a server plugin entry into dist/index.js", async () => {
    const pluginDir = join(tempDir, "plugins", "beta");
    await mkdir(join(pluginDir, "src"), { recursive: true });
    await writeFile(
      join(pluginDir, "package.json"),
      JSON.stringify({
        name: "@example/beta",
        exports: { ".": "./dist/index.js" },
      }),
    );
    await writeFile(join(pluginDir, "src", "index.ts"), "export default { ok: true };\n");

    const result = runScript(buildScript, tempDir);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Built @example/beta ->");
    const built = await readFile(join(pluginDir, "dist", "index.js"), "utf8");
    expect(built).toContain("ok: true");
  });
});
