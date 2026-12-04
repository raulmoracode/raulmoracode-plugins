import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";

const root = process.cwd();
const pluginsDir = join(root, "plugins");

const entries = [];
for (const entry of await readdir(pluginsDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) {
    continue;
  }

  const dir = join(pluginsDir, entry.name);
  const manifestPath = join(dir, "package.json");
  const sourcePath = join(dir, "src", "index.ts");

  try {
    await stat(manifestPath);
    await stat(sourcePath);
  } catch {
    continue;
  }

  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  entries.push({
    name: manifest.name,
    sourcePath,
    outputPath: join(dir, "dist", "index.js"),
  });
}

if (entries.length === 0) {
  console.log("No plugins to build.");
  process.exit(0);
}

await Promise.all(
  entries.map(async (entry) => {
    await build({
      entryPoints: [entry.sourcePath],
      outfile: entry.outputPath,
      bundle: true,
      format: "esm",
      platform: "node",
      target: "node24",
      external: ["@opencode/plugin"],
      sourcemap: true,
      logLevel: "info",
    });
    console.log(`Built ${entry.name} -> ${entry.outputPath}`);
  }),
);
