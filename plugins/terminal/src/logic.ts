export const LABEL = "Open in Terminal";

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

/** Arguments passed to `open` to launch macOS Terminal at the target path. */
export function launchArgs(targetPath: string): string[] {
  return ["-a", "Terminal", targetPath];
}

export function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = message.trim();

  return trimmed ? `Terminal: ${trimmed}` : "Terminal: could not open the session folder";
}
