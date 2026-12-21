import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

const root = process.cwd();
const pluginsDir = join(root, "plugins");
const packagesDir = join(root, "packages");
const REPOSITORY_URL = "https://github.com/raulmoracode/raulmoracode-plugins.git";

const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?$/;

const errors = [];

async function isDirectory(path) {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

function describeValue(value) {
  return value === undefined ? "missing" : JSON.stringify(value);
}

async function readManifest(dir, label) {
  const manifestPath = join(dir, "package.json");
  let source;
  try {
    source = await readFile(manifestPath, "utf8");
  } catch {
    errors.push(`${label}: missing package.json`);
    return null;
  }

  try {
    const manifest = JSON.parse(source);
    if (manifest === null || typeof manifest !== "object" || Array.isArray(manifest)) {
      errors.push(`${label}: package.json must contain a JSON object`);
      return null;
    }
    return manifest;
  } catch (error) {
    errors.push(
      `${label}: invalid package.json (${error instanceof Error ? error.message : String(error)})`,
    );
    return null;
  }
}

function checkRepository(manifest, label) {
  const repository = manifest.repository;
  if (repository === null || typeof repository !== "object" || Array.isArray(repository)) {
    errors.push(`${label}: package.json is missing a "repository" object`);
    return;
  }

  if (repository.type !== "git") {
    errors.push(
      `${label}: package.json "repository.type" must be "git" (found ${describeValue(repository.type)})`,
    );
  }
  if (repository.url !== REPOSITORY_URL) {
    errors.push(
      `${label}: package.json "repository.url" must be "${REPOSITORY_URL}" (found ${describeValue(repository.url)})`,
    );
  }
  if (repository.directory !== label) {
    errors.push(
      `${label}: package.json "repository.directory" must be "${label}" (found ${describeValue(repository.directory)})`,
    );
  }
}

const published = [];
const pluginEntries = await readdir(pluginsDir, { withFileTypes: true });
for (const entry of pluginEntries
  .filter((item) => item.isDirectory())
  .sort((a, b) => a.name.localeCompare(b.name))) {
  const label = `plugins/${entry.name}`;
  const manifest = await readManifest(join(pluginsDir, entry.name), label);
  if (manifest === null || manifest.private === true) {
    continue;
  }

  const name =
    typeof manifest.name === "string" && manifest.name.trim() !== "" ? manifest.name : null;
  if (name === null) {
    errors.push(`${label}: package.json is missing a non-empty "name"`);
  }

  const version = typeof manifest.version === "string" ? manifest.version : null;
  if (version === null || !SEMVER_PATTERN.test(version)) {
    errors.push(
      `${label}: package.json "version" must be a semantic version (found ${describeValue(manifest.version)})`,
    );
  }
  checkRepository(manifest, label);

  published.push({ label, plugin: entry.name, name: name ?? label, version });
}

if (await isDirectory(packagesDir)) {
  const packageEntries = await readdir(packagesDir, { withFileTypes: true });
  for (const entry of packageEntries
    .filter((item) => item.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const label = `packages/${entry.name}`;
    const manifest = await readManifest(join(packagesDir, entry.name), label);
    if (manifest === null) {
      continue;
    }
    if (manifest.private !== true) {
      errors.push(
        `${label}: packages under packages/ are bundled into plugins and must stay private so pnpm publish does not publish them`,
      );
    }
  }
}

if (published.length === 0) {
  errors.push("No published plugin packages found under plugins/.");
}

const args = process.argv.slice(2);
let printPackage = false;
let pluginName = null;
const positional = [];

for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--print-package") {
    printPackage = true;
    continue;
  }
  if (arg === "--plugin") {
    const value = args[index + 1];
    if (value === undefined || value.startsWith("--")) {
      errors.push('Option "--plugin" requires a plugin directory name.');
    } else {
      pluginName = value;
      index += 1;
    }
    continue;
  }
  if (arg.startsWith("--plugin=")) {
    pluginName = arg.slice("--plugin=".length);
    if (pluginName === "") {
      errors.push('Option "--plugin" requires a plugin directory name.');
    }
    continue;
  }
  if (arg.startsWith("--")) {
    errors.push(`Unknown option ${JSON.stringify(arg)}.`);
    continue;
  }
  positional.push(arg);
}

if (positional.length > 1) {
  errors.push(
    "Usage: node scripts/check-release.mjs [<plugin>-v<semver>] [--plugin <name>] [--print-package]",
  );
}
if (pluginName !== null && positional.length > 0) {
  errors.push("Use either a release tag or --plugin <name>, not both.");
}
if (printPackage && pluginName === null && positional.length === 0) {
  errors.push("--print-package requires a release tag or --plugin <name>.");
}

let target = null;
const tag = positional[0];
if (tag !== undefined && tag !== "") {
  const match = /^(.+)-v(.+)$/.exec(tag);
  if (!match || !SEMVER_PATTERN.test(match[2])) {
    errors.push(
      `Invalid release tag ${JSON.stringify(tag)}: expected "<plugin>-v<semver>" such as "require-v0.1.0".`,
    );
  } else {
    const [, targetPlugin, tagVersion] = match;
    target = published.find((pkg) => pkg.plugin === targetPlugin) ?? null;
    if (target === null) {
      errors.push(
        `Release tag ${JSON.stringify(tag)} refers to unknown published plugin ${JSON.stringify(targetPlugin)}.`,
      );
    } else if (target.version !== tagVersion) {
      errors.push(
        `${target.label}: package.json version ${target.version ?? "missing"} does not match release tag ${tag} (${tagVersion})`,
      );
    }
  }
} else if (pluginName !== null) {
  target = published.find((pkg) => pkg.plugin === pluginName) ?? null;
  if (target === null) {
    errors.push(`--plugin ${JSON.stringify(pluginName)} is not a published plugin under plugins/.`);
  }
}

if (errors.length > 0) {
  for (const error of errors) {
    console.error(`Release check failed: ${error}`);
  }
  process.exit(1);
}

if (printPackage) {
  console.log(target.name);
  process.exit(0);
}

if (target !== null) {
  if (tag !== undefined && tag !== "") {
    console.log(
      `Release tag ${tag} matches ${target.name} (${target.label}, version ${target.version}).`,
    );
  } else {
    console.log(`Selected ${target.name} (${target.label}, version ${target.version}).`);
  }
} else {
  console.log("No release target provided; validating all published package versions.");
  const versions = new Map();
  for (const pkg of published) {
    const names = versions.get(pkg.version) ?? [];
    names.push(pkg.name);
    versions.set(pkg.version, names);
  }
  if (versions.size === 1) {
    const [version] = versions.keys();
    console.log(`Published packages (${published.length}) share version ${version}.`);
  } else {
    console.log("Published packages use different versions:");
    for (const [version, names] of versions) {
      console.log(`  ${version}: ${names.join(", ")}`);
    }
  }
}
