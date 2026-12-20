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

export type ContextTone = "accent" | "warning" | "error";

export interface ContextUsage {
  readonly tokens: number;
  readonly contextWindow: number;
  readonly percent: number;
}

export function contextTone(percent: number): ContextTone {
  if (!Number.isFinite(percent)) {
    return "accent";
  }
  if (percent >= 90) {
    return "error";
  }
  if (percent >= 70) {
    return "warning";
  }
  return "accent";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function selectContextUsage(messages: unknown, models: unknown): ContextUsage {
  const messageList = Array.isArray(messages) ? messages : [];
  const modelList = Array.isArray(models) ? models : [];

  for (let index = messageList.length - 1; index >= 0; index--) {
    const message = messageList[index];
    if (!isRecord(message) || message.type !== "assistant") {
      continue;
    }
    if (outputTokens(message.tokens) <= 0) {
      continue;
    }

    const tokens = messageTokenCount(message.tokens);
    const model = isRecord(message.model) ? message.model : {};
    const providerID = model.providerID;
    const modelID = model.id;
    const matched = modelList.find(
      (item) =>
        isRecord(item) &&
        item.providerID === providerID &&
        (item.id === modelID || item.modelID === modelID),
    );
    const contextWindow =
      isRecord(matched) && isRecord(matched.limit) ? safeNumber(matched.limit.context) : 0;

    return {
      tokens,
      contextWindow,
      percent: contextPercent(tokens, contextWindow),
    };
  }

  return { tokens: 0, contextWindow: 0, percent: 0 };
}

export function selectSessionCost(session: unknown, messages: unknown): number {
  const fromSession = isRecord(session) ? safeNumber(session.cost) : 0;
  if (fromSession > 0) {
    return fromSession;
  }

  if (!Array.isArray(messages)) {
    return 0;
  }

  let total = 0;
  for (const message of messages) {
    if (isRecord(message) && message.type === "assistant") {
      total += safeNumber(message.cost);
    }
  }
  return total;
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
  const amount = Math.max(0, safeNumber(value));
  return `$${amount.toFixed(2)}`;
}

/**
 * True when `directory` is the project root or a directory inside it.
 * The TUI keeps a plugin registered for the whole process, so every sidebar
 * contribution has to decide whether the current session belongs to its project.
 */
export function isWithinProject(directory: unknown, projectDirectory: unknown): boolean {
  const path = normalizeProjectPath(directory);
  const root = normalizeProjectPath(projectDirectory);
  return path !== null && root !== null && (path === root || path.startsWith(`${root}/`));
}

function normalizeProjectPath(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim().replace(/\\/g, "/");
  if (!trimmed) {
    return null;
  }

  let prefix = "";
  let rest = trimmed;
  const drive = /^([A-Za-z]):(?:\/|$)/.exec(trimmed);
  if (drive) {
    prefix = `${drive[1].toLowerCase()}:/`;
    rest = trimmed.slice(drive[0].length);
  } else if (trimmed.startsWith("/")) {
    prefix = "/";
    rest = trimmed.replace(/^\/+/, "");
  } else {
    return null;
  }

  const stack: string[] = [];
  for (const segment of rest.split("/")) {
    if (!segment || segment === ".") {
      continue;
    }
    if (segment === "..") {
      if (stack.length > 0) {
        stack.pop();
      }
      continue;
    }
    stack.push(segment);
  }

  return `${prefix}${stack.join("/")}`;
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
