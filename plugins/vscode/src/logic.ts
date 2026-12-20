export const LABEL = "Open in VS Code";

function isAbsolutePath(value: string): boolean {
  return value.startsWith("/");
}

/**
 * Resolves the folder to open from the session directory. Only an absolute
 * POSIX path is accepted; without one the target is undefined.
 */
export function resolveTargetPath(directory: unknown): string | undefined {
  if (typeof directory !== "string") {
    return undefined;
  }

  const trimmed = directory.trim();
  return trimmed && isAbsolutePath(trimmed) ? trimmed : undefined;
}

export function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = message.trim();

  return trimmed ? `VS Code: ${trimmed}` : "VS Code: could not open the session folder";
}
