import { copyFile, mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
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
  const sourceDir = join(dir, "src");

  try {
    await stat(manifestPath);
  } catch {
    continue;
  }

  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const tuiExport = manifest.exports?.["./tui"];
  const sourcePath = join(sourceDir, tuiExport ? "index.tsx" : "index.ts");

  try {
    await stat(sourcePath);
  } catch {
    continue;
  }

  entries.push({
    name: manifest.name,
    sourceDir,
    sourcePath,
    outputDir: join(dir, "dist"),
    tuiOutputPath: typeof tuiExport === "string" ? join(dir, tuiExport) : null,
  });
}

if (entries.length === 0) {
  console.log("No plugins to build.");
  process.exit(0);
}

await Promise.all(
  entries.map(async (entry) => {
    if (entry.tuiOutputPath !== null) {
      const distDir = dirname(entry.tuiOutputPath);
      await rm(distDir, { recursive: true, force: true });
      await mkdir(distDir, { recursive: true });

      for (const file of await readdir(entry.sourceDir, { withFileTypes: true })) {
        if (!file.isFile()) {
          continue;
        }
        const target = file.name === "index.tsx" ? entry.tuiOutputPath : join(distDir, file.name);
        await copyFile(join(entry.sourceDir, file.name), target);
      }

      console.log(`Copied ${entry.name} -> ${entry.tuiOutputPath}`);
      return;
    }

    const outputPath = join(entry.outputDir, "index.js");
    await build({
      entryPoints: [entry.sourcePath],
      outfile: outputPath,
      bundle: true,
      format: "esm",
      platform: "node",
      target: "node24",
      external: ["@opencode/plugin"],
      sourcemap: true,
      logLevel: "info",
    });
    console.log(`Built ${entry.name} -> ${outputPath}`);
  }),
);
