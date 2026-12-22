export interface TimeoutBudget {
  /** Remaining time in seconds, or null once the budget is exhausted. */
  remaining(): number | null;
}

/**
 * Creates a single timeout budget shared by sequential command attempts. Each
 * attempt receives the time still remaining instead of its own full timeout.
 */
export function createTimeoutBudget(
  totalSeconds: number,
  now: () => number = Date.now,
): TimeoutBudget {
  const deadline = now() + totalSeconds * 1000;
  return {
    remaining() {
      const remainingMs = deadline - now();
      return remainingMs > 0 ? remainingMs / 1000 : null;
    },
  };
}

const SCHEME_REMOTE = /^(?:git\+)?(https?|ssh|git):\/\/(?:[^@/]+@)?([^/]+)\/(.+)$/i;
const UNSUPPORTED_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:\//;
const SCP_REMOTE = /^(?:[^@/]+@)?([^:/]+):(.+)$/;
const HOST = /^[A-Za-z0-9.-]+(?::\d+)?$/;
const WEB_REPOSITORY_URL = /^(https?):\/\/([^/?#@\\\s]+)((?:\/[^/?#\\\s]+)+)\/*$/i;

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
    const protocol = scheme[1].toLowerCase();
    const rawHost = scheme[2].toLowerCase();
    if (!HOST.test(rawHost)) {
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

  if (UNSUPPORTED_SCHEME.test(value)) {
    return null;
  }

  const scp = SCP_REMOTE.exec(value);
  if (!scp) {
    return null;
  }

  const rawHost = scp[1].toLowerCase();
  if (!HOST.test(rawHost)) {
    return null;
  }

  const path = normalizeRepositoryPath(scp[2]);
  if (!path) {
    return null;
  }

  return `https://${rawHost}/${path}`;
}

/**
 * Appends a single page segment to an absolute http/https repository URL.
 * Credentials, queries, fragments, whitespace and `.`/`..` path segments are
 * rejected, and at least an owner and repository segment are required.
 */
export function repositoryPageUrl(repositoryUrl: unknown, page: string): string | null {
  if (typeof repositoryUrl !== "string") {
    return null;
  }

  const match = WEB_REPOSITORY_URL.exec(repositoryUrl);
  if (!match) {
    return null;
  }

  const protocol = match[1].toLowerCase();
  const host = match[2];
  const path = match[3];
  if (!HOST.test(host)) {
    return null;
  }

  const segments = path.slice(1).split("/");
  if (segments.length < 2) {
    return null;
  }
  if (segments.some((segment) => segment === "." || segment === "..")) {
    return null;
  }

  if (!page || /[?#/\s\\]/.test(page) || page === "." || page === "..") {
    return null;
  }

  return `${protocol}://${host}${path}/${page}`;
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

export const COMMAND_TIMEOUT_SECONDS = 8;

export interface CommandResult {
  readonly ok: boolean;
  readonly stdout: string;
}

export type CommandRunner = (
  program: string,
  args: readonly string[],
  cwd: string,
  timeoutSeconds: number,
) => Promise<CommandResult>;

/**
 * Resolves the repository web URL from `git remote get-url origin`, falling
 * back to `gh repo view --json url` only when git returns a non-ok result or an
 * unusable remote. Both commands share one total timeout budget. A rejected
 * command propagates to the caller.
 */
export async function resolveRepositoryUrl(
  directory: string,
  run: CommandRunner,
  totalTimeoutSeconds = COMMAND_TIMEOUT_SECONDS,
  now: () => number = Date.now,
): Promise<string | null> {
  const budget = createTimeoutBudget(totalTimeoutSeconds, now);
  const gitTimeout = budget.remaining();
  if (gitTimeout !== null) {
    const remote = await run("git", ["remote", "get-url", "origin"], directory, gitTimeout);
    if (remote.ok) {
      const url = parseRemoteUrl(remote.stdout);
      if (url) {
        return url;
      }
    }
  }

  const fallbackTimeout = budget.remaining();
  if (fallbackTimeout === null) {
    return null;
  }

  const fallback = await run("gh", ["repo", "view", "--json", "url"], directory, fallbackTimeout);
  if (!fallback.ok) {
    return null;
  }
  return parseGhRepoUrl(fallback.stdout);
}
