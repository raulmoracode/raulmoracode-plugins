import { isAbsolute, resolve } from "node:path";

export const LABEL = "Open in VS Code";
export const APP_NAME = "Visual Studio Code";

export interface LaunchPlan {
  command: string;
  args: string[];
}

/**
 * Resolves the folder to open. An absolute subpath wins; a relative subpath is
 * resolved against the session directory. Without a subpath the directory is
 * the target.
 */
export function resolveTargetPath(subpath: unknown, directory: unknown): string | undefined {
  const relative = typeof subpath === "string" ? subpath.trim() : "";
  const base = typeof directory === "string" ? directory.trim() : "";

  if (relative) {
    if (isAbsolute(relative)) {
      return relative;
    }
    return base ? resolve(base, relative) : undefined;
  }

  return base || undefined;
}

/**
 * Builds the macOS launch command. The `code` CLI is preferred when a path to
 * it is provided; otherwise the app is opened through `open`.
 */
export function launchPlan(targetPath: string, codeCLIPath?: string): LaunchPlan {
  const cli = typeof codeCLIPath === "string" ? codeCLIPath.trim() : "";

  if (cli) {
    return { command: cli, args: [targetPath] };
  }

  return { command: "open", args: ["-a", APP_NAME, targetPath] };
}

export function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = message.trim();

  return trimmed ? `VS Code: ${trimmed}` : "VS Code: could not open the session folder";
}
