export const LABEL_BUSY = "Opening…";
export const DEFAULT_ICON = "\u{2197}";
export const MAX_LINKS = 10;
const MAX_LABEL_LENGTH = 60;
const MAX_ICON_LENGTH = 8;

export interface LinkConfig {
  readonly label: string;
  readonly icon: string;
  readonly url: string;
}

/**
 * The buttons the plugin shipped before it was configurable. They are the
 * fallback when `options.links` is absent, so an existing setup keeps working
 * without a config entry.
 */
export const DEFAULT_LINKS: readonly LinkConfig[] = [
  {
    label: "Skills catalogue",
    icon: "\u{F05DA}",
    url: "https://raulmoracode.github.io/raulmoracode-skills/catalogue.html",
  },
  {
    label: "OpenCode console",
    icon: "\u{F120}",
    url: "https://opencode.ai/console",
  },
  {
    label: "GitHub profile",
    icon: "\u{F09B}",
    url: "https://github.com/raulmoracode",
  },
];

function readText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= maxLength ? trimmed : null;
}

/**
 * Accepts only an absolute http(s) URL. Credentials in the URL are rejected so
 * a configured button cannot leak them into the browser or the address bar.
 */
export function parseLinkUrl(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return null;
  }
  if (url.username || url.password) {
    return null;
  }

  return url.toString();
}

/** Normalizes `options.links`; invalid entries and duplicate URLs are dropped. */
export function normalizeLinks(value: unknown): LinkConfig[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const links: LinkConfig[] = [];
  const seen = new Set<string>();

  for (const entry of value) {
    if (!entry || typeof entry !== "object") {
      continue;
    }

    const record = entry as { label?: unknown; icon?: unknown; url?: unknown };
    const label = readText(record.label, MAX_LABEL_LENGTH);
    const url = parseLinkUrl(record.url);
    if (!label || !url || seen.has(url)) {
      continue;
    }

    seen.add(url);
    links.push({ label, icon: readText(record.icon, MAX_ICON_LENGTH) ?? DEFAULT_ICON, url });

    if (links.length >= MAX_LINKS) {
      break;
    }
  }

  return links;
}

/**
 * Resolves the buttons for this plugin instance. An absent `links` option keeps
 * the default three buttons; an explicit array, even an empty one, replaces
 * them.
 */
export function resolveLinks(value: unknown): LinkConfig[] {
  return Array.isArray(value) ? normalizeLinks(value) : [...DEFAULT_LINKS];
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
export interface LaunchPlan {
  command: string;
  args: string[];
}

export function launchPlan(url: string, platform: string): LaunchPlan | null {
  const command = openerForPlatform(platform);
  return command ? { command, args: [url] } : null;
}

export function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = message.trim();

  return trimmed ? `Links: ${trimmed}` : "Links: could not open the link";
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
