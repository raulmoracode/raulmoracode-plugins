import { coreRuntime } from "./runtime";

export const MAX_DIAGNOSTICS_PER_SCOPE = 50;
const MAX_MESSAGE_LENGTH = 200;

export interface DiagnosticEntry {
  readonly pluginID: string;
  readonly message: string;
  readonly count: number;
  readonly lastAt: number;
}

interface ScopedDiagnosticEntry extends DiagnosticEntry {
  readonly scope: string;
}

/**
 * Redacts credentials, tokens and PEM private-key blocks and truncates the result
 * to 200 characters. Shared by the diagnostics registry and the usage error log.
 */
export function redactSecrets(text: string): string {
  return text
    .replace(
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
      "[redacted]",
    )
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, "$1[redacted]@")
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}\b/g, "[redacted]")
    .replace(/\bgithub_pat_[A-Za-z0-9_]{16,}\b/g, "[redacted]")
    .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g, "[redacted]")
    .replace(/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, "[redacted]")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{4,}/gi, "$1 [redacted]")
    .replace(
      /\b([a-z0-9_-]*(?:private[_-]?key|secret[_-]?access[_-]?key|secret[_-]?key|access[_-]?key|api[_-]?key|token|secret|password|passwd|authorization|credentials?)\s*[=:]\s*)(?:(?:bearer|basic|token)\s+)?[^\s,;]+/gi,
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
  return JSON.stringify([scope, pluginID, message]);
}

function scopeEntries(runtime: ReturnType<typeof coreRuntime>, scope: string) {
  return [...runtime.diagnostics.entries()].filter(
    (entry): entry is [string, ScopedDiagnosticEntry] =>
      (entry[1] as Partial<ScopedDiagnosticEntry>).scope === scope,
  );
}

function trimScope(scope: string): void {
  const runtime = coreRuntime();
  const entries = scopeEntries(runtime, scope);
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
  const text = redactSecrets(detail ? `${message.trim()}: ${detail}` : message.trim());
  if (!text) {
    return;
  }

  const storedKey = diagnosticKey(scope, pluginID, text);
  const existing = runtime.diagnostics.get(storedKey);
  const now = Date.now();
  if (existing) {
    const updated: ScopedDiagnosticEntry = {
      scope,
      pluginID,
      message: existing.message,
      count: existing.count + 1,
      lastAt: now,
    };
    runtime.diagnostics.set(storedKey, updated);
    return;
  }

  const entry: ScopedDiagnosticEntry = {
    scope,
    pluginID,
    message: text,
    count: 1,
    lastAt: now,
  };
  runtime.diagnostics.set(storedKey, entry);
  trimScope(scope);
}

export function getDiagnostics(scope = ""): DiagnosticEntry[] {
  return scopeEntries(coreRuntime(), scope)
    .map(([, entry]) => ({
      pluginID: entry.pluginID,
      message: entry.message,
      count: entry.count,
      lastAt: entry.lastAt,
    }))
    .sort((left, right) => right.lastAt - left.lastAt);
}

export function resetDiagnostics(): void {
  coreRuntime().diagnostics.clear();
}
