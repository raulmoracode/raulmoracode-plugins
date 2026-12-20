import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

const root = process.cwd();
const pluginsDir = join(root, "plugins");
const packagesDir = join(root, "packages");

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

  published.push({ label, name: name ?? label, version });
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
if (args.length > 1) {
  errors.push("Usage: node scripts/check-release.mjs [tag]");
}

const tag = args[0];
let tagVersion = null;
if (tag === undefined || tag === "") {
  // Manual dispatch publishes the current package versions without a tag.
} else if (!tag.startsWith("v") || !SEMVER_PATTERN.test(tag.slice(1))) {
  errors.push(
    `Invalid release tag ${JSON.stringify(tag)}: expected "v" followed by a semantic version such as v0.1.0.`,
  );
} else {
  tagVersion = tag.slice(1);
  for (const pkg of published) {
    if (pkg.version !== tagVersion) {
      errors.push(
        `${pkg.label}: package.json version ${pkg.version ?? "missing"} does not match release tag ${tag} (${tagVersion})`,
      );
    }
  }
}

if (errors.length > 0) {
  for (const error of errors) {
    console.error(`Release check failed: ${error}`);
  }
  process.exit(1);
}

if (tagVersion === null) {
  console.log("No release tag provided; skipping tag comparison (manual dispatch).");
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
} else {
  console.log(
    `Release tag ${tag} matches all ${published.length} published packages (version ${tagVersion}).`,
  );
}
