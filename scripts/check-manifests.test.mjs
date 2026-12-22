import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  directoryExists,
  fileExists,
  isSemVer,
  parsePluginToml,
  pathExists,
  validateGuiToml,
} from "./check-manifests.mjs";

const scriptPath = join(dirname(fileURLToPath(import.meta.url)), "check-manifests.mjs");
const repoRoot = resolve(dirname(scriptPath), "..");

const LICENSE_TEXT = "MIT License\n\nCopyright (c) 2026 example\n";

async function writeServerPlugin(root, name) {
  const dir = join(root, "plugins", name);
  await mkdir(join(dir, "src"), { recursive: true });
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({
      name: `@example/${name}`,
      version: "0.1.0",
      license: "MIT",
      type: "module",
      exports: { ".": "./dist/index.js" },
      files: ["dist", "LICENSE"],
      scripts: { typecheck: "tsc --project tsconfig.json" },
    }),
  );
  await writeFile(join(dir, "LICENSE"), LICENSE_TEXT);
  await writeFile(join(dir, "src", "index.ts"), "export default {};\n");
}

async function writeConfig(root, names) {
  await mkdir(join(root, ".opencode"), { recursive: true });
  await writeFile(
    join(root, ".opencode", "opencode.json"),
    JSON.stringify({ plugins: names.map((name) => `../plugins/${name}`) }),
  );
}

async function createWorkspace(root, options = {}) {
  const names = options.names ?? ["require", "policy", "path", "doctor"];
  await writeFile(join(root, "LICENSE"), LICENSE_TEXT);
  for (const name of names) {
    await writeServerPlugin(root, name);
  }
  if (!options.skipConfig) {
    await writeConfig(root, options.order ?? names);
  }
}

function runManifestScript(cwd) {
  return spawnSync(process.execPath, [scriptPath], { cwd, encoding: "utf8" });
}

describe("SemVer validation", () => {
  const validVersions = [
    "0.0.0",
    "1.2.3",
    "1.0.0-alpha",
    "1.0.0-alpha.1",
    "1.0.0-0.3.7",
    "1.0.0-x.7.z.92",
    "1.0.0-v1",
    "1.0.0-beta+exp.sha.5114f85",
    "1.0.0+20130313144700",
  ];
  const invalidVersions = [
    "",
    "1.0",
    "v1.0.0",
    "01.0.0",
    "1.0.0-01",
    "1.0.0 ",
    "1.0.0\n",
    "1.0.0\r",
    "1.0.0\r\n",
    "1.0.0\u2028",
    "1.0.0\u2029",
    "1.0.0-v1\n",
  ];

  it.each(validVersions)("accepts %j", (version) => {
    expect(isSemVer(version)).toBe(true);
  });

  it.each(invalidVersions)("rejects %j", (version) => {
    expect(isSemVer(version)).toBe(false);
  });

  it("rejects non-string values", () => {
    expect(isSemVer(undefined)).toBe(false);
    expect(isSemVer(null)).toBe(false);
    expect(isSemVer(100)).toBe(false);
  });
});

describe("plugin.toml parser", () => {
  it("parses strings, escapes, arrays, booleans and comments", () => {
    const source = [
      "# plugin metadata",
      'id = "raulmoracode-test"',
      "name = 'Test Plugin' # trailing comment",
      'version = "0.1.0"',
      'contract = "1.22"',
      'entry = "gui/init.ts"',
      'description = "line\\nwith\\tquote\\"and\\\\slash"',
      'hash = "value # inside string" # outside comment',
      'capabilities = ["process", "net.read",]',
      'os = ["macos"]',
      "enabled = true",
      "disabled = false",
      "",
    ].join("\r\n");

    expect(parsePluginToml(source)).toEqual({
      id: "raulmoracode-test",
      name: "Test Plugin",
      version: "0.1.0",
      contract: "1.22",
      entry: "gui/init.ts",
      description: 'line\nwith\tquote"and\\slash',
      hash: "value # inside string",
      capabilities: ["process", "net.read"],
      os: ["macos"],
      enabled: true,
      disabled: false,
    });
  });

  it("parses empty arrays", () => {
    expect(parsePluginToml("capabilities = [ ]")).toEqual({ capabilities: [] });
  });

  it("rejects tables", () => {
    expect(() => parsePluginToml("[plugin]")).toThrow(/tables are not supported/);
  });

  it("rejects missing separators and invalid keys", () => {
    expect(() => parsePluginToml("id")).toThrow(/expected key = value/);
    expect(() => parsePluginToml('bad key = "value"')).toThrow(/invalid key/);
  });

  it("rejects duplicate keys", () => {
    expect(() => parsePluginToml('id = "one"\nid = "two"')).toThrow(/duplicate key/);
  });

  it("rejects missing, unsupported and unterminated values", () => {
    expect(() => parsePluginToml("id =")).toThrow(/missing value/);
    expect(() => parsePluginToml("version = 1.0.0")).toThrow(/unsupported value/);
    expect(() => parsePluginToml('id = "unterminated')).toThrow(/unterminated string/);
    expect(() => parsePluginToml("id = 'unterminated")).toThrow(/unterminated string/);
    expect(() => parsePluginToml('id = "bad \\q"')).toThrow(/unsupported string escape/);
    expect(() => parsePluginToml('id = "value" trailing')).toThrow(
      /unexpected content after string/,
    );
  });

  it("rejects malformed arrays", () => {
    expect(() => parsePluginToml("capabilities = [1]")).toThrow(
      /arrays in plugin.toml must contain strings/,
    );
    expect(() => parsePluginToml('capabilities = ["a",')).toThrow(/unterminated array/);
    expect(() => parsePluginToml('capabilities = ["a"')).toThrow(/expected "," or "\]" in array/);
    expect(() => parsePluginToml('capabilities = ["a"] trailing')).toThrow(
      /unexpected content after array/,
    );
  });
});

describe("GUI plugin.toml validation", () => {
  const manifest = { version: "0.1.0" };
  const files = ["plugin.toml", "gui", "src/logic.ts"];
  const validToml = {
    id: "raulmoracode-test",
    name: "Test Plugin",
    version: "0.1.0",
    contract: "1.22",
    entry: "gui/init.ts",
    capabilities: ["process"],
  };

  it("accepts a supported contract and the gui/init.ts entry", () => {
    const result = validateGuiToml(validToml, manifest, files, "plugins/test");
    expect(result).toEqual({
      id: "raulmoracode-test",
      entry: "gui/init.ts",
      errors: [],
    });
  });

  it("rejects unsupported contract values", () => {
    const result = validateGuiToml(
      { ...validToml, contract: "1.21" },
      manifest,
      files,
      "plugins/test",
    );
    expect(result.errors).toEqual([
      'plugins/test/plugin.toml: contract "1.21" is not supported (expected "1.22")',
    ]);
  });

  it("requires contract to be present and non-empty", () => {
    const result = validateGuiToml(
      { ...validToml, contract: "  " },
      manifest,
      files,
      "plugins/test",
    );
    expect(result.errors).toContain(
      'plugins/test/plugin.toml: missing required non-empty string "contract"',
    );
  });

  it("rejects an entry other than gui/init.ts", () => {
    const result = validateGuiToml(
      { ...validToml, entry: "gui/other.ts" },
      manifest,
      files,
      "plugins/test",
    );
    expect(result.errors).toEqual([
      'plugins/test/plugin.toml: "entry" must be "gui/init.ts" (found "gui/other.ts")',
    ]);
  });

  it("rejects missing required fields, version mismatch and invalid capability arrays", () => {
    const result = validateGuiToml(
      {
        id: "",
        name: "Test",
        version: "0.2.0",
        contract: "1.22",
        entry: "gui/init.ts",
        capabilities: ["process", ""],
        os: "macos",
      },
      manifest,
      files,
      "plugins/test",
    );
    expect(result.errors).toEqual([
      'plugins/test/plugin.toml: missing required non-empty string "id"',
      'plugins/test/plugin.toml: version "0.2.0" does not match package.json version "0.1.0"',
      'plugins/test/plugin.toml: "capabilities" must be an array of non-empty strings',
      'plugins/test/plugin.toml: "os" must be an array of non-empty strings',
    ]);
  });

  it("requires package.json files to include the entry", () => {
    const result = validateGuiToml(validToml, manifest, ["plugin.toml", "src"], "plugins/test");
    expect(result.errors).toEqual([
      'plugins/test: package.json "files" must include the plugin entry "gui/init.ts"',
    ]);
  });
});

describe("filesystem existence helpers", () => {
  let tempDir;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "check-manifests-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("returns false only when the path is missing", async () => {
    expect(await fileExists(join(tempDir, "missing"))).toBe(false);
    expect(await directoryExists(join(tempDir, "missing"))).toBe(false);
    expect(await pathExists(join(tempDir, "missing"))).toBe(false);
  });

  it("distinguishes files from directories", async () => {
    await writeFile(join(tempDir, "file.txt"), "content");
    expect(await fileExists(join(tempDir, "file.txt"))).toBe(true);
    expect(await directoryExists(join(tempDir, "file.txt"))).toBe(false);
    expect(await fileExists(tempDir)).toBe(false);
    expect(await directoryExists(tempDir)).toBe(true);
    expect(await pathExists(tempDir)).toBe(true);
  });

  it("rethrows filesystem errors other than ENOENT", async () => {
    const filePath = join(tempDir, "file.txt");
    await writeFile(filePath, "content");
    const invalidChild = join(filePath, "child");
    await expect(fileExists(invalidChild)).rejects.toMatchObject({ code: "ENOTDIR" });
    await expect(directoryExists(invalidChild)).rejects.toMatchObject({ code: "ENOTDIR" });
    await expect(pathExists(invalidChild)).rejects.toMatchObject({ code: "ENOTDIR" });
  });
});

describe("check-manifests CLI", () => {
  let tempDir;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "check-manifests-cli-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("passes against the repository workspace", () => {
    const result = runManifestScript(repoRoot);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Checked ");
    expect(result.stdout).toContain("plugin manifests and .opencode/opencode.json.");
  });

  it("passes for a valid minimal workspace", async () => {
    await createWorkspace(tempDir);

    const result = runManifestScript(tempDir);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Checked 4 plugin manifests and .opencode/opencode.json.");
  });

  it("fails when .opencode/opencode.json is missing", async () => {
    await createWorkspace(tempDir, { skipConfig: true });

    const result = runManifestScript(tempDir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      "Manifest check failed: .opencode/opencode.json: missing config file",
    );
  });

  it("fails when a plugin is listed more than once", async () => {
    await createWorkspace(tempDir, {
      order: ["require", "require", "policy", "path", "doctor"],
    });

    const result = runManifestScript(tempDir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('plugin "require" is listed more than once');
  });

  it("fails when plugin ordering constraints are violated", async () => {
    await createWorkspace(tempDir);

    await writeConfig(tempDir, ["policy", "require", "path", "doctor"]);
    const requireFirst = runManifestScript(tempDir);
    expect(requireFirst.status).toBe(1);
    expect(requireFirst.stderr).toContain(
      '"require" must be the first plugin in the "plugins" list',
    );

    await writeConfig(tempDir, ["require", "doctor", "policy", "path"]);
    const doctorOrder = runManifestScript(tempDir);
    expect(doctorOrder.status).toBe(1);
    expect(doctorOrder.stderr).toContain('"doctor" must be listed after "policy" and "path"');
  });

  it("requires every plugin to ship a root-matching LICENSE", async () => {
    await createWorkspace(tempDir);

    await rm(join(tempDir, "plugins", "policy", "LICENSE"));
    const missing = runManifestScript(tempDir);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("plugins/policy: missing LICENSE file");

    await writeFile(join(tempDir, "plugins", "policy", "LICENSE"), LICENSE_TEXT);
    const manifestPath = join(tempDir, "plugins", "policy", "package.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.files = ["dist"];
    await writeFile(manifestPath, JSON.stringify(manifest));
    const uncovered = runManifestScript(tempDir);
    expect(uncovered.status).toBe(1);
    expect(uncovered.stderr).toContain(
      'plugins/policy: package.json "files" must include "LICENSE"',
    );

    manifest.files = ["dist", "LICENSE"];
    await writeFile(manifestPath, JSON.stringify(manifest));
    await writeFile(join(tempDir, "plugins", "policy", "LICENSE"), "different license\n");
    const mismatched = runManifestScript(tempDir);
    expect(mismatched.status).toBe(1);
    expect(mismatched.stderr).toContain(
      "plugins/policy: LICENSE content must match the repository root LICENSE",
    );

    await writeFile(join(tempDir, "plugins", "policy", "LICENSE"), LICENSE_TEXT);
    expect(runManifestScript(tempDir).status).toBe(0);
  });

  it("fails with useful errors when a package manifest is invalid", async () => {
    await createWorkspace(tempDir);

    const manifestPath = join(tempDir, "plugins", "policy", "package.json");
    await writeFile(manifestPath, "{ invalid json");
    const invalidJson = runManifestScript(tempDir);
    expect(invalidJson.status).toBe(1);
    expect(invalidJson.stderr).toContain(
      "Manifest check failed: plugins/policy: invalid package.json",
    );

    await writeFile(manifestPath, JSON.stringify({ name: "@example/policy" }));
    const incomplete = runManifestScript(tempDir);
    expect(incomplete.status).toBe(1);
    expect(incomplete.stderr).toContain(
      'plugins/policy: package.json "version" must be a semantic version',
    );
    expect(incomplete.stderr).toContain('plugins/policy: package.json "exports" must be an object');
  });
});
