function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * Stable key for the location where a plugin instance is loaded. OpenCode can host
 * several location runtimes in one server process and every plugin bundle shares the
 * core state on `globalThis`, so per-location registries (plugin options, diagnostics)
 * must be scoped with this key. Per-session state stays keyed by the globally unique
 * session ID because a plugin instance can receive events for sessions outside its own
 * location.
 */
export function locationScope(ctx: { readonly location?: unknown } | null | undefined): string {
  const location = ctx?.location;
  if (!location || typeof location !== "object") {
    return "";
  }

  const value = location as {
    readonly directory?: unknown;
    readonly workspaceID?: unknown;
    readonly project?: { readonly id?: unknown } | unknown;
  };
  const project =
    value.project && typeof value.project === "object"
      ? (value.project as { readonly id?: unknown })
      : undefined;

  return [readString(project?.id), readString(value.workspaceID), readString(value.directory)].join(
    "\0",
  );
}
