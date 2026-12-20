export interface UsageMessage {
  id?: unknown;
  cost?: unknown;
  tokens?: unknown;
  model?: { id?: unknown };
}

export interface ModelUsage {
  model: string;
  tokens: number;
  cost: number;
}

export interface UsageSummary {
  totalTokens: number;
  totalCost: number;
  hasCost: boolean;
  hasPerModelCost: boolean;
  perModel: ModelUsage[];
}

export function safeNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function property(source: unknown, key: string): unknown {
  if (!source || typeof source !== "object") {
    return undefined;
  }
  return (source as Record<string, unknown>)[key];
}

function positiveNumber(value: unknown): number | null {
  const parsed = safeNumber(value);
  return parsed > 0 ? parsed : null;
}

export function readCost(source: unknown): { value: number; present: boolean } {
  const cost = positiveNumber(property(source, "cost"));
  if (cost === null) {
    return { value: 0, present: false };
  }
  return { value: cost, present: true };
}

/**
 * Upstream session-tokens formula: cache reads are excluded because cached
 * input is already covered by the input counter.
 */
export function messageTokens(tokens: unknown): number {
  if (!tokens || typeof tokens !== "object") {
    return 0;
  }

  const value = tokens as {
    input?: unknown;
    output?: unknown;
    reasoning?: unknown;
    cache?: { write?: unknown };
  };

  return (
    safeNumber(value.input) +
    safeNumber(value.output) +
    safeNumber(value.reasoning) +
    safeNumber(value.cache?.write)
  );
}

export function aggregateUsage(messages: readonly UsageMessage[], session: unknown): UsageSummary {
  const tokenTotals = new Map<string, number>();
  const costTotals = new Map<string, number>();
  const seen = new Set<string>();
  let breakdownTokenTotal = 0;
  let breakdownCostTotal = 0;
  let hasBreakdownCost = false;

  for (const message of messages) {
    const id = message?.id;
    if (typeof id === "string") {
      if (seen.has(id)) {
        continue;
      }
      seen.add(id);
    }

    const tokenCount = messageTokens(message?.tokens);
    const messageCost = readCost(message);
    if (tokenCount <= 0 && !messageCost.present) {
      continue;
    }

    const modelID = message?.model?.id;
    const model = typeof modelID === "string" && modelID.length > 0 ? modelID : "unknown";

    if (tokenCount > 0) {
      breakdownTokenTotal += tokenCount;
      tokenTotals.set(model, (tokenTotals.get(model) ?? 0) + tokenCount);
    }

    if (messageCost.present) {
      hasBreakdownCost = true;
      breakdownCostTotal += messageCost.value;
      costTotals.set(model, (costTotals.get(model) ?? 0) + messageCost.value);
    }
  }

  const perModel = [...new Set([...tokenTotals.keys(), ...costTotals.keys()])]
    .map((model) => ({
      model,
      tokens: tokenTotals.get(model) ?? 0,
      cost: costTotals.get(model) ?? 0,
    }))
    .sort((a, b) => b.tokens - a.tokens || b.cost - a.cost);

  const sessionTokens = messageTokens(property(session, "tokens"));
  const sessionCost = readCost(session);
  const totalTokens = breakdownTokenTotal > 0 ? breakdownTokenTotal : sessionTokens;
  const totalCost = hasBreakdownCost ? breakdownCostTotal : sessionCost.value;

  return {
    totalTokens,
    totalCost,
    hasCost: hasBreakdownCost || sessionCost.present,
    hasPerModelCost: costTotals.size > 0,
    perModel,
  };
}

export function formatInt(value: number): string {
  const rounded = Math.max(0, Math.round(safeNumber(value)));
  return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function formatMoney(value: number): string {
  const amount = Math.max(0, safeNumber(value));
  if (amount === 0) {
    return "$0.00";
  }
  if (amount < 0.01) {
    return "<$0.01";
  }
  if (amount < 1) {
    return `$${amount.toFixed(3)}`;
  }
  return `$${amount.toFixed(2)}`;
}

export function shortModelLabel(label: string): string {
  if (label.length <= 28) {
    return label;
  }
  return `${label.slice(0, 25)}...`;
}

export function formatModelTotals(tokens: number, cost: number, showCost: boolean): string {
  if (showCost && cost > 0) {
    return `${formatInt(tokens)} (${formatMoney(cost)})`;
  }
  return formatInt(tokens);
}

export function viewStorageKey(sessionID: string): string {
  return `view:${sessionID}`;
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
