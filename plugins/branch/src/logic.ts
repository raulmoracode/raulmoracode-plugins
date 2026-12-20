export type IconMode = "nerd" | "text";
export type PullRequestState = "OPEN" | "CLOSED" | "MERGED";

export interface PullRequestInfo {
  readonly url: string;
  readonly state: PullRequestState;
}

export interface IconSet {
  /** Icon shown before the branch name. */
  readonly branch: string;
  /** Icon shown for an open pull request link. */
  readonly pullRequest: string;
  /** Icon shown when the pull request is merged. */
  readonly pullRequestMerged: string;
  /** Icon shown when the pull request is closed without merging. */
  readonly pullRequestClosed: string;
  /** Icon shown for an open issue link. */
  readonly issue: string;
  /** Icon shown when the issue is closed. */
  readonly issueClosed: string;
}

const ISSUE_BRANCH = /^[a-z][a-z0-9-]*\/(\d+)-[a-z0-9][a-z0-9._-]*$/;
const GITHUB_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const GITHUB_PR_URL = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/pull\/\d+$/;

const SSH_REMOTE = /^git@github\.com:([^/\s]+)\/([^/\s]+)$/;
const SSH_URL_REMOTE = /^ssh:\/\/git@github\.com\/([^/\s]+)\/([^/\s]+)$/;
const HTTPS_REMOTE = /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)$/;

export const NERD_BRANCH_ICON = "\u{F062C}";
export const NERD_PULL_REQUEST_ICON = "\uF407";
export const NERD_PULL_REQUEST_MERGED_ICON = "\uF419";
export const NERD_PULL_REQUEST_CLOSED_ICON = "\uEBDA";
export const NERD_ISSUE_ICON = "\uEB0C";
export const NERD_ISSUE_CLOSED_ICON = "\u{F05E1}";

/**
 * Extracts the issue number from a `<prefix>/<number>-<slug>` branch name.
 * Returns null for any other shape.
 */
export function parseIssueNumber(branch: unknown): number | null {
  if (typeof branch !== "string") {
    return null;
  }

  const match = ISSUE_BRANCH.exec(branch.trim());
  if (!match) {
    return null;
  }

  const number = Number(match[1]);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function cleanRepo(owner: string, name: string): string | null {
  const repoName = name.endsWith(".git") ? name.slice(0, -4) : name;
  const repo = `${owner}/${repoName}`;
  return GITHUB_REPO.test(repo) ? repo : null;
}

/**
 * Parses a GitHub remote URL into `owner/repo`.
 * Supports `git@github.com:owner/repo.git` and `https://github.com/owner/repo(.git)`.
 */
export function parseRemoteUrl(remote: unknown): string | null {
  if (typeof remote !== "string") {
    return null;
  }

  const value = remote.trim().replace(/\/+$/, "");
  const ssh = SSH_REMOTE.exec(value);
  if (ssh) {
    return cleanRepo(ssh[1], ssh[2]);
  }

  const sshUrl = SSH_URL_REMOTE.exec(value);
  if (sshUrl) {
    return cleanRepo(sshUrl[1], sshUrl[2]);
  }

  const https = HTTPS_REMOTE.exec(value);
  if (https) {
    return cleanRepo(https[1], https[2]);
  }

  return null;
}

/** Builds the GitHub issue URL for a repository and issue number. */
export function issueUrl(repo: string, number: number): string {
  return `https://github.com/${repo}/issues/${number}`;
}

/** Arguments for `gh pr list` for the given branch, including closed and merged. */
export function pullRequestArgs(branch: string): string[] {
  return [
    "pr",
    "list",
    "--head",
    branch,
    "--state",
    "all",
    "--json",
    "number,url,state",
    "--limit",
    "1",
  ];
}

/** Arguments for `gh issue view`, excluding the `gh` binary. */
export function issueViewArgs(repo: string, number: number): string[] {
  return ["issue", "view", String(number), "--repo", repo, "--json", "state"];
}

/** Shows the branch name, or `detached` when git reports no current branch. */
export function formatBranchLabel(branch: unknown): string {
  if (typeof branch !== "string") {
    return "detached";
  }

  const value = branch.trim();
  return value.length > 0 ? value : "detached";
}

/**
 * Resolves the configured icon mode. Anything other than the exact `text`
 * value keeps the Nerd Font default.
 */
export function parseIconMode(value: unknown): IconMode {
  return value === "text" ? "text" : "nerd";
}

/**
 * Nerd Font glyphs need a patched font. `text` mode falls back to `BR`, `PR`,
 * `MG`, `CL`, `#` and `OK` so the sidebar stays readable without one.
 */
export function iconSet(mode: IconMode): IconSet {
  if (mode === "text") {
    return {
      branch: "BR",
      pullRequest: "PR",
      pullRequestMerged: "MG",
      pullRequestClosed: "CL",
      issue: "#",
      issueClosed: "OK",
    };
  }

  return {
    branch: NERD_BRANCH_ICON,
    pullRequest: NERD_PULL_REQUEST_ICON,
    pullRequestMerged: NERD_PULL_REQUEST_MERGED_ICON,
    pullRequestClosed: NERD_PULL_REQUEST_CLOSED_ICON,
    issue: NERD_ISSUE_ICON,
    issueClosed: NERD_ISSUE_CLOSED_ICON,
  };
}

/** Reads the first pull request URL and state from `gh pr list --json number,url,state`. */
export function parsePullRequest(output: unknown): PullRequestInfo | null {
  if (typeof output !== "string") {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(output) as unknown;
  } catch {
    return null;
  }

  if (!Array.isArray(parsed)) {
    return null;
  }

  const first: unknown = parsed[0];
  if (!first || typeof first !== "object") {
    return null;
  }

  const { url, state } = first as { url?: unknown; state?: unknown };
  if (typeof url !== "string" || !GITHUB_PR_URL.test(url)) {
    return null;
  }

  return {
    url,
    state: state === "MERGED" || state === "CLOSED" ? state : "OPEN",
  };
}

/** Reads whether `gh issue view --json state` reports a closed issue. */
export function parseIssueClosed(output: unknown): boolean | null {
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

  const state = (parsed as { state?: unknown }).state;
  if (state === "CLOSED") {
    return true;
  }
  if (state === "OPEN") {
    return false;
  }
  return null;
}

/** Reads `nameWithOwner` from `gh repo view --json nameWithOwner` output. */
export function parseRepoJson(output: unknown): string | null {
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

  const repo = (parsed as { nameWithOwner?: unknown }).nameWithOwner;
  return typeof repo === "string" && GITHUB_REPO.test(repo) ? repo : null;
}

export interface CacheOutcome<T> {
  readonly value: T;
  readonly cacheable: boolean;
}

export interface LoaderCache<T> {
  load(key: string, loader: () => Promise<CacheOutcome<T>>): Promise<T>;
  invalidate(): void;
}

export function createLoaderCache<T>(): LoaderCache<T> {
  const values = new Map<string, T>();
  const pending = new Map<string, Promise<T>>();
  let generation = 0;

  return {
    load(key, loader) {
      if (values.has(key)) {
        return Promise.resolve(values.get(key) as T);
      }

      const existing = pending.get(key);
      if (existing) {
        return existing;
      }

      const requestGeneration = generation;
      let loaded: Promise<CacheOutcome<T>>;
      try {
        loaded = Promise.resolve(loader());
      } catch (error) {
        return Promise.reject(error);
      }

      let request: Promise<T>;
      request = loaded
        .then((result) => {
          if (pending.get(key) === request) {
            pending.delete(key);
          }
          if (requestGeneration === generation && result.cacheable) {
            values.set(key, result.value);
          }
          return result.value;
        })
        .catch((error: unknown) => {
          if (pending.get(key) === request) {
            pending.delete(key);
          }
          throw error;
        });

      pending.set(key, request);
      return request;
    },

    invalidate() {
      generation += 1;
      values.clear();
      pending.clear();
    },
  };
}

export function sameDirectory(left: unknown, right: unknown): boolean {
  const first = normalizeProjectPath(left);
  const second = normalizeProjectPath(right);
  return first !== null && second !== null && first === second;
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
