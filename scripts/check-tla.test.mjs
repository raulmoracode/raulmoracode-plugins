import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildTlcArgs,
  cacheJarPath,
  ensureJar,
  sha256,
  TLA_DOWNLOAD_URL,
  TLA_SHA256,
  TLA_VERSION,
} from "./check-tla.mjs";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const checkTlaScript = join(scriptsDir, "check-tla.mjs");
const repoRoot = resolve(scriptsDir, "..");

function runCli(env) {
  return spawnSync(process.execPath, [checkTlaScript], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

describe("check-tla helpers", () => {
  it("pins the TLA+ tools version, URL and checksum", () => {
    expect(TLA_VERSION).toBe("1.8.0");
    expect(TLA_DOWNLOAD_URL).toBe(
      "https://github.com/tlaplus/tlaplus/releases/download/v1.8.0/tla2tools.jar",
    );
    expect(TLA_SHA256).toBe("146093074e502bcb04763af8c32bb70d29f7ce7bc1a0f1107b139725385dcf89");
  });

  it("computes SHA-256 hex digests", () => {
    expect(sha256(Buffer.from("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("places the cached jar under node_modules/.cache", () => {
    expect(cacheJarPath("/tmp/example")).toBe(
      join("/tmp/example", "node_modules", ".cache", "tla2tools-v1.8.0.jar"),
    );
  });

  it("builds the TLC arguments for the SkillGate model", () => {
    expect(buildTlcArgs("/tmp/tla2tools.jar")).toEqual([
      "-XX:+UseParallelGC",
      "-cp",
      "/tmp/tla2tools.jar",
      "tlc2.TLC",
      "-config",
      "specs/SkillGate.cfg",
      "specs/SkillGate.tla",
    ]);
  });
});

describe("ensureJar", () => {
  let tempDir;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "check-tla-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("uses TLA2TOOLS_JAR without downloading", async () => {
    const jar = join(tempDir, "custom-tla2tools.jar");
    await writeFile(jar, "custom jar");
    const fetchImpl = () => {
      throw new Error("fetch must not be called");
    };

    const result = await ensureJar({ env: { TLA2TOOLS_JAR: jar }, fetchImpl });
    expect(result).toBe(jar);
  });

  it("rejects a missing TLA2TOOLS_JAR override", async () => {
    const missing = join(tempDir, "missing.jar");
    await expect(ensureJar({ env: { TLA2TOOLS_JAR: missing } })).rejects.toThrow(
      /TLA2TOOLS_JAR.*does not exist/,
    );
  });

  it("reuses a cached jar whose checksum matches", async () => {
    const payload = Buffer.from("verified jar");
    const root = join(tempDir, "repo");
    const jarPath = cacheJarPath(root);
    await mkdir(dirname(jarPath), { recursive: true });
    await writeFile(jarPath, payload);
    const fetchImpl = () => {
      throw new Error("fetch must not be called");
    };

    const result = await ensureJar({
      root,
      env: {},
      fetchImpl,
      expectedSha256: sha256(payload),
    });
    expect(result).toBe(jarPath);
  });

  it("re-downloads and atomically replaces a corrupted cached jar", async () => {
    const root = join(tempDir, "repo");
    const jarPath = cacheJarPath(root);
    await mkdir(dirname(jarPath), { recursive: true });
    await writeFile(jarPath, "corrupted cache");

    const payload = Buffer.from("fresh verified jar");
    const expected = sha256(payload);
    let fetchCalls = 0;
    let requestedUrl;
    const fetchImpl = async (url) => {
      fetchCalls += 1;
      requestedUrl = url;
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => payload,
      };
    };

    const result = await ensureJar({ root, env: {}, fetchImpl, expectedSha256: expected });
    expect(result).toBe(jarPath);
    expect(fetchCalls).toBe(1);
    expect(requestedUrl).toBe(TLA_DOWNLOAD_URL);
    expect(await readFile(jarPath)).toEqual(payload);
    expect(await readdir(dirname(jarPath))).toEqual([`tla2tools-v${TLA_VERSION}.jar`]);
  });

  it("rejects a downloaded jar with the wrong checksum", async () => {
    const root = join(tempDir, "repo");
    const fetchImpl = async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => Buffer.from("wrong bytes"),
    });

    await expect(ensureJar({ root, env: {}, fetchImpl })).rejects.toThrow(
      /failed SHA-256 verification/,
    );
    await expect(readFile(cacheJarPath(root))).rejects.toThrow();
  });
});

describe("check-tla CLI", () => {
  let tempDir;
  let fakeJar;
  let argsFile;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "check-tla-cli-"));
    fakeJar = join(tempDir, "tla2tools.jar");
    argsFile = join(tempDir, "args.txt");
    await writeFile(fakeJar, "fake jar");
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function writeJavaScript(body) {
    const script = join(tempDir, "fake-java");
    await writeFile(script, `#!/bin/sh\n${body}\n`);
    await chmod(script, 0o755);
    return script;
  }

  it("runs TLC with the expected arguments and exits with its status", async () => {
    const fakeJava = await writeJavaScript('printf "%s\\n" "$@" > "$FAKE_JAVA_ARGS_FILE"\nexit 0');

    const result = runCli({
      TLA2TOOLS_JAR: fakeJar,
      JAVA_BIN: fakeJava,
      FAKE_JAVA_ARGS_FILE: argsFile,
    });

    expect(result.status).toBe(0);
    const calledArgs = (await readFile(argsFile, "utf8")).trimEnd().split("\n");
    expect(calledArgs).toEqual([
      "-XX:+UseParallelGC",
      "-cp",
      fakeJar,
      "tlc2.TLC",
      "-config",
      "specs/SkillGate.cfg",
      "specs/SkillGate.tla",
    ]);
  });

  it("propagates a nonzero TLC exit status", async () => {
    const fakeJava = await writeJavaScript("exit 7");

    const result = runCli({ TLA2TOOLS_JAR: fakeJar, JAVA_BIN: fakeJava });
    expect(result.status).toBe(7);
  });

  it("explains how to fix a missing Java executable", () => {
    const missingJava = join(tempDir, "missing-java");

    const result = runCli({ TLA2TOOLS_JAR: fakeJar, JAVA_BIN: missingJava });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`Java executable "${missingJava}" was not found`);
    expect(result.stderr).toContain("JAVA_BIN");
  });

  it("explains how to fix an unexecutable Java executable", async () => {
    const unexecutableJava = join(tempDir, "not-executable-java");
    await writeFile(unexecutableJava, "#!/bin/sh\nexit 0\n");
    await chmod(unexecutableJava, 0o644);

    const result = runCli({ TLA2TOOLS_JAR: fakeJar, JAVA_BIN: unexecutableJava });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`Java executable "${unexecutableJava}" is not executable`);
    expect(result.stderr).toContain("JAVA_BIN");
  });
});
