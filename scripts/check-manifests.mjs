import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.cwd();
const pluginsDir = join(root, "plugins");
const configPath = join(root, ".opencode", "opencode.json");

const SUPPORTED_CONTRACT = "1.22";
const GUI_ENTRY = "gui/init.ts";

// `$` alone can stop before a trailing line break in some engines, so require absolute end.
const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?$(?![\s\S])/;

export function isSemVer(value) {
  return (
    typeof value === "string" && !/[\r\n\u2028\u2029]/.test(value) && SEMVER_PATTERN.test(value)
  );
}

const errors = [];
const pluginIds = new Map();

function isNotFound(error) {
  return error instanceof Error && error.code === "ENOENT";
}

export async function fileExists(path) {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (isNotFound(error)) {
      return false;
    }
    throw error;
  }
}

export async function directoryExists(path) {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    if (isNotFound(error)) {
      return false;
    }
    throw error;
  }
}

export async function pathExists(path) {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (isNotFound(error)) {
      return false;
    }
    throw error;
  }
}

function describeValue(value) {
  return value === undefined ? "missing" : JSON.stringify(value);
}

function stripTomlComment(line) {
  let quote = null;
  let escaped = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quote === '"') {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === '"') {
        quote = null;
      }
    } else if (quote === "'") {
      if (character === "'") {
        quote = null;
      }
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === "#") {
      return line.slice(0, index);
    }
  }
  return line;
}

function parseStringAt(raw, start, lineNumber) {
  const quote = raw[start];
  if (quote === "'") {
    const end = raw.indexOf("'", start + 1);
    if (end === -1) {
      throw new Error(`line ${lineNumber}: unterminated string`);
    }
    return { value: raw.slice(start + 1, end), next: end + 1 };
  }

  let value = "";
  for (let index = start + 1; index < raw.length; index += 1) {
    const character = raw[index];
    if (character === "\\") {
      index += 1;
      const escaped = raw[index];
      if (escaped === '"' || escaped === "\\") {
        value += escaped;
      } else if (escaped === "n") {
        value += "\n";
      } else if (escaped === "t") {
        value += "\t";
      } else if (escaped === "r") {
        value += "\r";
      } else {
        throw new Error(`line ${lineNumber}: unsupported string escape \\${escaped ?? ""}`);
      }
    } else if (character === '"') {
      return { value, next: index + 1 };
    } else {
      value += character;
    }
  }
  throw new Error(`line ${lineNumber}: unterminated string`);
}

function parseTomlValue(raw, lineNumber) {
  if (raw === "") {
    throw new Error(`line ${lineNumber}: missing value`);
  }
  if (raw.startsWith('"') || raw.startsWith("'")) {
    const { value, next } = parseStringAt(raw, 0, lineNumber);
    if (raw.slice(next).trim() !== "") {
      throw new Error(`line ${lineNumber}: unexpected content after string`);
    }
    return value;
  }
  if (raw.startsWith("[")) {
    const items = [];
    let index = 1;
    const skipWhitespace = () => {
      while (index < raw.length && /\s/.test(raw[index])) {
        index += 1;
      }
    };

    skipWhitespace();
    if (raw[index] === "]") {
      index += 1;
      if (raw.slice(index).trim() !== "") {
        throw new Error(`line ${lineNumber}: unexpected content after array`);
      }
      return items;
    }

    while (index < raw.length) {
      skipWhitespace();
      if (raw[index] !== '"' && raw[index] !== "'") {
        throw new Error(`line ${lineNumber}: arrays in plugin.toml must contain strings`);
      }
      const { value, next } = parseStringAt(raw, index, lineNumber);
      items.push(value);
      index = next;
      skipWhitespace();
      if (raw[index] === ",") {
        index += 1;
        skipWhitespace();
        if (raw[index] === "]") {
          index += 1;
          if (raw.slice(index).trim() !== "") {
            throw new Error(`line ${lineNumber}: unexpected content after array`);
          }
          return items;
        }
        continue;
      }
      if (raw[index] === "]") {
        index += 1;
        if (raw.slice(index).trim() !== "") {
          throw new Error(`line ${lineNumber}: unexpected content after array`);
        }
        return items;
      }
      throw new Error(`line ${lineNumber}: expected "," or "]" in array`);
    }
    throw new Error(`line ${lineNumber}: unterminated array`);
  }
  if (raw === "true") {
    return true;
  }
  if (raw === "false") {
    return false;
  }
  throw new Error(`line ${lineNumber}: unsupported value ${raw}`);
}

export function parsePluginToml(source) {
  const values = {};
  const lines = source.split(/\r?\n/);
  for (const [index, rawLine] of lines.entries()) {
    const lineNumber = index + 1;
    const line = stripTomlComment(rawLine).trim();
    if (line === "") {
      continue;
    }
    if (line.startsWith("[")) {
      throw new Error(`line ${lineNumber}: tables are not supported in plugin.toml`);
    }
    const separator = line.indexOf("=");
    if (separator === -1) {
      throw new Error(`line ${lineNumber}: expected key = value`);
    }
    const key = line.slice(0, separator).trim();
    if (!/^[A-Za-z0-9_-]+$/.test(key)) {
      throw new Error(`line ${lineNumber}: invalid key ${JSON.stringify(key)}`);
    }
    if (Object.hasOwn(values, key)) {
      throw new Error(`line ${lineNumber}: duplicate key ${JSON.stringify(key)}`);
    }
    values[key] = parseTomlValue(line.slice(separator + 1).trim(), lineNumber);
  }
  return values;
}

function normalizeFileEntry(entry) {
  return entry.replace(/^\.\//, "").replace(/\/+$/, "");
}

function filesCoverFile(files, target) {
  return files.some((entry) => {
    if (typeof entry !== "string") {
      return false;
    }
    const normalized = normalizeFileEntry(entry);
    return normalized === "." || normalized === target || target.startsWith(`${normalized}/`);
  });
}

function filesCoverDirectory(files, directory) {
  return files.some((entry) => {
    if (typeof entry !== "string") {
      return false;
    }
    const normalized = normalizeFileEntry(entry);
    return normalized === "." || normalized === directory;
  });
}

function checkRequiredString(targetErrors, toml, key, tomlLabel) {
  const value = toml[key];
  if (typeof value !== "string" || value.trim() === "") {
    targetErrors.push(`${tomlLabel}: missing required non-empty string "${key}"`);
    return null;
  }
  return value;
}

export function validateGuiToml(toml, manifest, files, label, tomlLabel = `${label}/plugin.toml`) {
  const tomlErrors = [];
  const id = checkRequiredString(tomlErrors, toml, "id", tomlLabel);
  checkRequiredString(tomlErrors, toml, "name", tomlLabel);
  const version = checkRequiredString(tomlErrors, toml, "version", tomlLabel);
  const contract = checkRequiredString(tomlErrors, toml, "contract", tomlLabel);
  const entry = checkRequiredString(tomlErrors, toml, "entry", tomlLabel);

  if (version !== null && version !== manifest.version) {
    tomlErrors.push(
      `${tomlLabel}: version ${JSON.stringify(version)} does not match package.json version ${describeValue(manifest.version)}`,
    );
  }
  if (contract !== null && contract !== SUPPORTED_CONTRACT) {
    tomlErrors.push(
      `${tomlLabel}: contract ${JSON.stringify(contract)} is not supported (expected ${JSON.stringify(SUPPORTED_CONTRACT)})`,
    );
  }

  for (const key of ["capabilities", "os"]) {
    if (!Object.hasOwn(toml, key)) {
      continue;
    }
    const value = toml[key];
    if (
      !Array.isArray(value) ||
      value.some((item) => typeof item !== "string" || item.trim() === "")
    ) {
      tomlErrors.push(`${tomlLabel}: "${key}" must be an array of non-empty strings`);
    }
  }

  if (entry !== null) {
    if (entry !== GUI_ENTRY) {
      tomlErrors.push(
        `${tomlLabel}: "entry" must be ${JSON.stringify(GUI_ENTRY)} (found ${JSON.stringify(entry)})`,
      );
    }
    if (!filesCoverFile(files, entry)) {
      tomlErrors.push(
        `${label}: package.json "files" must include the plugin entry ${JSON.stringify(entry)}`,
      );
    }
  }

  return { id, entry, errors: tomlErrors };
}

async function checkGuiPlugin(label, dir, manifest, files) {
  const tomlLabel = `${label}/plugin.toml`;
  const tomlPath = join(dir, "plugin.toml");
  if (!(await fileExists(tomlPath))) {
    errors.push(`${label}: missing plugin.toml`);
    return;
  }

  const tomlSource = await readFile(tomlPath, "utf8");
  let toml;
  try {
    toml = parsePluginToml(tomlSource);
  } catch (error) {
    errors.push(`${tomlLabel}: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }

  const validation = validateGuiToml(toml, manifest, files, label, tomlLabel);
  const { id, entry } = validation;
  errors.push(...validation.errors);

  if (id !== null) {
    const existing = pluginIds.get(id);
    if (existing !== undefined) {
      errors.push(
        `${tomlLabel}: duplicate plugin id ${JSON.stringify(id)} (already used by ${existing})`,
      );
    } else {
      pluginIds.set(id, tomlLabel);
    }
  }

  if (entry !== null) {
    if (isAbsolute(entry) || entry.split("/").includes("..")) {
      errors.push(
        `${tomlLabel}: "entry" must be a relative path inside the package (found ${JSON.stringify(entry)})`,
      );
    } else {
      const entryPath = resolve(dir, entry);
      const relativeEntry = relative(dir, entryPath);
      if (relativeEntry === "" || relativeEntry.startsWith("..") || isAbsolute(relativeEntry)) {
        errors.push(
          `${tomlLabel}: "entry" must stay inside the package (found ${JSON.stringify(entry)})`,
        );
      } else if (!(await fileExists(entryPath))) {
        errors.push(`${tomlLabel}: entry file ${JSON.stringify(entry)} does not exist`);
      }
    }
  }

  if (entry !== GUI_ENTRY && !(await fileExists(join(dir, GUI_ENTRY)))) {
    errors.push(`${label}: missing GUI source entry ${GUI_ENTRY}`);
  }

  if (!filesCoverFile(files, "plugin.toml")) {
    errors.push(`${label}: package.json "files" must include "plugin.toml"`);
  }
  if (!filesCoverDirectory(files, "gui")) {
    errors.push(`${label}: package.json "files" must include "gui"`);
  }
  if ((await directoryExists(join(dir, "icons"))) && !filesCoverDirectory(files, "icons")) {
    errors.push(`${label}: package.json "files" must include "icons" because icons/ exists`);
  }
  if (!(await fileExists(join(dir, "src", "logic.ts")))) {
    errors.push(`${label}: missing pure logic module src/logic.ts`);
  }
  if (!filesCoverFile(files, "src/logic.ts")) {
    errors.push(`${label}: package.json "files" must include "src" or "src/logic.ts"`);
  }
}

async function checkLicense(label, dir, files) {
  const licensePath = join(dir, "LICENSE");
  if (!(await fileExists(licensePath))) {
    errors.push(`${label}: missing LICENSE file`);
    return;
  }
  if (!filesCoverFile(files, "LICENSE")) {
    errors.push(`${label}: package.json "files" must include "LICENSE"`);
  }

  let expected;
  try {
    expected = await readFile(join(root, "LICENSE"), "utf8");
  } catch (error) {
    if (!isNotFound(error)) {
      throw error;
    }
    errors.push(`${label}: repository root LICENSE is missing`);
    return;
  }

  const actual = await readFile(licensePath, "utf8");
  if (actual !== expected) {
    errors.push(`${label}: LICENSE content must match the repository root LICENSE`);
  }
}

async function checkServerPlugin(label, dir, files, serverExport) {
  if (serverExport !== "./dist/index.js") {
    errors.push(
      `${label}: exports["."] must be "./dist/index.js" (found ${describeValue(serverExport)})`,
    );
  }
  if (!filesCoverDirectory(files, "dist")) {
    errors.push(`${label}: package.json "files" must include "dist"`);
  }
  if (!(await fileExists(join(dir, "src", "index.ts")))) {
    errors.push(`${label}: missing server source entry src/index.ts`);
  }
}

async function checkPlugin(label, dir) {
  const manifestPath = join(dir, "package.json");
  let source;
  try {
    source = await readFile(manifestPath, "utf8");
  } catch (error) {
    if (!isNotFound(error)) {
      throw error;
    }
    errors.push(`${label}: missing package.json`);
    return false;
  }

  let manifest;
  try {
    manifest = JSON.parse(source);
  } catch (error) {
    errors.push(
      `${label}: invalid package.json (${error instanceof Error ? error.message : String(error)})`,
    );
    return false;
  }
  if (manifest === null || typeof manifest !== "object" || Array.isArray(manifest)) {
    errors.push(`${label}: package.json must contain a JSON object`);
    return false;
  }

  if (typeof manifest.name !== "string" || manifest.name.trim() === "") {
    errors.push(`${label}: package.json is missing a non-empty "name"`);
  }
  if (typeof manifest.version !== "string" || !isSemVer(manifest.version)) {
    errors.push(
      `${label}: package.json "version" must be a semantic version (found ${describeValue(manifest.version)})`,
    );
  }
  if (typeof manifest.license !== "string" || manifest.license.trim() === "") {
    errors.push(`${label}: package.json is missing a non-empty "license"`);
  }
  if (manifest.type !== "module") {
    errors.push(
      `${label}: package.json "type" must be "module" (found ${describeValue(manifest.type)})`,
    );
  }
  if (
    manifest.scripts === null ||
    typeof manifest.scripts !== "object" ||
    Array.isArray(manifest.scripts) ||
    typeof manifest.scripts.typecheck !== "string" ||
    manifest.scripts.typecheck.trim() === ""
  ) {
    errors.push(`${label}: package.json "scripts.typecheck" must be a non-empty string`);
  }

  if (
    manifest.exports === null ||
    typeof manifest.exports !== "object" ||
    Array.isArray(manifest.exports)
  ) {
    errors.push(`${label}: package.json "exports" must be an object`);
    return true;
  }
  const hasServer = Object.hasOwn(manifest.exports, ".");
  const hasGui = Object.hasOwn(manifest.exports, "./gui-experimental");
  if (!hasServer && !hasGui) {
    errors.push(`${label}: package.json "exports" must contain "." or "./gui-experimental"`);
  }
  if (hasServer && hasGui) {
    errors.push(
      `${label}: package.json "exports" must advertise exactly one part, not both "." and "./gui-experimental"`,
    );
  }

  if (!Array.isArray(manifest.files)) {
    errors.push(`${label}: package.json "files" must be an array of non-empty strings`);
  } else {
    for (const [index, entry] of manifest.files.entries()) {
      if (typeof entry !== "string" || entry.trim() === "") {
        errors.push(`${label}: package.json "files[${index}]" must be a non-empty string`);
        continue;
      }
      if (isAbsolute(entry) || entry.split("/").includes("..")) {
        errors.push(
          `${label}: package.json "files" entry ${JSON.stringify(entry)} must be a relative path inside the package`,
        );
        continue;
      }
      if (normalizeFileEntry(entry) === "dist" && hasServer) {
        continue;
      }
      if (!(await pathExists(join(dir, normalizeFileEntry(entry))))) {
        errors.push(
          `${label}: package.json "files" entry ${JSON.stringify(entry)} does not exist (only "dist" for server plugins may be a build output)`,
        );
      }
    }
  }
  const files = Array.isArray(manifest.files) ? manifest.files : [];

  await checkLicense(label, dir, files);

  if (hasServer) {
    await checkServerPlugin(label, dir, files, manifest.exports["."]);
  }
  if (hasGui) {
    if (manifest.exports["./gui-experimental"] !== "./plugin.toml") {
      errors.push(
        `${label}: exports["./gui-experimental"] must be "./plugin.toml" (found ${describeValue(manifest.exports["./gui-experimental"])})`,
      );
    }
    await checkGuiPlugin(label, dir, manifest, files);
  }

  return true;
}

async function checkConfig(pluginDirNames) {
  const label = ".opencode/opencode.json";
  let source;
  try {
    source = await readFile(configPath, "utf8");
  } catch (error) {
    if (!isNotFound(error)) {
      throw error;
    }
    errors.push(`${label}: missing config file`);
    return;
  }

  let config;
  try {
    config = JSON.parse(source);
  } catch (error) {
    errors.push(
      `${label}: invalid JSON (${error instanceof Error ? error.message : String(error)})`,
    );
    return;
  }
  if (config === null || typeof config !== "object" || Array.isArray(config)) {
    errors.push(`${label}: must contain a JSON object`);
    return;
  }
  if (!Array.isArray(config.plugins)) {
    errors.push(`${label}: "plugins" must be an array of plugin paths`);
    return;
  }

  const configDir = dirname(configPath);
  const listed = [];
  const seen = new Set();
  for (const [index, entry] of config.plugins.entries()) {
    let pluginPath;
    if (typeof entry === "string") {
      pluginPath = entry;
    } else if (
      entry !== null &&
      typeof entry === "object" &&
      !Array.isArray(entry) &&
      typeof entry.package === "string"
    ) {
      pluginPath = entry.package;
      if (
        entry.options !== undefined &&
        (entry.options === null ||
          typeof entry.options !== "object" ||
          Array.isArray(entry.options))
      ) {
        errors.push(`${label}: "plugins[${index}].options" must be an object`);
      }
    } else {
      errors.push(
        `${label}: "plugins[${index}]" must be a non-empty string or an object with a "package" string`,
      );
      continue;
    }
    if (pluginPath.trim() === "") {
      errors.push(`${label}: "plugins[${index}]" must be a non-empty plugin path`);
      continue;
    }
    const resolved = resolve(configDir, pluginPath);
    const relativePath = relative(pluginsDir, resolved);
    const name =
      relativePath !== "" && !relativePath.startsWith("..") && !relativePath.includes(sep)
        ? relativePath
        : null;
    if (name === null || !pluginDirNames.has(name)) {
      errors.push(
        `${label}: plugin path ${JSON.stringify(pluginPath)} does not point to a plugin package under plugins/`,
      );
      continue;
    }
    if (seen.has(name)) {
      errors.push(`${label}: plugin ${JSON.stringify(name)} is listed more than once`);
      continue;
    }
    seen.add(name);
    listed.push(name);
  }

  for (const name of pluginDirNames) {
    if (!seen.has(name)) {
      errors.push(`${label}: plugin ${JSON.stringify(name)} is missing from the "plugins" list`);
    }
  }
  if (listed[0] !== "require") {
    errors.push(`${label}: "require" must be the first plugin in the "plugins" list`);
  }
  const policyIndex = listed.indexOf("policy");
  const pathIndex = listed.indexOf("path");
  const doctorIndex = listed.indexOf("doctor");
  if (
    doctorIndex !== -1 &&
    (policyIndex === -1 || policyIndex > doctorIndex || pathIndex === -1 || pathIndex > doctorIndex)
  ) {
    errors.push(`${label}: "doctor" must be listed after "policy" and "path"`);
  }
}

async function main() {
  let checked = 0;
  const pluginDirNames = new Set();
  const pluginEntries = await readdir(pluginsDir, { withFileTypes: true });
  for (const entry of pluginEntries
    .filter((item) => item.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name))) {
    pluginDirNames.add(entry.name);
    if (await checkPlugin(`plugins/${entry.name}`, join(pluginsDir, entry.name))) {
      checked += 1;
    }
  }

  await checkConfig(pluginDirNames);

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`Manifest check failed: ${error}`);
    }
    process.exit(1);
  }

  console.log(`Checked ${checked} plugin manifests and .opencode/opencode.json.`);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
