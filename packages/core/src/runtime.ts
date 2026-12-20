import type { DiagnosticEntry } from "./diagnostics";
import type { SessionState } from "./session-store";

const RUNTIME_KEY = Symbol.for("@raulmoracode/opencode-core/runtime");

export interface CoreRuntime {
  readonly sessions: Map<string, SessionState>;
  lastPrune: number;
  readonly pluginOptions: Map<string, unknown>;
  diagnostics: Map<string, DiagnosticEntry>;
}

export function coreRuntime(): CoreRuntime {
  const scope = globalThis as unknown as Record<symbol, CoreRuntime | undefined>;
  let runtime = scope[RUNTIME_KEY];
  if (!runtime) {
    runtime = {
      sessions: new Map(),
      lastPrune: 0,
      pluginOptions: new Map(),
      diagnostics: new Map(),
    };
    scope[RUNTIME_KEY] = runtime;
  }
  return runtime;
}
