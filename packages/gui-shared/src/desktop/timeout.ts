export interface TimeoutBudget {
  /** Remaining time in seconds, or null once the budget is exhausted. */
  remaining(): number | null;
}

/**
 * Creates a single timeout budget shared by sequential command attempts. Each
 * attempt receives the time still remaining instead of its own full timeout.
 */
export function createTimeoutBudget(
  totalSeconds: number,
  now: () => number = Date.now,
): TimeoutBudget {
  const deadline = now() + totalSeconds * 1000;
  return {
    remaining() {
      const remainingMs = deadline - now();
      return remainingMs > 0 ? remainingMs / 1000 : null;
    },
  };
}
