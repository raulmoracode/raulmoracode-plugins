import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const LABEL = "Open in VS Code";
export const LABEL_BUSY = "Opening VS Code…";
export const ICON = "\u{F0A1E}";
export const APP_NAME = "Visual Studio Code";

export interface LaunchPlan {
  command: string;
  args: string[];
}

/**
 * Resolves the folder to open. An absolute subpath wins; a relative subpath is
 * resolved against the session directory. Without a subpath the directory is
 * the target.
 */
export function resolveTargetPath(subpath: unknown, directory: unknown): string | undefined {
  const relative = typeof subpath === "string" ? subpath.trim() : "";
  const base = typeof directory === "string" ? directory.trim() : "";

  if (relative) {
    if (isAbsolute(relative)) {
      return relative;
    }
    return base ? resolve(base, relative) : undefined;
  }

  return base || undefined;
}

/**
 * Builds the macOS launch command. The `code` CLI is preferred when a path to
 * it is provided; otherwise the app is opened through `open`.
 */
export function launchPlan(targetPath: string, codeCLIPath?: string): LaunchPlan {
  const cli = typeof codeCLIPath === "string" ? codeCLIPath.trim() : "";

  if (cli) {
    return { command: cli, args: [targetPath] };
  }

  return { command: "open", args: ["-a", APP_NAME, targetPath] };
}

export function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = message.trim();

  return trimmed ? `VS Code: ${trimmed}` : "VS Code: could not open the session folder";
}

/**
 * True when `directory` is the project root or a directory inside it.
 * The TUI keeps a plugin registered for the whole process, so every sidebar
 * contribution has to decide whether the current session belongs to its project.
 */
export function isWithinProject(directory: unknown, projectDirectory: string): boolean {
  if (typeof directory !== "string" || directory.length === 0) {
    return false;
  }

  const path = normalizeProjectPath(directory);
  const root = normalizeProjectPath(projectDirectory);
  return root.length > 0 && (path === root || path.startsWith(`${root}/`));
}

function normalizeProjectPath(value: string): string {
  return value.replace(/\\/g, "/").replace(/\/+$/, "");
}

/**
 * Resolves the project root from a TUI module URL. The TUI file lives at
 * `<project>/plugins/<name>/dist/tui.tsx` (or `src/index.tsx`); three levels
 * up is the project. Packages under node_modules fall back to the loading location.
 */
export function projectRootFrom(moduleUrl: string): string | null {
  try {
    const url = new URL("../../..", moduleUrl);
    if (url.protocol !== "file:") {
      return null;
    }
    const path = fileURLToPath(url).replace(/\/+$/, "");
    return path.length > 0 && !/(^|[/\\])node_modules([/\\]|$)/.test(path) ? path : null;
  } catch {
    return null;
  }
}
