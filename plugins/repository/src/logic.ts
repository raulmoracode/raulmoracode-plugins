export {
  ACTION_BUSY_LABEL as LABEL_BUSY,
  buttonHelp,
  parseGhRepoUrl,
  parseRemoteUrl,
  registerRepositoryActionSlot,
  resolveRepositoryUrl,
} from "./desktop";

export const LABEL = "Open repository";

export function formatError(_error?: unknown): string {
  return "Repository: could not open the project repository. Check that the folder has a web remote and that git or gh is available.";
}
