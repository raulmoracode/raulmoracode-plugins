import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";

const root = process.cwd();
const pluginsDir = join(root, "plugins");

function isNotFound(error) {
  return error instanceof Error && error.code === "ENOENT";
}

async function fileExists(path) {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (isNotFound(error)) {
      return false;
    }
    throw error;
  }
}

async function readPackageManifest(path) {
  let source;
  try {
    source = await readFile(path, "utf8");
  } catch (error) {
    if (isNotFound(error)) {
      return null;
    }
    throw error;
  }
  return JSON.parse(source);
}

function declaresGuiExport(manifest) {
  if (manifest === null || typeof manifest !== "object" || Array.isArray(manifest)) {
    return false;
  }
  const exportsField = manifest.exports;
  return (
    exportsField !== null &&
    typeof exportsField === "object" &&
    !Array.isArray(exportsField) &&
    Object.hasOwn(exportsField, "./gui-experimental")
  );
}

let failed = false;
const entries = [];
for (const entry of await readdir(pluginsDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) {
    continue;
  }

  const dir = join(pluginsDir, entry.name);
  const manifest = await readPackageManifest(join(dir, "package.json"));
  const guiSource = join(dir, "gui", "init.ts");
  const hasGuiSource = await fileExists(guiSource);

  if (declaresGuiExport(manifest) && !hasGuiSource) {
    failed = true;
    console.error(
      `Failed ${entry.name}: package exports "./gui-experimental" but gui/init.ts is missing or not a readable file`,
    );
    continue;
  }
  if (!hasGuiSource) {
    continue;
  }

  entries.push({ name: entry.name, guiSource });
}

if (entries.length === 0) {
  if (failed) {
    process.exit(1);
  }
  console.log("No GUI plugins to check.");
  process.exit(0);
}

await Promise.all(
  entries.map(async (entry) => {
    try {
      await build({
        entryPoints: [entry.guiSource],
        bundle: true,
        format: "esm",
        platform: "browser",
        external: ["@opencode/plugin", "@opencode/ui"],
        write: false,
        logLevel: "silent",
      });
      console.log(`Checked ${entry.name} -> gui/init.ts`);
    } catch (error) {
      failed = true;
      if (error && Array.isArray(error.errors) && error.errors.length > 0) {
        for (const item of error.errors) {
          const location = item.location
            ? `${item.location.file}:${item.location.line}:${item.location.column}: `
            : "";
          console.error(`Failed ${entry.name}: ${location}${item.text}`);
        }
      } else {
        console.error(
          `Failed ${entry.name}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }),
);

if (failed) {
  process.exit(1);
}
