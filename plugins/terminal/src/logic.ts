import { createTimeoutBudget } from "./desktop";

export const LABEL = "Open in Terminal";
export const LABEL_BUSY = "Opening…";
export const COMMAND_TIMEOUT_SECONDS = 10;
export const ITERM_BRANCH_VARIABLE = "user.RAULMORACODE_BRANCH";
export const ITERM_SCRIPT = [
  "on run argv",
  "  set targetPath to item 1 of argv",
  '  set wasRunning to (application "iTerm" is running)',
  '  set targetBranch to ""',
  "  try",
  '    set targetBranch to do shell script "git -C " & quoted form of targetPath & " branch --show-current"',
  "  on error",
  '    set targetBranch to ""',
  "  end try",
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
  '              set branchMatches to (targetBranch is "")',
  "              if not branchMatches then",
  "                try",
  "                  tell s",
  `                    set sessionBranch to (variable named "${ITERM_BRANCH_VARIABLE}")`,
  "                  end tell",
  "                  set branchMatches to (sessionBranch is targetBranch)",
  "                on error",
  "                  set branchMatches to false",
  "                end try",
  "              end if",
  "              if branchMatches then",
  "                tell w to select",
  "                tell t to select",
  "                tell s to select",
  "                return",
  "              end if",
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
  '      if targetBranch is not "" then',
  `        set variable named "${ITERM_BRANCH_VARIABLE}" to targetBranch`,
  "      end if",
  '      write text ("cd " & quoted form of targetPath)',
  "    end tell",
  "  end tell",
  "end run",
].join("\n");

export interface LaunchStep {
  readonly program: string;
  readonly args: readonly string[];
}

export type LaunchRunner = (
  step: LaunchStep,
  timeoutSeconds: number,
) => Promise<{ readonly ok: boolean }>;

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

/**
 * Arguments for `osascript` focusing an existing iTerm2 session at the target
 * path, or opening a new iTerm2 window when none matches.
 */
export function iTermLaunchArgs(targetPath: string): string[] {
  return ["-e", ITERM_SCRIPT, targetPath];
}

/** Arguments for `open` to launch the macOS Terminal fallback at the target path. */
export function terminalLaunchArgs(targetPath: string): string[] {
  return ["-a", "Terminal", targetPath];
}

/** Launch steps in fallback order: iTerm2 via AppleScript, then macOS Terminal. */
export function launchSteps(targetPath: string): readonly LaunchStep[] {
  return [
    { program: "osascript", args: iTermLaunchArgs(targetPath) },
    { program: "open", args: terminalLaunchArgs(targetPath) },
  ];
}

/**
 * Runs the launch steps in order until one succeeds, sharing one total timeout
 * budget across attempts. A rejected step propagates instead of triggering the
 * fallback, which is reserved for non-ok results.
 */
export async function launchWithFallback(
  targetPath: string,
  run: LaunchRunner,
  totalTimeoutSeconds = COMMAND_TIMEOUT_SECONDS,
  now: () => number = Date.now,
): Promise<boolean> {
  const budget = createTimeoutBudget(totalTimeoutSeconds, now);
  for (const step of launchSteps(targetPath)) {
    const timeoutSeconds = budget.remaining();
    if (timeoutSeconds === null) {
      return false;
    }
    const result = await run(step, timeoutSeconds);
    if (result.ok) {
      return true;
    }
  }
  return false;
}

export function buttonHelp(isBusy: boolean): string {
  return isBusy ? LABEL_BUSY : LABEL;
}

export function formatError(_error?: unknown): string {
  return "Terminal: could not open the session folder. Check that iTerm2 or Terminal is available.";
}
