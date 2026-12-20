export const LABEL = "Repository";
export const LABEL_BUSY = "Opening repository…";
export const ICON = "\u{F401}";

const SCHEME_REMOTE = /^(?:git\+)?(https?|ssh|git):\/\/(?:[^@/]+@)?([^/]+)\/(.+)$/i;
const SCP_REMOTE = /^(?:[^@/]+@)?([^:/]+):(.+)$/;
const HOST = /^[A-Za-z0-9.-]+(?::\d+)?$/;

export interface LaunchPlan {
  command: string;
  args: string[];
}

function normalizeRepositoryPath(rawPath: string): string | null {
  const path = rawPath
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+/, "");

  const segments = path.split("/").filter(Boolean);
  if (segments.length < 2) {
    return null;
  }
  if (segments.some((segment) => segment === "." || segment === ".." || /\s|\\/.test(segment))) {
    return null;
  }
  return segments.join("/");
}

/**
 * Converts a git remote into a web repository URL. SSH, `ssh://`, `git://` and
 * HTTPS remotes all resolve to the same `https://host/owner/repo` shape.
 *
 * Credentials in an HTTPS remote are stripped, and so are the `.git` suffix and
 * trailing slashes. Anything that is not a remote with an owner and a repository
 * returns null.
 */
export function parseRemoteUrl(remote: unknown): string | null {
  if (typeof remote !== "string") {
    return null;
  }

  const value = remote.trim();
  if (!value || /^[A-Za-z]:/.test(value)) {
    return null;
  }

  const scheme = SCHEME_REMOTE.exec(value);
  if (scheme) {
    const protocol = scheme[1]?.toLowerCase();
    const rawHost = scheme[2]?.toLowerCase();
    if (!protocol || !rawHost || !HOST.test(rawHost)) {
      return null;
    }

    const path = normalizeRepositoryPath(scheme[3]);
    if (!path) {
      return null;
    }

    // An SSH or git:// port is not the web port; drop it from the https URL.
    const host =
      protocol === "https" || protocol === "http" ? rawHost : rawHost.replace(/:\d+$/, "");
    return `https://${host}/${path}`;
  }

  const scp = SCP_REMOTE.exec(value);
  if (!scp) {
    return null;
  }

  const rawHost = scp[1]?.toLowerCase();
  if (!rawHost || !HOST.test(rawHost)) {
    return null;
  }

  const path = normalizeRepositoryPath(scp[2]);
  if (!path) {
    return null;
  }

  return `https://${rawHost.replace(/:\d+$/, "")}/${path}`;
}

/** Reads `url` from `gh repo view --json url` output. */
export function parseGhRepoUrl(output: unknown): string | null {
  if (typeof output !== "string") {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(output) as unknown;
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object") {
    return null;
  }

  const url = (parsed as { url?: unknown }).url;
  return parseRemoteUrl(url);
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

  return trimmed ? `Repository: ${trimmed}` : "Repository: could not open the project repository";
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
