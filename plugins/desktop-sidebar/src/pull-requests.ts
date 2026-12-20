import { isRecord, readString } from "./shared";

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

export function isCurrentPullRequestBranch(
  currentBranch: string | null | undefined,
  pullRequest: Pick<OpenPullRequest, "headRefName" | "isCrossRepository">,
): boolean {
  const branch = typeof currentBranch === "string" ? currentBranch.trim() : "";
  return (
    !pullRequest.isCrossRepository &&
    branch.length > 0 &&
    pullRequest.headRefName.length > 0 &&
    pullRequest.headRefName === branch
  );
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
