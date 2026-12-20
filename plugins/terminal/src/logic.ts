export const LABEL = "Open in Terminal";
export const TERMINAL_APPS = ["iTerm2", "Terminal"] as const;

function isAbsolutePath(value: string): boolean {
  return value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value) || value.startsWith("\\\\");
}

/**
 * Resolves the folder to open from the session directory. Only an absolute
 * path is accepted; without one the target is undefined.
 */
export function resolveTargetPath(directory: unknown): string | undefined {
  if (typeof directory !== "string") {
    return undefined;
  }

  const trimmed = directory.trim();
  return trimmed && isAbsolutePath(trimmed) ? trimmed : undefined;
}

/** Arguments passed to `open` to launch the app at the target path. */
export function launchArgs(application: string, targetPath: string): string[] {
  return ["-a", application, targetPath];
}

export function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = message.trim();

  return trimmed ? `Terminal: ${trimmed}` : "Terminal: could not open the session folder";
}
