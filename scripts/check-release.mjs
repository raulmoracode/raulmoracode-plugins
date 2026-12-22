import { readdir, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.cwd();
const pluginsDir = join(root, "plugins");
const packagesDir = join(root, "packages");
const REPOSITORY_URL = "https://github.com/raulmoracode/raulmoracode-plugins.git";

// `$` alone can stop before a trailing line break in some engines, so require absolute end.
const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?$(?![\s\S])/;

export function isSemVer(value) {
  return (
    typeof value === "string" && !/[\r\n\u2028\u2029]/.test(value) && SEMVER_PATTERN.test(value)
  );
}

const errors = [];

function isNotFound(error) {
  return error instanceof Error && error.code === "ENOENT";
}

async function isDirectory(path) {
  try {
    return (await stat(path)).isDirectory();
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

async function readManifest(dir, label) {
  const manifestPath = join(dir, "package.json");
  let source;
  try {
    source = await readFile(manifestPath, "utf8");
  } catch (error) {
    if (!isNotFound(error)) {
      throw error;
    }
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

export function parseReleaseArgs(args) {
  const argErrors = [];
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
      if (value === undefined || value.startsWith("--") || value.trim() === "") {
        argErrors.push('Option "--plugin" requires a plugin directory name.');
        if (value !== undefined && !value.startsWith("--")) {
          index += 1;
        }
      } else {
        pluginName = value;
        index += 1;
      }
      continue;
    }
    if (arg.startsWith("--plugin=")) {
      const value = arg.slice("--plugin=".length);
      if (value.trim() === "") {
        argErrors.push('Option "--plugin" requires a plugin directory name.');
      } else {
        pluginName = value;
      }
      continue;
    }
    if (arg.startsWith("--")) {
      argErrors.push(`Unknown option ${JSON.stringify(arg)}.`);
      continue;
    }
    if (arg.trim() === "") {
      argErrors.push("Release tag must not be empty.");
      continue;
    }
    positional.push(arg);
  }

  if (positional.length > 1) {
    argErrors.push(
      "Usage: node scripts/check-release.mjs [<plugin>-v<semver>] [--plugin <name>] [--print-package]",
    );
  }
  if (pluginName !== null && positional.length > 0) {
    argErrors.push("Use either a release tag or --plugin <name>, not both.");
  }
  if (printPackage && pluginName === null && positional.length === 0) {
    argErrors.push("--print-package requires a release tag or --plugin <name>.");
  }

  return { printPackage, pluginName, positional, errors: argErrors };
}

function formatTagSplit(split) {
  return `${split.plugin}-v${split.version}`;
}

export function splitReleaseTag(tag, pluginNames) {
  if (typeof tag !== "string" || tag.trim() === "" || /[\r\n\u2028\u2029]/.test(tag)) {
    return {
      ok: false,
      error: `Invalid release tag ${JSON.stringify(tag)}: expected "<plugin>-v<semver>" such as "require-v0.1.0".`,
    };
  }

  const publishedMatches = [];
  for (const plugin of pluginNames) {
    const prefix = `${plugin}-v`;
    if (!tag.startsWith(prefix)) {
      continue;
    }
    const version = tag.slice(prefix.length);
    if (isSemVer(version)) {
      publishedMatches.push({ plugin, version });
    }
  }
  if (publishedMatches.length === 1) {
    return { ok: true, ...publishedMatches[0] };
  }
  if (publishedMatches.length > 1) {
    return {
      ok: false,
      error: `Ambiguous release tag ${JSON.stringify(tag)}: matches ${publishedMatches.map(formatTagSplit).join(", ")}.`,
    };
  }

  const suffixMatches = [];
  for (let index = tag.indexOf("-v"); index !== -1; index = tag.indexOf("-v", index + 1)) {
    const plugin = tag.slice(0, index);
    const version = tag.slice(index + 2);
    if (plugin !== "" && isSemVer(version)) {
      suffixMatches.push({ plugin, version });
    }
  }
  if (suffixMatches.length === 1) {
    return { ok: true, ...suffixMatches[0] };
  }
  if (suffixMatches.length > 1) {
    return {
      ok: false,
      error: `Ambiguous release tag ${JSON.stringify(tag)}: matches ${suffixMatches.map(formatTagSplit).join(", ")}.`,
    };
  }
  return {
    ok: false,
    error: `Invalid release tag ${JSON.stringify(tag)}: expected "<plugin>-v<semver>" such as "require-v0.1.0".`,
  };
}

async function main() {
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
    if (version === null || !isSemVer(version)) {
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

  const {
    printPackage,
    pluginName,
    positional,
    errors: argErrors,
  } = parseReleaseArgs(process.argv.slice(2));
  errors.push(...argErrors);

  let target = null;
  const tag = positional[0];
  if (tag !== undefined) {
    const split = splitReleaseTag(
      tag,
      published.map((pkg) => pkg.plugin),
    );
    if (!split.ok) {
      errors.push(split.error);
    } else {
      target = published.find((pkg) => pkg.plugin === split.plugin) ?? null;
      if (target === null) {
        errors.push(
          `Release tag ${JSON.stringify(tag)} refers to unknown published plugin ${JSON.stringify(split.plugin)}.`,
        );
      } else if (target.version !== split.version) {
        errors.push(
          `${target.label}: package.json version ${target.version ?? "missing"} does not match release tag ${tag} (${split.version})`,
        );
      }
    }
  } else if (pluginName !== null) {
    target = published.find((pkg) => pkg.plugin === pluginName) ?? null;
    if (target === null) {
      errors.push(
        `--plugin ${JSON.stringify(pluginName)} is not a published plugin under plugins/.`,
      );
    }
  }

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`Release check failed: ${error}`);
    }
    process.exit(1);
  }

  if (printPackage) {
    if (target === null) {
      console.error("Release check failed: no release target selected.");
      process.exit(1);
    }
    console.log(target.name);
    process.exit(0);
  }

  if (target !== null) {
    if (tag !== undefined) {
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
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
