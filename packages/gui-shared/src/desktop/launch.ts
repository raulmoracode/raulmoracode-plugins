import { createTimeoutBudget } from "./timeout";

/**
 * Resolves the folder to open from the session directory. Only an absolute
 * POSIX path is accepted; without one the target is undefined.
 */
export function resolveTargetPath(directory: unknown): string | undefined {
  if (typeof directory !== "string") {
    return undefined;
  }

  const trimmed = directory.trim();
  return trimmed.startsWith("/") ? trimmed : undefined;
}

export interface LaunchStep {
  readonly program: string;
  readonly args: readonly string[];
}

export type LaunchRunner = (
  step: LaunchStep,
  timeoutSeconds: number,
) => Promise<{ readonly ok: boolean }>;

/**
 * Runs the launch steps in order until one succeeds, sharing one total timeout
 * budget across attempts. A rejected step propagates instead of triggering the
 * fallback, which is reserved for non-ok results.
 */
export async function launchWithFallback(
  steps: readonly LaunchStep[],
  run: LaunchRunner,
  totalTimeoutSeconds: number,
  now: () => number = Date.now,
): Promise<boolean> {
  const budget = createTimeoutBudget(totalTimeoutSeconds, now);
  for (const step of steps) {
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
