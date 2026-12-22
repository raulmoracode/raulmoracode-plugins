import { spawnSync } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { devNull } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fileExists, parsePluginToml } from "./check-manifests.mjs";

const DEFAULT_TIMEOUT_MS = 30000;
const SUPPORTED_CONTRACT = "1.22";
const MACOS_APP_BINARY = "/Applications/OpenCode.app/Contents/MacOS/OpenCode";

function isNotFound(error) {
  return error instanceof Error && (error.code === "ENOENT" || error.code === "ENOTDIR");
}

export function isExecutableFile(path) {
  try {
    if (!statSync(path).isFile()) {
      return false;
    }
    accessSync(path, constants.X_OK);
    return true;
  } catch (error) {
    if (isNotFound(error) || (error instanceof Error && error.code === "EACCES")) {
      return false;
    }
    throw error;
  }
}

export function findDesktopBinary({
  env = process.env,
  platform = process.platform,
  isExecutable = isExecutableFile,
} = {}) {
  const override = env.OPENCODE_DESKTOP_BIN?.trim();
  if (override) {
    return isExecutable(override) ? override : null;
  }
  if (platform === "darwin" && isExecutable(MACOS_APP_BINARY)) {
    return MACOS_APP_BINARY;
  }
  const binaryName = platform === "win32" ? "opencode-desktop.exe" : "opencode-desktop";
  const separator = platform === "win32" ? ";" : ":";
  for (const directory of (env.PATH ?? "").split(separator)) {
    if (directory === "") {
      continue;
    }
    const candidate = join(directory, binaryName);
    if (isExecutable(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function resolveTimeoutMs(env = process.env) {
  const raw = env.OPENCODE_DESKTOP_TIMEOUT_MS;
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_TIMEOUT_MS;
  }
  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(
      `OPENCODE_DESKTOP_TIMEOUT_MS must be a positive integer number of milliseconds (found ${JSON.stringify(raw)})`,
    );
  }
  return value;
}

export async function discoverGuiPlugins(pluginsDir) {
  const entries = await readdir(pluginsDir, { withFileTypes: true });
  const plugins = [];
  for (const entry of entries
    .filter((item) => item.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const dir = join(pluginsDir, entry.name);
    const tomlPath = join(dir, "plugin.toml");
    if (!(await fileExists(tomlPath))) {
      continue;
    }
    const label = `plugins/${entry.name}/plugin.toml`;
    const toml = parsePluginToml(await readFile(tomlPath, "utf8"));
    for (const key of ["id", "version", "contract"]) {
      if (typeof toml[key] !== "string" || toml[key].trim() === "") {
        throw new Error(`${label}: missing required non-empty string "${key}"`);
      }
    }
    plugins.push({
      dirName: entry.name,
      dir,
      id: toml.id,
      version: toml.version,
      contract: toml.contract,
    });
  }
  return plugins;
}

export function parsePluginIndex(output) {
  const plugins = [];
  const entries = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    const pluginMatch = /^plugin index: plugin: (\S+) (\S+) \(contract ([^,)\s]+)(?:,|\))/.exec(
      line,
    );
    if (pluginMatch) {
      plugins.push({ id: pluginMatch[1], version: pluginMatch[2], contract: pluginMatch[3] });
      continue;
    }
    const entryMatch = /^plugin index: (panel|slot): (\S+)/.exec(line);
    if (entryMatch) {
      entries.push({ kind: entryMatch[1], id: entryMatch[2] });
    }
  }
  return { plugins, entries };
}

function entryBelongsToPlugin(entryId, pluginId) {
  return entryId === pluginId || entryId.startsWith(`${pluginId}.`);
}

export function validatePluginIndex(
  output,
  plugin,
  { supportedContract = SUPPORTED_CONTRACT } = {},
) {
  const { plugins, entries } = parsePluginIndex(output);
  const errors = [];
  const pluginLine = plugins.find((entry) => entry.id === plugin.id) ?? null;
  if (pluginLine === null) {
    errors.push(
      `missing "plugin index: plugin: ${plugin.id} ${plugin.version} (contract ${supportedContract}, ...)" line`,
    );
  } else {
    if (pluginLine.version !== plugin.version) {
      errors.push(
        `plugin line version ${JSON.stringify(pluginLine.version)} does not match plugin.toml version ${JSON.stringify(plugin.version)}`,
      );
    }
    if (pluginLine.contract !== supportedContract) {
      errors.push(
        `plugin line contract ${JSON.stringify(pluginLine.contract)} is not supported (expected ${JSON.stringify(supportedContract)})`,
      );
    }
  }
  const matchingEntries = entries.filter((entry) => entryBelongsToPlugin(entry.id, plugin.id));
  if (matchingEntries.length === 0) {
    errors.push(
      `missing "plugin index: panel:" or "plugin index: slot:" entry for ${JSON.stringify(plugin.id)}`,
    );
  }
  return { errors, pluginLine, entries: matchingEntries };
}

function lastOutputLine(result) {
  const lines = `${result.stderr ?? ""}\n${result.stdout ?? ""}`
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  if (lines.length === 0) {
    return "";
  }
  const line = lines.at(-1);
  return line.length > 200 ? `${line.slice(0, 197)}...` : line;
}

function checkPlugin(binary, plugin, timeoutMs) {
  // `--plugin-index` alone keeps the Desktop app open. An offscreen snapshot at time 0
  // prints the index and exits without opening a window or writing the snapshot.
  const args = ["--plugin-dir", plugin.dir, "--plugin-index", "--snap", devNull, "--at", "0"];
  const result = spawnSync(binary, args, {
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 4 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error) {
    if (result.error.code === "ETIMEDOUT") {
      return {
        errors: [
          `timed out after ${timeoutMs}ms running ${binary} --plugin-dir ${plugin.dir} --plugin-index`,
        ],
      };
    }
    return { errors: [`failed to run ${binary}: ${result.error.message}`] };
  }
  if (result.status !== 0) {
    const status =
      result.status === null ? `signal ${result.signal ?? "unknown"}` : `status ${result.status}`;
    const outputLine = lastOutputLine(result);
    return { errors: [`exited with ${status}${outputLine === "" ? "" : `: ${outputLine}`}`] };
  }
  return validatePluginIndex(`${result.stdout ?? ""}\n${result.stderr ?? ""}`, plugin);
}

async function main() {
  const root = process.cwd();
  const timeoutMs = resolveTimeoutMs(process.env);
  const binary = findDesktopBinary({ env: process.env, platform: process.platform });
  if (binary === null) {
    const override = process.env.OPENCODE_DESKTOP_BIN?.trim();
    if (override) {
      throw new Error(`OPENCODE_DESKTOP_BIN is not an executable file: ${override}`);
    }
    throw new Error(
      `OpenCode Desktop binary not found. Set OPENCODE_DESKTOP_BIN or install OpenCode Desktop (${MACOS_APP_BINARY} or opencode-desktop on PATH).`,
    );
  }

  const plugins = await discoverGuiPlugins(join(root, "plugins"));
  if (plugins.length === 0) {
    console.log("No Desktop GUI plugins to check.");
    return;
  }

  let failed = false;
  for (const plugin of plugins) {
    const result = checkPlugin(binary, plugin, timeoutMs);
    for (const error of result.errors) {
      failed = true;
      console.error(`Desktop check failed: ${plugin.dirName}: ${error}`);
    }
    if (result.errors.length === 0) {
      const entries = result.entries.map((entry) => `${entry.kind} ${entry.id}`).join(", ");
      console.log(
        `Checked ${plugin.dirName}: ${plugin.id} ${plugin.version} (contract ${plugin.contract}; ${entries})`,
      );
    }
  }

  if (failed) {
    process.exit(1);
  }
  console.log(`Checked ${plugins.length} Desktop GUI plugins with ${binary}.`);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    await main();
  } catch (error) {
    console.error(
      `Desktop check failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
}
