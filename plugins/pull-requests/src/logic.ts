export const LABEL = "Open pull requests";
export const LABEL_BUSY = "Opening…";

const SCHEME_REMOTE = /^(?:git\+)?(https?|ssh|git):\/\/(?:[^@/]+@)?([^/]+)\/(.+)$/i;
const SCP_REMOTE = /^(?:[^@/]+@)?([^:/]+):(.+)$/;
const HOST = /^[A-Za-z0-9.-]+(?::\d+)?$/;
const WEB_URL = /^https?:\/\/[^\s/@]+\/.+/;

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

export function buttonHelp(isBusy: boolean): string {
  return isBusy ? LABEL_BUSY : LABEL;
}

export interface CommandResult {
  readonly ok: boolean;
  readonly stdout: string;
}

export type CommandRunner = (
  program: string,
  args: readonly string[],
  cwd: string,
) => Promise<CommandResult>;

/**
 * Resolves the repository web URL from `git remote get-url origin`, falling
 * back to `gh repo view --json url` only when git returns a non-ok result or an
 * unusable remote. A rejected command propagates to the caller.
 */
export async function resolveRepositoryUrl(
  directory: string,
  run: CommandRunner,
): Promise<string | null> {
  const remote = await run("git", ["remote", "get-url", "origin"], directory);
  if (remote.ok) {
    const url = parseRemoteUrl(remote.stdout);
    if (url) {
      return url;
    }
  }

  const fallback = await run("gh", ["repo", "view", "--json", "url"], directory);
  if (!fallback.ok) {
    return null;
  }
  return parseGhRepoUrl(fallback.stdout);
}

/** Builds the project pull requests page URL from a normalized repository URL. */
export function pullRequestsUrl(repositoryUrl: unknown): string | null {
  if (typeof repositoryUrl !== "string") {
    return null;
  }

  const base = repositoryUrl.trim().replace(/\/+$/, "");
  if (!WEB_URL.test(base)) {
    return null;
  }

  return `${base}/pulls`;
}

export function formatError(_error?: unknown): string {
  return "Pull requests: could not open the pull requests page. Check that the folder has a web remote and that git or gh is available.";
}
