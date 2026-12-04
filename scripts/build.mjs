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
  const serverExport = manifest.exports?.["."];
  const tuiExport = manifest.exports?.["./tui"];
  const hasServer = typeof serverExport === "string";
  const hasTui = typeof tuiExport === "string";

  if (!hasServer && !hasTui) {
    continue;
  }

  const serverSource = join(sourceDir, "index.ts");
  const tuiSource = join(sourceDir, "index.tsx");

  try {
    if (hasServer) {
      await stat(serverSource);
    }
    if (hasTui) {
      await stat(tuiSource);
    }
  } catch {
    continue;
  }

  entries.push({
    name: manifest.name,
    sourceDir,
    serverSource: hasServer ? serverSource : null,
    tuiSource: hasTui ? tuiSource : null,
    serverOutputPath: hasServer ? join(dir, serverExport) : null,
    tuiOutputPath: hasTui ? join(dir, tuiExport) : null,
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
        if (!file.isFile() || file.name === "index.ts" || file.name === "index.tsx") {
          continue;
        }
        await copyFile(join(entry.sourceDir, file.name), join(distDir, file.name));
      }

      await copyFile(entry.tuiSource, entry.tuiOutputPath);
      console.log(`Copied ${entry.name} -> ${entry.tuiOutputPath}`);
    }

    if (entry.serverOutputPath !== null) {
      await mkdir(dirname(entry.serverOutputPath), { recursive: true });
      await build({
        entryPoints: [entry.serverSource],
        outfile: entry.serverOutputPath,
        bundle: true,
        format: "esm",
        platform: "node",
        target: "node24",
        external: ["@opencode/plugin"],
        sourcemap: true,
        logLevel: "info",
      });
      console.log(`Built ${entry.name} -> ${entry.serverOutputPath}`);
    }
  }),
);
