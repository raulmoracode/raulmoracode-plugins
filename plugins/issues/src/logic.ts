export type { CommandResult, CommandRunner } from "./desktop";
export { parseGhRepoUrl, parseRemoteUrl, resolveRepositoryUrl } from "./desktop";

export const LABEL = "Open issues";
export const LABEL_BUSY = "Opening…";

const WEB_URL = /^https?:\/\/[^\s/@]+\/.+/;

export function buttonHelp(isBusy: boolean): string {
  return isBusy ? LABEL_BUSY : LABEL;
}

/** Builds the project issues page URL from a normalized repository URL. */
export function issuesUrl(repositoryUrl: unknown): string | null {
  if (typeof repositoryUrl !== "string") {
    return null;
  }

  const base = repositoryUrl.trim().replace(/\/+$/, "");
  if (!WEB_URL.test(base)) {
    return null;
  }

  return `${base}/issues`;
}

export function formatError(_error?: unknown): string {
  return "Issues: could not open the issues page. Check that the folder has a web remote and that git or gh is available.";
}
