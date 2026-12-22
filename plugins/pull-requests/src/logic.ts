export {
  ACTION_BUSY_LABEL as LABEL_BUSY,
  buttonHelp,
  parseGhRepoUrl,
  parseRemoteUrl,
  registerRepositoryActionSlot,
  repositoryPageUrl,
  resolveRepositoryUrl,
} from "./desktop";

import { repositoryPageUrl } from "./desktop";

export const LABEL = "Open pull requests";

/** Builds the project pull requests page URL from a normalized repository URL. */
export function pullRequestsUrl(repositoryUrl: unknown): string | null {
  return repositoryPageUrl(repositoryUrl, "pulls");
}

export function formatError(_error?: unknown): string {
  return "Pull requests: could not open the pull requests page. Check that the folder has a web remote and that git or gh is available.";
}
