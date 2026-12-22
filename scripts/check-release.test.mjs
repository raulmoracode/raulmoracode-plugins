import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isSemVer, parseReleaseArgs, splitReleaseTag } from "./check-release.mjs";

const scriptPath = join(dirname(fileURLToPath(import.meta.url)), "check-release.mjs");
const repoRoot = resolve(dirname(scriptPath), "..");

function runReleaseScript(args) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

describe("release SemVer validation", () => {
  const validVersions = ["0.1.0", "1.2.3", "1.0.0-v1", "1.0.0-beta.1+build.2"];
  const invalidVersions = ["1.0", "v1.0.0", "1.0.0\n", "1.0.0\r\n", "1.0.0 ", "01.2.3"];

  it.each(validVersions)("accepts %j", (version) => {
    expect(isSemVer(version)).toBe(true);
  });

  it.each(invalidVersions)("rejects %j", (version) => {
    expect(isSemVer(version)).toBe(false);
  });
});

describe("release tag splitting", () => {
  it("splits tags whose SemVer prerelease contains -v", () => {
    expect(splitReleaseTag("require-v1.0.0-v1", ["require"])).toEqual({
      ok: true,
      plugin: "require",
      version: "1.0.0-v1",
    });
  });

  it("splits plugin directory names containing -v", () => {
    expect(splitReleaseTag("foo-vbar-v1.2.3", ["foo", "foo-vbar"])).toEqual({
      ok: true,
      plugin: "foo-vbar",
      version: "1.2.3",
    });
  });

  it("extracts an unknown plugin name from a valid tag shape", () => {
    expect(splitReleaseTag("unknown-v1.0.0", ["require"])).toEqual({
      ok: true,
      plugin: "unknown",
      version: "1.0.0",
    });
  });

  it("rejects invalid tag shapes", () => {
    for (const tag of ["require-v1", "require-1.0.0", "require-v1.0.0\n", " "]) {
      const result = splitReleaseTag(tag, ["require"]);
      expect(result.ok).toBe(false);
      expect(result.error).toContain("Invalid release tag");
    }
  });

  it("rejects ambiguous tags", () => {
    const result = splitReleaseTag("foo-v1.0.0-v2.0.0", ["foo", "foo-v1.0.0"]);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("Ambiguous release tag");
  });
});

describe("release argument parsing", () => {
  it("parses tag, --plugin and --print-package forms", () => {
    expect(parseReleaseArgs(["require-v0.1.0"])).toEqual({
      printPackage: false,
      pluginName: null,
      positional: ["require-v0.1.0"],
      errors: [],
    });
    expect(parseReleaseArgs(["--plugin", "require", "--print-package"])).toEqual({
      printPackage: true,
      pluginName: "require",
      positional: [],
      errors: [],
    });
    expect(parseReleaseArgs(["--plugin=require"])).toEqual({
      printPackage: false,
      pluginName: "require",
      positional: [],
      errors: [],
    });
  });

  it("rejects empty tags and empty plugin values", () => {
    expect(parseReleaseArgs([""]).errors).toContain("Release tag must not be empty.");
    expect(parseReleaseArgs(["   "]).errors).toContain("Release tag must not be empty.");
    const emptyPlugin = parseReleaseArgs(["--plugin", "", "--print-package"]);
    expect(emptyPlugin.errors).toContain('Option "--plugin" requires a plugin directory name.');
    expect(emptyPlugin.errors).not.toContain("Release tag must not be empty.");
    expect(parseReleaseArgs(["--plugin="]).errors).toContain(
      'Option "--plugin" requires a plugin directory name.',
    );
  });

  it("rejects missing option values, unknown options and conflicting targets", () => {
    expect(parseReleaseArgs(["--plugin"]).errors).toContain(
      'Option "--plugin" requires a plugin directory name.',
    );
    expect(parseReleaseArgs(["--plugin", "--print-package"]).errors).toContain(
      'Option "--plugin" requires a plugin directory name.',
    );
    expect(parseReleaseArgs(["--unknown"]).errors).toContain('Unknown option "--unknown".');
    expect(parseReleaseArgs(["require-v0.1.0", "--plugin", "require"]).errors).toContain(
      "Use either a release tag or --plugin <name>, not both.",
    );
    expect(parseReleaseArgs(["one-v0.1.0", "two-v0.1.0"]).errors[0]).toContain(
      "Usage: node scripts/check-release.mjs",
    );
    expect(parseReleaseArgs(["--print-package"]).errors).toContain(
      "--print-package requires a release tag or --plugin <name>.",
    );
  });

  it("exits non-zero cleanly for an empty positional tag with --print-package", () => {
    const result = spawnSync(process.execPath, [scriptPath, "", "--print-package"], {
      cwd: repoRoot,
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("Release check failed: Release tag must not be empty.");
    expect(result.stderr).not.toContain("TypeError");
  });
});

describe("check-release CLI", () => {
  it("validates all published packages when no target is provided", () => {
    const result = runReleaseScript([]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("validating all published package versions");
  });

  it("prints the selected package name with --plugin and --print-package", () => {
    const result = runReleaseScript(["--plugin", "require", "--print-package"]);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe("@raulmoracode/opencode-require");
  });

  it("accepts a release tag matching the current require version", async () => {
    const manifest = JSON.parse(
      await readFile(join(repoRoot, "plugins", "require", "package.json"), "utf8"),
    );
    const tag = `require-v${manifest.version}`;
    const result = runReleaseScript([tag]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`Release tag ${tag} matches @raulmoracode/opencode-require`);
  });

  it("rejects a release tag whose version does not match package.json", async () => {
    const manifest = JSON.parse(
      await readFile(join(repoRoot, "plugins", "require", "package.json"), "utf8"),
    );
    const mismatch = manifest.version === "0.0.0" ? "0.0.1" : "0.0.0";
    const result = runReleaseScript([`require-v${mismatch}`]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("does not match release tag");
  });

  it("rejects an unknown plugin name", () => {
    const result = runReleaseScript(["--plugin", "unknown"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('--plugin "unknown" is not a published plugin under plugins/.');
  });
});
