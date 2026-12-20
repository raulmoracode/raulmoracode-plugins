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

  try {
    await stat(manifestPath);
  } catch {
    continue;
  }

  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const serverExport = manifest.exports?.["."];
  if (typeof serverExport !== "string") {
    continue;
  }

  const serverSource = join(dir, "src", "index.ts");
  try {
    await stat(serverSource);
  } catch {
    continue;
  }

  entries.push({
    name: manifest.name,
    serverSource,
    serverOutputPath: join(dir, serverExport),
  });
}

if (entries.length === 0) {
  console.log("No server plugins to build.");
  process.exit(0);
}

await Promise.all(
  entries.map(async (entry) => {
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
  }),
);
