import { isRecord, readString, safeNumber } from "./shared";
import { formatInt } from "./usage";

export type PullRequestState = "OPEN" | "CLOSED" | "MERGED";
export type PullRequestMergeable = "MERGEABLE" | "CONFLICTING" | "UNKNOWN";
export type PullRequestReviewDecision = "" | "APPROVED" | "CHANGES_REQUESTED" | "REVIEW_REQUIRED";
export type StatusTone = "success" | "danger" | "warning" | "neutral";

export interface LabelInfo {
  readonly name: string;
  readonly color: string | null;
}

export interface CheckSummary {
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  readonly pending: number;
}

export interface CompareInfo {
  readonly aheadBy: number;
  readonly behindBy: number;
}

export interface PullRequestInfo {
  readonly number: number;
  readonly url: string;
  readonly state: PullRequestState;
  readonly title: string;
  readonly isDraft: boolean;
  readonly mergeable: PullRequestMergeable;
  readonly reviewDecision: PullRequestReviewDecision;
  readonly checks: CheckSummary;
  readonly additions: number;
  readonly deletions: number;
  readonly changedFiles: number;
  readonly commitCount: number;
  readonly baseRefName: string;
  readonly headRefName: string;
  readonly aheadBy: number | null;
  readonly behindBy: number | null;
  readonly labels: readonly LabelInfo[];
}

export interface IssueInfo {
  readonly closed: boolean | null;
  readonly title: string;
  readonly labels: readonly LabelInfo[];
}

export function parseLabelColor(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const hex = value.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    return `#${hex
      .split("")
      .map((char) => `${char}${char}`)
      .join("")
      .toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    return `#${hex.toLowerCase()}`;
  }
  return null;
}

export function parseLabels(value: unknown): LabelInfo[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const labels = new Map<string, LabelInfo>();
  for (const item of value) {
    const name =
      typeof item === "string"
        ? item
        : isRecord(item) && typeof item.name === "string"
          ? item.name
          : "";
    const trimmed = name.trim();
    if (!trimmed) {
      continue;
    }
    const color = isRecord(item) ? parseLabelColor(item.color) : null;
    const existing = labels.get(trimmed);
    if (!existing || (!existing.color && color)) {
      labels.set(trimmed, { name: trimmed, color: color ?? existing?.color ?? null });
    }
  }
  return [...labels.values()];
}

export function labelTextColor(color: string | null): string {
  const normalized = parseLabelColor(color);
  if (!normalized) {
    return "#ffffff";
  }
  const value = normalized.slice(1);
  const channels = [0, 2, 4].map(
    (offset) => Number.parseInt(value.slice(offset, offset + 2), 16) / 255,
  );
  const [r, g, b] = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const contrastWithBlack = (luminance + 0.05) / 0.05;
  const contrastWithWhite = 1.05 / (luminance + 0.05);
  return contrastWithBlack >= contrastWithWhite ? "#000000" : "#ffffff";
}

const ISSUE_BRANCH = /^[a-z][a-z0-9-]*\/(\d+)-[a-z0-9][a-z0-9._-]*$/;
const REPO_SEGMENT = /^[A-Za-z0-9_.-]+$/;
const GITHUB_PR_URL = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)$/;
const SCHEME_REMOTE = /^(?:git\+)?(https?|ssh|git):\/\/(?:[^@/]+@)?([^/]+)\/(.+)$/i;
const SCP_REMOTE = /^(?:[^@/]+@)?github\.com:(.+)$/i;
const GITHUB_PULL_PATH = /^\/([^/]+)\/([^/]+)\/pull\/[1-9]\d*$/;
const GITHUB_ISSUE_PATH = /^\/([^/]+)\/([^/]+)\/issues\/[1-9]\d*$/;

function normalizeGitHubRepo(repo: string): string | null {
  const segments = repo.split("/");
  if (segments.length !== 2) {
    return null;
  }
  const [owner, name] = segments;
  if (
    !owner ||
    !name ||
    owner === "." ||
    owner === ".." ||
    name === "." ||
    name === ".." ||
    !REPO_SEGMENT.test(owner) ||
    !REPO_SEGMENT.test(name)
  ) {
    return null;
  }
  return `${owner}/${name}`;
}

function parseGitHubPrUrl(url: unknown): { repo: string; number: number } | null {
  if (typeof url !== "string") {
    return null;
  }
  const match = GITHUB_PR_URL.exec(url);
  if (!match) {
    return null;
  }
  const repo = normalizeGitHubRepo(match[1]);
  const number = Number(match[2]);
  if (!repo || !Number.isSafeInteger(number) || number <= 0) {
    return null;
  }
  return { repo, number };
}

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
  return normalizeGitHubRepo(`${owner}/${repoName}`);
}

function normalizeRepoPath(rawPath: string): string | null {
  const path = rawPath
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+/, "");
  const segments = path.split("/").filter(Boolean);
  if (segments.length !== 2) {
    return null;
  }
  if (segments.some((segment) => segment === "." || segment === ".." || /\s|\\/.test(segment))) {
    return null;
  }
  return cleanRepo(segments[0], segments[1]);
}

export function parseRemoteUrl(remote: unknown): string | null {
  if (typeof remote !== "string") {
    return null;
  }
  const value = remote.trim();
  if (!value) {
    return null;
  }
  const scheme = SCHEME_REMOTE.exec(value);
  if (scheme) {
    const protocol = scheme[1]?.toLowerCase();
    const rawHost = scheme[2]?.toLowerCase();
    if (!protocol || !rawHost) {
      return null;
    }
    const host =
      protocol === "https" || protocol === "http" ? rawHost : rawHost.replace(/:\d+$/, "");
    if (host !== "github.com") {
      return null;
    }
    return normalizeRepoPath(scheme[3]);
  }
  const scp = SCP_REMOTE.exec(value);
  if (!scp) {
    return null;
  }
  return normalizeRepoPath(scp[1]);
}

export function issueUrl(repo: string, number: number): string {
  return `https://github.com/${repo}/issues/${number}`;
}

export function isMergedPullRequest(pullRequest: PullRequestInfo | null | undefined): boolean {
  return pullRequest?.state === "MERGED";
}

/** A merged pull request is no longer active on its branch in the GitHub panel. */
export function visiblePullRequest(
  pullRequest: PullRequestInfo | null | undefined,
): PullRequestInfo | null {
  if (!pullRequest || isMergedPullRequest(pullRequest)) {
    return null;
  }
  return pullRequest;
}

export interface GitHubActionLinks {
  readonly pullRequestUrl: string | null;
  readonly issueUrl: string | null;
}

function validGitHubLink(value: unknown, path: RegExp): string | null {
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
  if (url.hostname.toLowerCase() !== "github.com" || url.port || url.search || url.hash) {
    return null;
  }
  const match = path.exec(url.pathname);
  return match && normalizeGitHubRepo(`${match[1]}/${match[2]}`) ? trimmed : null;
}

export function githubActionLinks(
  branch: string | null | undefined,
  pullRequestUrl: string | null | undefined,
  linkedIssueUrl: string | null | undefined,
): GitHubActionLinks {
  if (typeof branch !== "string" || branch.trim().length === 0) {
    return { pullRequestUrl: null, issueUrl: null };
  }
  return {
    pullRequestUrl: validGitHubLink(pullRequestUrl, GITHUB_PULL_PATH),
    issueUrl: validGitHubLink(linkedIssueUrl, GITHUB_ISSUE_PATH),
  };
}

export function compareArgs(repo: string, base: string, head: string): string[] {
  return ["api", `repos/${repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`];
}

export function pullRequestRepo(url: unknown): string | null {
  return parseGitHubPrUrl(url)?.repo ?? null;
}

const PULL_REQUEST_FIELDS =
  "number,url,state,labels,title,isDraft,mergeable,reviewDecision,statusCheckRollup,additions,deletions,changedFiles,commits,baseRefName,headRefName";

export function pullRequestArgs(branch: string): string[] {
  return [
    "pr",
    "list",
    "--head",
    branch,
    "--state",
    "all",
    "--json",
    PULL_REQUEST_FIELDS,
    "--limit",
    "1",
  ];
}

export interface KeyedTaskQueue {
  run(key: string, task: () => Promise<void>): Promise<void>;
  isRunning(key: string): boolean;
}

/**
 * Runs one task per key at a time. Calls made while a task is running queue the latest
 * task and resolve only after the queued work finishes, so callers can await a refresh
 * that was coalesced with an in-flight load.
 */
export function createKeyedTaskQueue(): KeyedTaskQueue {
  const running = new Map<string, Promise<void>>();
  const pendingTasks = new Map<string, () => Promise<void>>();
  const waiters = new Map<string, (() => void)[]>();

  function wait(key: string): Promise<void> {
    return new Promise((resolve) => {
      const list = waiters.get(key) ?? [];
      list.push(resolve);
      waiters.set(key, list);
    });
  }

  function finish(key: string) {
    const list = waiters.get(key);
    if (!list) {
      return;
    }
    waiters.delete(key);
    for (const resolve of list) {
      resolve();
    }
  }

  function run(key: string, task: () => Promise<void>): Promise<void> {
    if (running.has(key)) {
      pendingTasks.set(key, task);
      return wait(key);
    }
    const promise = (async () => {
      let current = task;
      try {
        while (true) {
          pendingTasks.delete(key);
          await Promise.resolve().then(current);
          const next = pendingTasks.get(key);
          if (!next) {
            break;
          }
          pendingTasks.delete(key);
          current = next;
        }
      } finally {
        running.delete(key);
        finish(key);
      }
    })();
    running.set(key, promise);
    return promise;
  }

  return {
    run,
    isRunning: (key) => running.has(key),
  };
}

/**
 * Directories whose GitHub data should refresh while the sidebar is open, such as after
 * a successful session execution or a GUI hot reload.
 */
export function refreshDirectoriesForVisibleSidebar(
  session: { readonly directory?: unknown } | null | undefined,
  regionOpen: boolean,
  knownDirectories: Iterable<string>,
): string[] {
  if (!regionOpen || !session) {
    return [];
  }

  const directories = new Set<string>();
  if (typeof session.directory === "string" && session.directory.length > 0) {
    directories.add(session.directory);
  }
  for (const directory of knownDirectories) {
    if (directory.length > 0) {
      directories.add(directory);
    }
  }
  return [...directories];
}

export function issueViewArgs(repo: string, number: number): string[] {
  return ["issue", "view", String(number), "--repo", repo, "--json", "state,labels,title"];
}

export function formatBranchLabel(branch: unknown): string {
  if (typeof branch !== "string") {
    return "detached";
  }
  const value = branch.trim();
  return value.length > 0 ? value : "detached";
}

export function summarizeChecks(value: unknown): CheckSummary {
  const checks = Array.isArray(value) ? value : [];
  let passed = 0;
  let failed = 0;
  let pending = 0;

  for (const check of checks) {
    if (!isRecord(check)) {
      pending++;
      continue;
    }
    const conclusion = readString(check.conclusion)?.toUpperCase();
    const state = readString(check.state)?.toUpperCase();
    if (conclusion) {
      if (conclusion === "SUCCESS" || conclusion === "NEUTRAL" || conclusion === "SKIPPED") {
        passed++;
      } else {
        failed++;
      }
    } else if (state) {
      if (state === "SUCCESS") {
        passed++;
      } else if (state === "FAILURE" || state === "ERROR") {
        failed++;
      } else {
        pending++;
      }
    } else {
      pending++;
    }
  }

  return { total: checks.length, passed, failed, pending };
}

export function parseCompare(output: unknown): CompareInfo | null {
  if (typeof output !== "string") {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(output) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(parsed)) {
    return null;
  }
  const { ahead_by: aheadBy, behind_by: behindBy } = parsed;
  if (
    typeof aheadBy !== "number" ||
    typeof behindBy !== "number" ||
    !Number.isFinite(aheadBy) ||
    !Number.isFinite(behindBy)
  ) {
    return null;
  }
  return {
    aheadBy: Math.max(0, Math.round(aheadBy)),
    behindBy: Math.max(0, Math.round(behindBy)),
  };
}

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
  const record = first as {
    url?: unknown;
    state?: unknown;
    labels?: unknown;
    title?: unknown;
    isDraft?: unknown;
    mergeable?: unknown;
    reviewDecision?: unknown;
    statusCheckRollup?: unknown;
    additions?: unknown;
    deletions?: unknown;
    changedFiles?: unknown;
    commits?: unknown;
    baseRefName?: unknown;
    headRefName?: unknown;
  };
  const { url, state, labels } = record;
  if (typeof url !== "string") {
    return null;
  }
  const parsedUrl = parseGitHubPrUrl(url);
  if (!parsedUrl) {
    return null;
  }
  const number = parsedUrl.number;
  const mergeable: PullRequestMergeable =
    record.mergeable === "MERGEABLE" ||
    record.mergeable === "CONFLICTING" ||
    record.mergeable === "UNKNOWN"
      ? record.mergeable
      : "UNKNOWN";
  const reviewDecision: PullRequestReviewDecision =
    record.reviewDecision === "APPROVED" ||
    record.reviewDecision === "CHANGES_REQUESTED" ||
    record.reviewDecision === "REVIEW_REQUIRED"
      ? record.reviewDecision
      : "";
  const commitCount = Array.isArray(record.commits)
    ? record.commits.length
    : Math.max(0, Math.round(safeNumber(record.commits)));

  return {
    number,
    url,
    state: state === "MERGED" || state === "CLOSED" ? state : "OPEN",
    title: readString(record.title) ?? "",
    isDraft: record.isDraft === true,
    mergeable,
    reviewDecision,
    checks: summarizeChecks(record.statusCheckRollup),
    additions: Math.max(0, Math.round(safeNumber(record.additions))),
    deletions: Math.max(0, Math.round(safeNumber(record.deletions))),
    changedFiles: Math.max(0, Math.round(safeNumber(record.changedFiles))),
    commitCount,
    baseRefName: readString(record.baseRefName) ?? "",
    headRefName: readString(record.headRefName) ?? "",
    aheadBy: null,
    behindBy: null,
    labels: parseLabels(labels),
  };
}

export function parseIssueInfo(output: unknown): IssueInfo | null {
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
  const record = parsed as { state?: unknown; labels?: unknown; title?: unknown };
  const closed = record.state === "CLOSED" ? true : record.state === "OPEN" ? false : null;
  return { closed, title: readString(record.title) ?? "", labels: parseLabels(record.labels) };
}

export function formatCheckSummary(checks: CheckSummary): string {
  if (checks.total === 0) {
    return "None";
  }
  if (checks.failed > 0) {
    return `× ${checks.failed} failing`;
  }
  if (checks.pending > 0) {
    return `… ${checks.pending} pending`;
  }
  return `✓ ${checks.passed}/${checks.total}`;
}

export function checkStatusTone(checks: CheckSummary): StatusTone {
  if (checks.total === 0) {
    return "neutral";
  }
  if (checks.failed > 0) {
    return "danger";
  }
  if (checks.pending > 0) {
    return "warning";
  }
  return "success";
}

export function isPullRequestQueryUnavailable(
  branchFailed: boolean,
  pullRequestFailed: boolean,
): boolean {
  return branchFailed || pullRequestFailed;
}

export function pullRequestLabel(pullRequest: PullRequestInfo | null, failed = false): string {
  if (!pullRequest) {
    return failed ? "Unavailable" : "None";
  }
  const draft = pullRequest.state === "OPEN" && pullRequest.isDraft ? " · draft" : "";
  return `#${pullRequest.number} (${pullRequest.state.toLowerCase()}${draft})`;
}

export function formatIssueLabel(
  issueNumber: number | null,
  issue: IssueInfo | null | undefined,
  failed = false,
): string {
  if (failed) {
    return "Unavailable";
  }
  if (issueNumber === null) {
    return "None";
  }
  if (!issue) {
    return `#${issueNumber} (loading)`;
  }
  if (issue.closed === true) {
    return `#${issueNumber} (closed)`;
  }
  if (issue.closed === false) {
    return `#${issueNumber} (open)`;
  }
  return `#${issueNumber} (unknown)`;
}

export function mergeStatusLabel(pullRequest: PullRequestInfo | null, failed = false): string {
  if (!pullRequest) {
    return failed ? "Unavailable" : "None";
  }
  if (pullRequest.state === "MERGED") {
    return "Merged";
  }
  if (pullRequest.state === "CLOSED") {
    return "Closed";
  }
  if (pullRequest.isDraft) {
    return "Draft";
  }
  if (pullRequest.mergeable === "CONFLICTING") {
    return "Conflicts";
  }
  if (pullRequest.reviewDecision === "CHANGES_REQUESTED") {
    return "Changes requested";
  }
  if (pullRequest.reviewDecision === "APPROVED") {
    return "Approved";
  }
  if (pullRequest.reviewDecision === "REVIEW_REQUIRED") {
    return "Review required";
  }
  if (pullRequest.mergeable === "MERGEABLE") {
    return "Ready to merge";
  }
  return "Checking";
}

export function mergeStatusTone(pullRequest: PullRequestInfo | null): StatusTone {
  if (pullRequest?.state !== "OPEN") {
    return "neutral";
  }
  if (pullRequest.isDraft) {
    return "warning";
  }
  if (
    pullRequest.mergeable === "CONFLICTING" ||
    pullRequest.reviewDecision === "CHANGES_REQUESTED"
  ) {
    return "danger";
  }
  if (pullRequest.reviewDecision === "APPROVED") {
    return "success";
  }
  if (pullRequest.mergeable === "MERGEABLE" && pullRequest.reviewDecision !== "REVIEW_REQUIRED") {
    return "success";
  }
  return "warning";
}

export function formatFileCount(value: number): string {
  const count = Math.max(0, Math.round(safeNumber(value)));
  return count === 1 ? "1 file" : `${formatInt(count)} files`;
}

export function formatCommitSummary(pullRequest: PullRequestInfo | null): string {
  if (!pullRequest) {
    return "None";
  }
  if (pullRequest.aheadBy !== null || pullRequest.behindBy !== null) {
    const ahead = pullRequest.aheadBy ?? 0;
    const behind = pullRequest.behindBy ?? 0;
    if (ahead === 0 && behind === 0) {
      return "Up to date";
    }
    const parts: string[] = [];
    if (ahead > 0) {
      parts.push(`${formatInt(ahead)} ahead`);
    }
    if (behind > 0) {
      parts.push(`${formatInt(behind)} behind`);
    }
    return parts.join(" · ");
  }
  if (pullRequest.commitCount > 0) {
    return `${formatInt(pullRequest.commitCount)} ${pullRequest.commitCount === 1 ? "commit" : "commits"}`;
  }
  return "None";
}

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
  return typeof repo === "string" ? normalizeGitHubRepo(repo) : null;
}
