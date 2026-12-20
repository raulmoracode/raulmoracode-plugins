import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";

const root = process.cwd();
const pluginsDir = join(root, "plugins");

const entries = [];
for (const entry of await readdir(pluginsDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) {
    continue;
  }

  const guiSource = join(pluginsDir, entry.name, "gui", "init.ts");

  try {
    await stat(guiSource);
  } catch {
    continue;
  }

  entries.push({ name: entry.name, guiSource });
}

if (entries.length === 0) {
  console.log("No GUI plugins to check.");
  process.exit(0);
}

let failed = false;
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
