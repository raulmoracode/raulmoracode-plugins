import { createTimeoutBudget } from "./desktop";

export const LABEL = "Open in VS Code";
export const LABEL_BUSY = "Opening…";
export const COMMAND_TIMEOUT_SECONDS = 10;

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
 * POSIX path is accepted; without one the target is undefined.
 */
export function resolveTargetPath(directory: unknown): string | undefined {
  if (typeof directory !== "string") {
    return undefined;
  }

  const trimmed = directory.trim();
  return trimmed && isAbsolutePath(trimmed) ? trimmed : undefined;
}

/** Launch steps in fallback order: the `code` CLI, then the VS Code application. */
export function launchSteps(targetPath: string): readonly LaunchStep[] {
  return [
    { program: "code", args: [targetPath] },
    { program: "open", args: ["-a", "Visual Studio Code", targetPath] },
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
  return "VS Code: could not open the session folder. Check that Visual Studio Code is installed.";
}
