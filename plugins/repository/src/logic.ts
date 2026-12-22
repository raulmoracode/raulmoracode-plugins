export type { CommandResult, CommandRunner } from "./desktop";
export { parseGhRepoUrl, parseRemoteUrl, resolveRepositoryUrl } from "./desktop";

export const LABEL = "Open repository";
export const LABEL_BUSY = "Opening…";

export function buttonHelp(isBusy: boolean): string {
  return isBusy ? LABEL_BUSY : LABEL;
}

export function formatError(_error?: unknown): string {
  return "Repository: could not open the project repository. Check that the folder has a web remote and that git or gh is available.";
}
