export const SELECTION_CONTRACT = "raulmoracode-pull-requests.selection";
export const MAX_OPEN_PULL_REQUESTS = 100;

export interface OpenPullRequest {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly repo: string;
}

export interface SelectedPullRequest {
  readonly repo: string;
  readonly number: number;
  readonly title: string;
}

const GITHUB_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const GITHUB_PR_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/pull\/(\d+)$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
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
    "number,title,url",
  ];
}

export function parseRepoFromPullRequestUrl(url: unknown): string | null {
  if (typeof url !== "string") {
    return null;
  }
  const match = GITHUB_PR_URL.exec(url);
  return match && GITHUB_REPO.test(match[1]) ? match[1] : null;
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
    const url = readString(item.url);
    if (
      typeof number !== "number" ||
      !Number.isSafeInteger(number) ||
      number <= 0 ||
      seen.has(number) ||
      !url
    ) {
      continue;
    }
    const match = GITHUB_PR_URL.exec(url);
    const repo = match ? match[1] : null;
    if (!match || !repo || Number(match[2]) !== number || !GITHUB_REPO.test(repo)) {
      continue;
    }
    seen.add(number);
    pullRequests.push({
      number,
      title: readString(item.title) ?? `#${number}`,
      url,
      repo,
    });
  }
  return pullRequests;
}

export function parseSelectedPullRequest(value: unknown): SelectedPullRequest | null {
  if (!isRecord(value)) {
    return null;
  }
  const repo = readString(value.repo);
  const number = value.number;
  if (
    !repo ||
    !GITHUB_REPO.test(repo) ||
    typeof number !== "number" ||
    !Number.isSafeInteger(number) ||
    number <= 0
  ) {
    return null;
  }
  return { repo, number, title: readString(value.title) ?? "" };
}
