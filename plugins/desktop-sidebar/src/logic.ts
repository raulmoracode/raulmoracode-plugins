export interface TokenUsage {
  readonly input: number;
  readonly output: number;
  readonly reasoning: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

export function safeNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export function formatInt(value: number): string {
  const rounded = Math.max(0, Math.round(safeNumber(value)));
  return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function formatMoney(value: number): string {
  const amount = Math.max(0, safeNumber(value));
  if (amount === 0) {
    return "$0.00";
  }
  if (amount < 0.01) {
    return "<$0.01";
  }
  if (amount < 1) {
    return `$${amount.toFixed(3)}`;
  }
  return `$${amount.toFixed(2)}`;
}

export function contextPercent(tokens: number, contextWindow: number): number {
  if (!Number.isFinite(tokens) || !Number.isFinite(contextWindow) || contextWindow <= 0) {
    return 0;
  }
  return Math.round((Math.max(0, tokens) / contextWindow) * 100);
}

export function sessionContextTokens(usage: unknown): number {
  if (!usage || typeof usage !== "object") {
    return 0;
  }
  const value = usage as {
    input?: unknown;
    output?: unknown;
    reasoning?: unknown;
    cacheRead?: unknown;
    cacheWrite?: unknown;
  };
  return (
    safeNumber(value.input) +
    safeNumber(value.output) +
    safeNumber(value.reasoning) +
    safeNumber(value.cacheRead) +
    safeNumber(value.cacheWrite)
  );
}

export interface UsageMessage {
  id?: unknown;
  cost?: unknown;
  tokens?: unknown;
  model?: { id?: unknown };
}

export interface ModelUsage {
  model: string;
  tokens: number;
  cost: number;
}

export interface UsageSummary {
  totalTokens: number;
  totalCost: number;
  hasCost: boolean;
  hasPerModelCost: boolean;
  perModel: ModelUsage[];
}

function property(source: unknown, key: string): unknown {
  if (!source || typeof source !== "object") {
    return undefined;
  }
  return (source as Record<string, unknown>)[key];
}

function positiveNumber(value: unknown): number | null {
  const parsed = safeNumber(value);
  return parsed > 0 ? parsed : null;
}

export function readCost(source: unknown): { value: number; present: boolean } {
  const cost = positiveNumber(property(source, "cost"));
  if (cost === null) {
    return { value: 0, present: false };
  }
  return { value: cost, present: true };
}

export function messageTokens(tokens: unknown): number {
  if (!tokens || typeof tokens !== "object") {
    return 0;
  }
  const value = tokens as {
    input?: unknown;
    output?: unknown;
    reasoning?: unknown;
    cache?: { write?: unknown };
  };
  return (
    safeNumber(value.input) +
    safeNumber(value.output) +
    safeNumber(value.reasoning) +
    safeNumber(value.cache?.write)
  );
}

export function sessionUsageTokens(usage: unknown) {
  return {
    input: property(usage, "input"),
    output: property(usage, "output"),
    reasoning: property(usage, "reasoning"),
    cache: { write: property(usage, "cacheWrite") },
  };
}

export function aggregateUsage(messages: readonly UsageMessage[], session: unknown): UsageSummary {
  const tokenTotals = new Map<string, number>();
  const costTotals = new Map<string, number>();
  const seen = new Set<string>();
  let breakdownTokenTotal = 0;
  let breakdownCostTotal = 0;
  let hasBreakdownCost = false;

  for (const message of messages) {
    const id = message?.id;
    if (typeof id === "string") {
      if (seen.has(id)) {
        continue;
      }
      seen.add(id);
    }

    const tokenCount = messageTokens(message?.tokens);
    const messageCost = readCost(message);
    if (tokenCount <= 0 && !messageCost.present) {
      continue;
    }

    const modelID = message?.model?.id;
    const model = typeof modelID === "string" && modelID.length > 0 ? modelID : "unknown";

    if (tokenCount > 0) {
      breakdownTokenTotal += tokenCount;
      tokenTotals.set(model, (tokenTotals.get(model) ?? 0) + tokenCount);
    }

    if (messageCost.present) {
      hasBreakdownCost = true;
      breakdownCostTotal += messageCost.value;
      costTotals.set(model, (costTotals.get(model) ?? 0) + messageCost.value);
    }
  }

  const perModel = [...new Set([...tokenTotals.keys(), ...costTotals.keys()])]
    .map((model) => ({
      model,
      tokens: tokenTotals.get(model) ?? 0,
      cost: costTotals.get(model) ?? 0,
    }))
    .sort((a, b) => b.tokens - a.tokens || b.cost - a.cost);

  const sessionTokens = messageTokens(property(session, "tokens"));
  const sessionCost = readCost(session);
  const totalTokens = breakdownTokenTotal > 0 ? breakdownTokenTotal : sessionTokens;
  const totalCost = hasBreakdownCost ? breakdownCostTotal : sessionCost.value;

  return {
    totalTokens,
    totalCost,
    hasCost: hasBreakdownCost || sessionCost.present,
    hasPerModelCost: costTotals.size > 0,
    perModel,
  };
}

export function shortModelLabel(label: string): string {
  if (label.length <= 28) {
    return label;
  }
  return `${label.slice(0, 25)}...`;
}

export function formatModelTotals(tokens: number, cost: number, showCost: boolean): string {
  if (showCost && cost > 0) {
    return `${formatInt(tokens)} (${formatMoney(cost)})`;
  }
  return formatInt(tokens);
}

export const MAX_SKILLS = 20;

export interface SkillRef {
  readonly id?: string;
  readonly name: string;
}

export interface SkillsState {
  readonly skills: readonly SkillRef[];
  readonly turnID?: string;
}

export function emptyState(): SkillsState {
  return { skills: [] };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function parseSkill(value: unknown): SkillRef | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const name = readString(value.name) ?? readString(value.skill);
  if (!name) {
    return undefined;
  }
  const id = readString(value.skill) ?? readString(value.id);
  return id ? { id, name } : { name };
}

export function parseActivation(
  data: unknown,
): { readonly sessionID: string; readonly skill: SkillRef } | undefined {
  if (!isRecord(data) || typeof data.sessionID !== "string") {
    return undefined;
  }
  const skill = parseSkill(data);
  if (!skill) {
    return undefined;
  }
  return { sessionID: data.sessionID, skill };
}

export function addSkill(state: SkillsState, value: unknown): SkillsState {
  const skill = parseSkill(value);
  if (!skill) {
    return state;
  }
  const index = state.skills.findIndex((entry) => entry.name === skill.name);
  if (index >= 0) {
    const existing = state.skills[index];
    if (existing && !existing.id && skill.id) {
      const skills = state.skills.slice();
      skills[index] = { ...existing, id: skill.id };
      return { ...state, skills };
    }
    return state;
  }
  if (state.skills.length >= MAX_SKILLS) {
    return state;
  }
  return { ...state, skills: [...state.skills, skill] };
}

function skillFromToolPart(part: unknown): SkillRef | undefined {
  if (!isRecord(part) || part.type !== "tool" || part.name !== "skill") {
    return undefined;
  }
  const state = part.state;
  if (!isRecord(state) || state.status !== "completed") {
    return undefined;
  }
  const input = state.input;
  if (!isRecord(input)) {
    return undefined;
  }
  const id = readString(input.id) ?? readString(input.skill);
  return id ? { id, name: id } : undefined;
}

export function seedFromMessages(state: SkillsState, messages: unknown): SkillsState {
  const list = Array.isArray(messages) ? messages : [];
  let userIndex = -1;
  for (let index = list.length - 1; index >= 0; index--) {
    const message = list[index];
    if (isRecord(message) && message.type === "user") {
      userIndex = index;
      break;
    }
  }

  if (userIndex < 0) {
    return state;
  }

  let next = state;
  const user = list[userIndex];
  const turnID = isRecord(user) && typeof user.id === "string" ? user.id : undefined;
  if (turnID !== undefined) {
    if (next.turnID === undefined) {
      next = { ...next, turnID };
    } else if (next.turnID !== turnID) {
      next = { ...emptyState(), turnID };
    }
  }
  if (isRecord(user) && Array.isArray(user.skills)) {
    for (const skill of user.skills) {
      next = addSkill(next, skill);
    }
  }
  for (let index = userIndex + 1; index < list.length; index++) {
    const message = list[index];
    if (!isRecord(message)) {
      continue;
    }
    if (message.type === "skill") {
      next = addSkill(next, message);
      continue;
    }
    if (message.type !== "assistant" || !Array.isArray(message.content)) {
      continue;
    }
    for (const part of message.content) {
      const skill = skillFromToolPart(part);
      if (skill) {
        next = addSkill(next, skill);
      }
    }
  }
  return next;
}

export function visibleSkills(
  state: SkillsState,
  ignore: readonly string[] = [],
  running = true,
): readonly SkillRef[] {
  if (!running) {
    return [];
  }
  const ignored = new Set(ignore);
  return state.skills.filter((skill) => !ignored.has(skill.name)).slice(0, MAX_SKILLS);
}

export function parseIgnore(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const names = new Set<string>();
  for (const item of value) {
    const name = readString(item);
    if (name) {
      names.add(name);
    }
  }
  return [...names];
}

const ORCHESTRATOR_SKILL = "raulmoracode-mode";

export function hiddenSkills(configured: readonly string[], showOrchestrator: boolean): string[] {
  const names = new Set(configured);
  if (!showOrchestrator) {
    names.add(ORCHESTRATOR_SKILL);
  }
  return [...names];
}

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
const GITHUB_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const GITHUB_PR_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/pull\/(\d+)$/;
const SCHEME_REMOTE = /^(?:git\+)?(https?|ssh|git):\/\/(?:[^@/]+@)?([^/]+)\/(.+)$/i;
const SCP_REMOTE = /^(?:[^@/]+@)?github\.com:(.+)$/i;
const GITHUB_PULL_PATH = /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/pull\/[1-9]\d*$/;
const GITHUB_ISSUE_PATH = /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/issues\/[1-9]\d*$/;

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
  return path.test(url.pathname) ? trimmed : null;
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
  if (typeof url !== "string") {
    return null;
  }
  const match = GITHUB_PR_URL.exec(url);
  return match ? match[1] : null;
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

export const MAX_OPEN_PULL_REQUESTS = 100;

export interface OpenPullRequest {
  readonly number: number;
  readonly title: string;
  readonly headRefName: string;
  readonly isCrossRepository: boolean;
}

export function openPullRequestsArgs(): string[] {
  return [
    "pr",
    "list",
    "--state",
    "open",
    "--limit",
    String(MAX_OPEN_PULL_REQUESTS),
    "--json",
    "number,title,headRefName,isCrossRepository",
  ];
}

export function checkoutPullRequestArgs(number: number): string[] {
  return ["pr", "checkout", String(number)];
}

export function parseOpenPullRequests(output: unknown): OpenPullRequest[] | null {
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

  const pullRequests: OpenPullRequest[] = [];
  const seen = new Set<number>();
  for (const item of parsed) {
    if (!isRecord(item)) {
      continue;
    }
    const number = item.number;
    if (
      typeof number !== "number" ||
      !Number.isSafeInteger(number) ||
      number <= 0 ||
      seen.has(number)
    ) {
      continue;
    }
    seen.add(number);
    pullRequests.push({
      number,
      title: readString(item.title) ?? `#${number}`,
      headRefName: readString(item.headRefName) ?? "",
      isCrossRepository: item.isCrossRepository === true,
    });
  }
  return pullRequests;
}

export function otherOpenPullRequests(
  pullRequests: readonly OpenPullRequest[],
  currentNumber: number | null,
  branch: string | null | undefined,
): OpenPullRequest[] {
  const currentBranch = typeof branch === "string" ? branch.trim() : "";
  return pullRequests.filter(
    (pullRequest) =>
      pullRequest.number !== currentNumber &&
      !(
        !pullRequest.isCrossRepository &&
        currentBranch.length > 0 &&
        pullRequest.headRefName === currentBranch
      ),
  );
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
  const match = GITHUB_PR_URL.exec(url);
  const number = match ? Number(match[2]) : NaN;
  if (!match || !Number.isSafeInteger(number) || number <= 0) {
    return null;
  }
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
): string {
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
  if (!pullRequest || pullRequest.state !== "OPEN") {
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
  return typeof repo === "string" && GITHUB_REPO.test(repo) ? repo : null;
}
