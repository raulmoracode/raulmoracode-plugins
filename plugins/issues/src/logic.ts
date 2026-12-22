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

export const LABEL = "Open issues";

/** Builds the project issues page URL from a normalized repository URL. */
export function issuesUrl(repositoryUrl: unknown): string | null {
  return repositoryPageUrl(repositoryUrl, "issues");
}

export function formatError(_error?: unknown): string {
  return "Issues: could not open the issues page. Check that the folder has a web remote and that git or gh is available.";
}
