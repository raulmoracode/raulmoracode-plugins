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
function isAbsolutePath(value: string): boolean {
  return value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value) || value.startsWith("\\\\");
}

function normalizePath(value: string): string {
  const windows = /^[A-Za-z]:/.test(value);
  const normalized = value.replace(/\\/g, "/");
  const segments = normalized.split("/");
  const stack: string[] = [];

  for (const segment of segments) {
    if (!segment || segment === ".") {
      continue;
    }
    if (segment === "..") {
      if (stack.length > (windows ? 1 : 0)) {
        stack.pop();
      }
      continue;
    }
    stack.push(segment);
  }

  return windows ? stack.join("/") : `/${stack.join("/")}`;
}

function resolvePath(base: string, relative: string): string {
  const joined = base.replace(/[\\/]+$/, "");
  return normalizePath(`${joined}/${relative}`);
}

export function resolveTargetPath(subpath: unknown, directory: unknown): string | undefined {
  const relative = typeof subpath === "string" ? subpath.trim() : "";
  const base = typeof directory === "string" ? directory.trim() : "";

  if (relative) {
    if (isAbsolutePath(relative)) {
      return relative;
    }
    if (!base) {
      return undefined;
    }
    const resolved = resolvePath(base, relative);
    return isWithinProject(resolved, base) ? resolved : undefined;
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
export function isWithinProject(directory: unknown, projectDirectory: unknown): boolean {
  const path = normalizeProjectPath(directory);
  const root = normalizeProjectPath(projectDirectory);
  return path !== null && root !== null && (path === root || path.startsWith(`${root}/`));
}

function normalizeProjectPath(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim().replace(/\\/g, "/");
  if (!trimmed) {
    return null;
  }

  let prefix = "";
  let rest = trimmed;
  const drive = /^([A-Za-z]):(?:\/|$)/.exec(trimmed);
  if (drive) {
    prefix = `${drive[1].toLowerCase()}:/`;
    rest = trimmed.slice(drive[0].length);
  } else if (trimmed.startsWith("/")) {
    prefix = "/";
    rest = trimmed.replace(/^\/+/, "");
  } else {
    return null;
  }

  const stack: string[] = [];
  for (const segment of rest.split("/")) {
    if (!segment || segment === ".") {
      continue;
    }
    if (segment === "..") {
      if (stack.length > 0) {
        stack.pop();
      }
      continue;
    }
    stack.push(segment);
  }

  return `${prefix}${stack.join("/")}`;
}

/**
 * Resolves the project root from a TUI module URL. The TUI file lives at
 * `<project>/plugins/<name>/dist/tui.tsx` (or `src/index.tsx`); three levels
 * up is the project. Packages under node_modules fall back to the loading location.
 */
export function projectRootFrom(moduleUrl: unknown): string | null {
  if (typeof moduleUrl !== "string") {
    return null;
  }

  try {
    const url = new URL("../../..", moduleUrl);
    if (url.protocol !== "file:") {
      return null;
    }
    const decoded = decodeURIComponent(url.pathname).replace(/^\/([A-Za-z]:\/)/, "$1");
    const path = decoded.replace(/\/+$/, "");
    return path.length > 0 && !/(^|[/\\])node_modules([/\\]|$)/.test(path) ? path : null;
  } catch {
    return null;
  }
}
