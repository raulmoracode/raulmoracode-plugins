export const LABEL = "Open in Terminal";
export const ITERM_SCRIPT = [
  "on run argv",
  "  set targetPath to item 1 of argv",
  '  set wasRunning to (application "iTerm" is running)',
  '  tell application "iTerm"',
  "    set hadWindows to ((count of windows) > 0)",
  "    activate",
  "    repeat with w in windows",
  "      repeat with t in tabs of w",
  "        repeat with s in sessions of t",
  "          try",
  "            tell s",
  '              set sessionPath to (variable named "path")',
  "            end tell",
  "            if sessionPath is targetPath then",
  "              tell w to select",
  "              tell t to select",
  "              tell s to select",
  "              return",
  "            end if",
  "          end try",
  "        end repeat",
  "      end repeat",
  "    end repeat",
  "    if ((not wasRunning) or (not hadWindows)) and ((count of windows) > 0) then",
  "      set newWindow to first window",
  "    else",
  "      set newWindow to (create window with default profile)",
  "    end if",
  "    tell current session of newWindow",
  '      write text ("cd " & quoted form of targetPath)',
  "    end tell",
  "  end tell",
  "end run",
].join("\n");

function isAbsolutePath(value: string): boolean {
  return value.startsWith("/");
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

/** Arguments for `osascript` opening a new iTerm2 window at the target path. */
export function iTermLaunchArgs(targetPath: string): string[] {
  return ["-e", ITERM_SCRIPT, targetPath];
}

/** Arguments for `open` to launch the macOS Terminal fallback at the target path. */
export function terminalLaunchArgs(targetPath: string): string[] {
  return ["-a", "Terminal", targetPath];
}

export function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = message.trim();

  return trimmed ? `Terminal: ${trimmed}` : "Terminal: could not open the session folder";
}
