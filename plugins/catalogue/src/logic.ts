import { fileURLToPath } from "node:url";

export const CATALOGUE_URL = "https://raulmoracode.github.io/raulmoracode-skills/catalogue.html";
export const LABEL = "Skills catalogue";
export const LABEL_BUSY = "Opening catalogue…";
export const ICON = "\u{F05DA}";

export interface LaunchPlan {
  command: string;
  args: string[];
}

/**
 * macOS and Linux have a command that opens a URL in the default browser.
 * Other platforms have no portable command, so the caller shows a warning.
 */
export function openerForPlatform(platform: string): string | null {
  if (platform === "darwin") {
    return "open";
  }
  if (platform === "linux") {
    return "xdg-open";
  }
  return null;
}

/**
 * Builds the browser launch command. The URL is passed as an argument, never
 * interpolated into a shell string.
 */
export function launchPlan(url: string, platform: string): LaunchPlan | null {
  const command = openerForPlatform(platform);
  return command ? { command, args: [url] } : null;
}

export function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = message.trim();

  return trimmed ? `Catalogue: ${trimmed}` : "Catalogue: could not open the skills catalogue";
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
