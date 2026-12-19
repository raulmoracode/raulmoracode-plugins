export const BAR_WIDTH = 24;

export function safeNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export function outputTokens(tokens: unknown): number {
  if (!tokens || typeof tokens !== "object") {
    return 0;
  }
  return safeNumber((tokens as { output?: unknown }).output);
}

/**
 * Token count of a Desktop `Session.usage`: the same formula as
 * `messageTokenCount`, with the flat cache fields the Desktop API exposes.
 */
export function sessionContextTokens(usage: unknown): number {
  if (!usage || typeof usage !== "object") {
    return 0;
  }

  const value = usage as {
    input?: unknown;
    output?: unknown;
    reasoning?: unknown;
    cacheRead?: unknown;
    cacheWrite?: unknown;
  };

  return (
    safeNumber(value.input) +
    safeNumber(value.output) +
    safeNumber(value.reasoning) +
    safeNumber(value.cacheRead) +
    safeNumber(value.cacheWrite)
  );
}

export function messageTokenCount(tokens: unknown): number {
  if (!tokens || typeof tokens !== "object") {
    return 0;
  }

  const value = tokens as {
    input?: unknown;
    output?: unknown;
    reasoning?: unknown;
    cache?: { read?: unknown; write?: unknown };
  };

  return (
    safeNumber(value.input) +
    safeNumber(value.output) +
    safeNumber(value.reasoning) +
    safeNumber(value.cache?.read) +
    safeNumber(value.cache?.write)
  );
}

export function contextPercent(tokens: number, contextWindow: number): number {
  if (!Number.isFinite(tokens) || !Number.isFinite(contextWindow) || contextWindow <= 0) {
    return 0;
  }
  return Math.round((Math.max(0, tokens) / contextWindow) * 100);
}

export function buildBar(percent: number): { bar: string; clamped: number } {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const filled = Math.max(0, Math.min(BAR_WIDTH, Math.round((clamped / 100) * BAR_WIDTH)));

  return {
    bar: `${"█".repeat(filled)}${"░".repeat(BAR_WIDTH - filled)}`,
    clamped,
  };
}

export function formatInt(value: number): string {
  const rounded = Math.max(0, Math.round(safeNumber(value)));
  return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function formatMoney(value: number): string {
  return `$${safeNumber(value).toFixed(2)}`;
}

/**
 * True when `directory` is the project root or a directory inside it.
 * The TUI keeps a plugin registered for the whole process, so every sidebar
 * contribution has to decide whether the current session belongs to its project.
 */
export function isWithinProject(directory: unknown, projectDirectory: string): boolean {
  if (typeof directory !== "string" || directory.length === 0) {
    return false;
  }

  const path = normalizeProjectPath(directory);
  const root = normalizeProjectPath(projectDirectory);
  return root.length > 0 && (path === root || path.startsWith(`${root}/`));
}

function normalizeProjectPath(value: string): string {
  return value.replace(/\\/g, "/").replace(/\/+$/, "");
}

/**
 * Resolves the project root from a TUI module URL. The TUI file lives at
 * `<project>/plugins/<name>/dist/tui.tsx` (or `src/index.tsx`); three levels
 * up is the project. Packages under node_modules fall back to the loading location.
 */
export function projectRootFrom(moduleUrl: unknown): string | null {
  if (typeof moduleUrl !== "string") {
    return null;
  }

  try {
    const url = new URL("../../..", moduleUrl);
    if (url.protocol !== "file:") {
      return null;
    }
    const decoded = decodeURIComponent(url.pathname).replace(/^\/([A-Za-z]:\/)/, "$1");
    const path = decoded.replace(/\/+$/, "");
    return path.length > 0 && !/(^|[/\\])node_modules([/\\]|$)/.test(path) ? path : null;
  } catch {
    return null;
  }
}
