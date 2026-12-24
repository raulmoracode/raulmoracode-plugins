import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const TLA_VERSION = "1.8.0";
export const TLA_DOWNLOAD_URL = `https://github.com/tlaplus/tlaplus/releases/download/v${TLA_VERSION}/tla2tools.jar`;
export const TLA_SHA256 = "146093074e502bcb04763af8c32bb70d29f7ce7bc1a0f1107b139725385dcf89";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

export function cacheJarPath(root = repoRoot) {
  return join(root, "node_modules", ".cache", `tla2tools-v${TLA_VERSION}.jar`);
}

export function buildTlcArgs(jarPath) {
  return [
    "-XX:+UseParallelGC",
    "-cp",
    jarPath,
    "tlc2.TLC",
    "-config",
    "specs/SkillGate.cfg",
    "specs/SkillGate.tla",
  ];
}

function isNotFound(error) {
  return error instanceof Error && error.code === "ENOENT";
}

async function assertExistingJar(path) {
  let info;
  try {
    info = await stat(path);
  } catch (error) {
    if (isNotFound(error)) {
      throw new Error(`TLA2TOOLS_JAR points at "${path}", which does not exist.`);
    }
    throw new Error(
      `Cannot read TLA2TOOLS_JAR at "${path}": ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  if (!info.isFile()) {
    throw new Error(`TLA2TOOLS_JAR points at "${path}", which is not a file.`);
  }
}

export async function ensureJar({
  root = repoRoot,
  env = process.env,
  fetchImpl = globalThis.fetch,
  expectedSha256 = TLA_SHA256,
  url = TLA_DOWNLOAD_URL,
} = {}) {
  const override = env.TLA2TOOLS_JAR;
  if (override) {
    const overridePath = resolve(override);
    await assertExistingJar(overridePath);
    return overridePath;
  }

  const jarPath = cacheJarPath(root);
  let cached = null;
  try {
    cached = await readFile(jarPath);
  } catch (error) {
    if (!isNotFound(error)) {
      throw new Error(
        `Cannot read cached TLA+ tools jar at "${jarPath}": ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  }

  if (cached !== null) {
    const actual = sha256(cached);
    if (actual === expectedSha256) {
      return jarPath;
    }
    console.warn(
      `Cached TLA+ tools jar at "${jarPath}" failed SHA-256 verification (expected ${expectedSha256}, got ${actual}); downloading a fresh copy.`,
    );
  }

  if (typeof fetchImpl !== "function") {
    throw new Error(
      `Cannot download TLA+ tools jar from ${url}: no fetch implementation is available. Set TLA2TOOLS_JAR to an existing jar.`,
    );
  }

  let response;
  try {
    response = await fetchImpl(url);
  } catch (error) {
    throw new Error(
      `Failed to download TLA+ tools jar from ${url}: ${error instanceof Error ? error.message : String(error)}. Set TLA2TOOLS_JAR to use an existing jar without downloading.`,
      { cause: error },
    );
  }

  if (!response?.ok) {
    const status = response ? `HTTP ${response.status}` : "no response";
    throw new Error(
      `Failed to download TLA+ tools jar from ${url}: ${status}. Set TLA2TOOLS_JAR to use an existing jar without downloading.`,
    );
  }

  let bytes;
  try {
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    throw new Error(
      `Failed to read TLA+ tools jar downloaded from ${url}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  const actual = sha256(bytes);
  if (actual !== expectedSha256) {
    throw new Error(
      `Downloaded TLA+ tools jar from ${url} failed SHA-256 verification: expected ${expectedSha256}, got ${actual}.`,
    );
  }

  try {
    await mkdir(dirname(jarPath), { recursive: true });
  } catch (error) {
    throw new Error(
      `Cannot create cache directory for TLA+ tools jar at "${dirname(jarPath)}": ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  const tempPath = `${jarPath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(tempPath, bytes);
    await rename(tempPath, jarPath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw new Error(
      `Failed to write TLA+ tools jar cache at "${jarPath}": ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  return jarPath;
}

export function runTlc({
  jarPath,
  javaBin = process.env.JAVA_BIN || "java",
  root = repoRoot,
  stdio = "inherit",
}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(javaBin, buildTlcArgs(jarPath), { cwd: root, stdio });

    child.once("error", (error) => {
      if (error && error.code === "ENOENT") {
        reject(
          new Error(
            `Java executable "${javaBin}" was not found. Install Java 21 or newer and ensure "java" is on PATH, or set JAVA_BIN to a Java executable.`,
          ),
        );
        return;
      }
      if (error && error.code === "EACCES") {
        reject(
          new Error(
            `Java executable "${javaBin}" is not executable. Set JAVA_BIN to an executable Java 21+ binary or fix its permissions.`,
          ),
        );
        return;
      }
      reject(error);
    });

    child.once("exit", (code, signal) => {
      if (signal) {
        reject(new Error(`TLC terminated by signal ${signal}.`));
        return;
      }
      resolvePromise(code ?? 1);
    });
  });
}

export async function main({
  root = repoRoot,
  env = process.env,
  fetchImpl = globalThis.fetch,
  stdio = "inherit",
} = {}) {
  try {
    const jarPath = await ensureJar({ root, env, fetchImpl });
    return await runTlc({ jarPath, javaBin: env.JAVA_BIN || "java", root, stdio });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

const isMain =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  process.exitCode = await main();
}
