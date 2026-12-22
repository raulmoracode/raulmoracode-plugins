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

const entries = [];
for (const entry of await readdir(pluginsDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) {
    continue;
  }

  const dir = join(pluginsDir, entry.name);
  const manifestPath = join(dir, "package.json");
  if (!(await fileExists(manifestPath))) {
    continue;
  }

  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const serverExport = manifest.exports?.["."];
  if (typeof serverExport !== "string") {
    continue;
  }

  const serverSource = join(dir, "src", "index.ts");
  if (!(await fileExists(serverSource))) {
    throw new Error(
      `${entry.name}: package.json exports["."] points at ${JSON.stringify(serverExport)} but src/index.ts is missing`,
    );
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
