export {
  parseGhRepoUrl,
  parseRemoteUrl,
  repositoryPageUrl,
  resolveRepositoryUrl,
} from "./desktop";

import { repositoryPageUrl } from "./desktop";

export const LABEL = "Open pull requests";
export const LABEL_BUSY = "Opening…";

export function buttonHelp(isBusy: boolean): string {
  return isBusy ? LABEL_BUSY : LABEL;
}

/** Builds the project pull requests page URL from a normalized repository URL. */
export function pullRequestsUrl(repositoryUrl: unknown): string | null {
  return repositoryPageUrl(repositoryUrl, "pulls");
}

export function formatError(_error?: unknown): string {
  return "Pull requests: could not open the pull requests page. Check that the folder has a web remote and that git or gh is available.";
}
