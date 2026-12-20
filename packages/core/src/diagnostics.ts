import { coreRuntime } from "./runtime";

export const MAX_DIAGNOSTICS_PER_SCOPE = 50;
const MAX_MESSAGE_LENGTH = 200;

export interface DiagnosticEntry {
  readonly pluginID: string;
  readonly message: string;
  readonly count: number;
  readonly lastAt: number;
}

function sanitize(text: string): string {
  return text
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, "$1[redacted]@")
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}\b/g, "[redacted]")
    .replace(/\bgithub_pat_[A-Za-z0-9_]{16,}\b/g, "[redacted]")
    .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g, "[redacted]")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{4,}/gi, "$1 [redacted]")
    .replace(
      /\b((?:[a-z0-9]+[_-])*(?:token|secret|password|passwd|api[_-]?key|authorization)\s*[=:]\s*)(?:(?:bearer|basic|token)\s+)?[^\s,;]+/gi,
      "$1[redacted]",
    )
    .slice(0, MAX_MESSAGE_LENGTH);
}

function errorDetail(error: unknown): string | null {
  if (error instanceof Error) {
    return error.message.trim() ? error.message : error.name;
  }
  if (typeof error === "string") {
    return error.trim() ? error : null;
  }
  return null;
}

function diagnosticKey(scope: string, pluginID: string, message: string): string {
  return `${scope}\0${pluginID}\0${message}`;
}

function trimScope(scope: string): void {
  const runtime = coreRuntime();
  const prefix = `${scope}\0`;
  const entries = [...runtime.diagnostics.entries()].filter(([, entry]) =>
    entry.pluginID.startsWith(prefix),
  );
  if (entries.length <= MAX_DIAGNOSTICS_PER_SCOPE) {
    return;
  }
  entries.sort((left, right) => left[1].lastAt - right[1].lastAt);
  for (const [key] of entries.slice(0, entries.length - MAX_DIAGNOSTICS_PER_SCOPE)) {
    runtime.diagnostics.delete(key);
  }
}

/**
 * Records an advisory failure or discarded option without changing the fail-open
 * behavior. Entries are deduplicated by scope, plugin and message, capped at
 * `MAX_DIAGNOSTICS_PER_SCOPE` per scope and reported later by `/doctor`.
 */
export function recordDiagnostic(
  pluginID: string,
  message: string,
  error?: unknown,
  scope = "",
): void {
  const runtime = coreRuntime();
  const detail = errorDetail(error);
  const text = sanitize(detail ? `${message.trim()}: ${detail}` : message.trim());
  if (!text) {
    return;
  }

  const storedKey = diagnosticKey(scope, pluginID, text);
  const scopeMarker = `${scope}\0${pluginID}`;
  const existing = runtime.diagnostics.get(storedKey);
  const now = Date.now();
  if (existing) {
    runtime.diagnostics.set(storedKey, {
      pluginID: scopeMarker,
      message: existing.message,
      count: existing.count + 1,
      lastAt: now,
    });
    return;
  }

  runtime.diagnostics.set(storedKey, {
    pluginID: scopeMarker,
    message: text,
    count: 1,
    lastAt: now,
  });
  trimScope(scope);
}

export function getDiagnostics(scope = ""): DiagnosticEntry[] {
  const prefix = `${scope}\0`;
  return [...coreRuntime().diagnostics.values()]
    .filter((entry) => entry.pluginID.startsWith(prefix))
    .map((entry) => ({ ...entry, pluginID: entry.pluginID.slice(prefix.length) }))
    .sort((left, right) => right.lastAt - left.lastAt);
}

export function resetDiagnostics(): void {
  coreRuntime().diagnostics.clear();
}
