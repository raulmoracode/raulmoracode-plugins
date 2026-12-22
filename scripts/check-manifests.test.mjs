import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  directoryExists,
  fileExists,
  isSemVer,
  parsePluginToml,
  pathExists,
  validateGuiToml,
} from "./check-manifests.mjs";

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
