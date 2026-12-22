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

const SCHEME_REMOTE = /^(?:git\+)?(https?|ssh|git):\/\/(?:[^@/]+@)?([^/]+)\/(.+)$/i;
const UNSUPPORTED_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:\//;
const SCP_REMOTE = /^(?:[^@/]+@)?([^:/]+):(.+)$/;
const HOST = /^[A-Za-z0-9.-]+(?::\d+)?$/;
const WEB_REPOSITORY_URL = /^(https?):\/\/([^/?#@\\\s]+)((?:\/[^/?#\\\s]+)+)\/*$/i;

function normalizeRepositoryPath(rawPath: string): string | null {
  const path = rawPath
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+/, "");

  const segments = path.split("/").filter(Boolean);
  if (segments.length < 2) {
    return null;
  }
  if (segments.some((segment) => segment === "." || segment === ".." || /\s|\\/.test(segment))) {
    return null;
  }
  return segments.join("/");
}

/**
 * Converts a git remote into a web repository URL. SSH, `ssh://`, `git://` and
 * HTTPS remotes all resolve to the same `https://host/owner/repo` shape.
 *
 * Credentials in an HTTPS remote are stripped, and so are the `.git` suffix and
 * trailing slashes. Anything that is not a remote with an owner and a repository
 * returns null.
 */
export function parseRemoteUrl(remote: unknown): string | null {
  if (typeof remote !== "string") {
    return null;
  }

  const value = remote.trim();
  if (!value || /^[A-Za-z]:/.test(value)) {
    return null;
  }

  const scheme = SCHEME_REMOTE.exec(value);
  if (scheme) {
    const protocol = scheme[1].toLowerCase();
    const rawHost = scheme[2].toLowerCase();
    if (!HOST.test(rawHost)) {
      return null;
    }

    const path = normalizeRepositoryPath(scheme[3]);
    if (!path) {
      return null;
    }

    // An SSH or git:// port is not the web port; drop it from the https URL.
    const host =
      protocol === "https" || protocol === "http" ? rawHost : rawHost.replace(/:\d+$/, "");
    return `https://${host}/${path}`;
  }

  if (UNSUPPORTED_SCHEME.test(value)) {
    return null;
  }

  const scp = SCP_REMOTE.exec(value);
  if (!scp) {
    return null;
  }

  const rawHost = scp[1].toLowerCase();
  if (!HOST.test(rawHost)) {
    return null;
  }

  const path = normalizeRepositoryPath(scp[2]);
  if (!path) {
    return null;
  }

  return `https://${rawHost}/${path}`;
}

function isGitLabHost(host: string): boolean {
  const hostname = host.toLowerCase().replace(/:\d+$/, "");
  return hostname.split(".").includes("gitlab");
}

function repositoryPagePath(host: string, page: string): string {
  if (!isGitLabHost(host)) {
    return page;
  }
  return `-/${page === "pulls" ? "merge_requests" : page}`;
}

/**
 * Appends a single page segment to an absolute http/https repository URL.
 * Credentials, queries, fragments, whitespace and `.`/`..` path segments are
 * rejected, and at least an owner and repository segment are required.
 *
 * GitLab hosts (a `gitlab` hostname label) use GitLab's `/-/` project routes
 * and map `pulls` to `merge_requests`; other hosts keep GitHub-style paths.
 */
export function repositoryPageUrl(repositoryUrl: unknown, page: string): string | null {
  if (typeof repositoryUrl !== "string") {
    return null;
  }

  const match = WEB_REPOSITORY_URL.exec(repositoryUrl);
  if (!match) {
    return null;
  }

  const protocol = match[1].toLowerCase();
  const host = match[2];
  const path = match[3];
  if (!HOST.test(host)) {
    return null;
  }

  const segments = path.slice(1).split("/");
  if (segments.length < 2) {
    return null;
  }
  if (segments.some((segment) => segment === "." || segment === "..")) {
    return null;
  }

  if (!page || /[?#/\s\\]/.test(page) || page === "." || page === "..") {
    return null;
  }

  return `${protocol}://${host}${path}/${repositoryPagePath(host, page)}`;
}

/** Reads `url` from `gh repo view --json url` output. */
export function parseGhRepoUrl(output: unknown): string | null {
  if (typeof output !== "string") {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(output) as unknown;
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object") {
    return null;
  }

  const url = (parsed as { url?: unknown }).url;
  return parseRemoteUrl(url);
}

export const COMMAND_TIMEOUT_SECONDS = 8;

export interface CommandResult {
  readonly ok: boolean;
  readonly stdout: string;
}

export type CommandRunner = (
  program: string,
  args: readonly string[],
  cwd: string,
  timeoutSeconds: number,
) => Promise<CommandResult>;

/**
 * Resolves the repository web URL from `git remote get-url origin`, falling
 * back to `gh repo view --json url` only when git returns a non-ok result or an
 * unusable remote. Both commands share one total timeout budget. A rejected
 * command propagates to the caller.
 */
export async function resolveRepositoryUrl(
  directory: string,
  run: CommandRunner,
  totalTimeoutSeconds = COMMAND_TIMEOUT_SECONDS,
  now: () => number = Date.now,
): Promise<string | null> {
  const budget = createTimeoutBudget(totalTimeoutSeconds, now);
  const gitTimeout = budget.remaining();
  if (gitTimeout !== null) {
    const remote = await run("git", ["remote", "get-url", "origin"], directory, gitTimeout);
    if (remote.ok) {
      const url = parseRemoteUrl(remote.stdout);
      if (url) {
        return url;
      }
    }
  }

  const fallbackTimeout = budget.remaining();
  if (fallbackTimeout === null) {
    return null;
  }

  const fallback = await run("gh", ["repo", "view", "--json", "url"], directory, fallbackTimeout);
  if (!fallback.ok) {
    return null;
  }
  return parseGhRepoUrl(fallback.stdout);
}

export const ACTION_BUSY_LABEL = "Opening…";

/** Returns the busy help text while an action is running, otherwise the action label. */
export function buttonHelp(label: string, isBusy: boolean): string {
  return isBusy ? ACTION_BUSY_LABEL : label;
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

export interface OpenExternalSafelyOptions {
  readonly title: string;
  readonly describeError: (error: unknown) => string;
  readonly isDisposed?: () => boolean;
}

/**
 * Opens an external URL and reports failures through a toast. Synchronous
 * throws and rejected promises both map to the generic error description.
 * When `isDisposed` returns true, the error toast is suppressed.
 */
export async function openExternalSafely(
  url: string,
  System: Pick<GuiServices["System"], "OpenExternal">,
  Toast: Pick<GuiServices["Toast"], "Show">,
  options: OpenExternalSafelyOptions,
): Promise<void> {
  try {
    await System.OpenExternal(url);
  } catch (error) {
    if (options.isDisposed?.()) {
      return;
    }
    Toast.Show({
      title: options.title,
      description: options.describeError(error),
      variant: "error",
    });
  }
}

export interface ActionSlotConfig {
  readonly id: string;
  readonly at: string;
  readonly order: number;
  readonly icon: string;
  readonly label: string;
}

interface SlotAction {
  readonly isBusy: (targetKey: string) => boolean;
  readonly version: () => number;
  readonly open: (targetKey: string, directory: string) => Promise<void>;
}

function registerActionSlot(
  ctx: GuiWindowContext,
  ui: GuiUi,
  config: ActionSlotConfig,
  action: SlotAction,
): void {
  ctx.AddSlot({
    id: config.id,
    at: config.at,
    order: config.order,
    render: (view, props) => {
      const directory = props.directory;
      const sessionId = props.sessionId;
      if (!directory || !sessionId) {
        return null;
      }

      const targetKey = `${sessionId}:${directory}`;
      const isBusy = action.isBusy(targetKey);
      return view.Memo(
        `${config.id}-button`,
        `${targetKey}:${isBusy ? 1 : 0}:${action.version()}`,
        () =>
          ui.iconButton({
            icon: config.icon,
            label: config.label,
            help: buttonHelp(config.label, isBusy),
            variant: "ghost",
            size: "small",
            disabled: isBusy,
            onPress: () => {
              void action.open(targetKey, directory);
            },
          }),
      );
    },
  });
}

export interface LaunchActionConfig extends ActionSlotConfig {
  readonly title: string;
  readonly timeoutSeconds: number;
  readonly launchFailureMessage: string;
  readonly launchSteps: (targetPath: string) => readonly LaunchStep[];
  readonly formatError: (error?: unknown) => string;
}

export interface LaunchAction {
  readonly isBusy: (targetKey: string) => boolean;
  readonly version: () => number;
  readonly open: (targetKey: string, directory: string) => Promise<void>;
}

export function createLaunchAction(
  ctx: GuiWindowContext,
  config: LaunchActionConfig,
): LaunchAction {
  const Process = ctx.GetService("Process");
  const Toast = ctx.GetService("Toast");
  const changed = ctx.CreateSignal();
  const busy = new Set<string>();
  let disposed = false;

  ctx.Disposing.Connect(() => {
    disposed = true;
  });

  function notify() {
    if (!disposed) {
      changed.Fire();
    }
  }

  async function open(targetKey: string, directory: string) {
    if (disposed || busy.has(targetKey)) {
      return;
    }

    busy.add(targetKey);
    notify();

    try {
      const targetPath = resolveTargetPath(directory);
      if (!targetPath) {
        throw new Error("the session folder could not be resolved");
      }
      const launched = await launchWithFallback(
        config.launchSteps(targetPath),
        (step, timeoutSeconds) =>
          Process.RunAsync({
            program: step.program,
            args: step.args,
            timeout: timeoutSeconds,
          }),
        config.timeoutSeconds,
      );
      if (!launched) {
        throw new Error(config.launchFailureMessage);
      }
    } catch (error) {
      if (!disposed) {
        Toast.Show({
          title: config.title,
          description: config.formatError(error),
          variant: "error",
        });
      }
    } finally {
      busy.delete(targetKey);
      notify();
    }
  }

  return {
    isBusy: (targetKey) => busy.has(targetKey),
    version: () => changed.Version(),
    open,
  };
}

export function registerLaunchActionSlot(
  ctx: GuiWindowContext,
  ui: GuiUi,
  config: LaunchActionConfig,
): LaunchAction {
  const action = createLaunchAction(ctx, config);
  registerActionSlot(ctx, ui, config, action);
  return action;
}

export interface RepositoryActionConfig extends ActionSlotConfig {
  readonly title: string;
  readonly buildUrl: (repositoryUrl: string | null) => string | null;
  readonly formatError: (error?: unknown) => string;
}

export interface RepositoryAction {
  readonly isBusy: (targetKey: string) => boolean;
  readonly version: () => number;
  readonly open: (targetKey: string, directory: string) => Promise<void>;
}

export function createRepositoryAction(
  ctx: GuiWindowContext,
  config: RepositoryActionConfig,
): RepositoryAction {
  const Process = ctx.GetService("Process");
  const System = ctx.GetService("System");
  const Toast = ctx.GetService("Toast");
  const changed = ctx.CreateSignal();
  const busy = new Set<string>();
  let disposed = false;

  ctx.Disposing.Connect(() => {
    disposed = true;
  });

  function notify() {
    if (!disposed) {
      changed.Fire();
    }
  }

  function run(program: string, args: readonly string[], cwd: string, timeoutSeconds: number) {
    return Process.RunAsync({
      program,
      args,
      cwd,
      timeout: timeoutSeconds,
    });
  }

  async function open(targetKey: string, directory: string) {
    if (disposed || busy.has(targetKey)) {
      return;
    }

    busy.add(targetKey);
    notify();

    try {
      const repositoryUrl = await resolveRepositoryUrl(directory, run);
      if (disposed) {
        return;
      }
      const url = config.buildUrl(repositoryUrl);
      if (!url) {
        Toast.Show({
          title: config.title,
          description: "No web remote found for this folder.",
          variant: "default",
        });
        return;
      }
      await openExternalSafely(url, System, Toast, {
        title: config.title,
        describeError: config.formatError,
        isDisposed: () => disposed,
      });
    } catch (error) {
      if (!disposed) {
        Toast.Show({
          title: config.title,
          description: config.formatError(error),
          variant: "error",
        });
      }
    } finally {
      busy.delete(targetKey);
      notify();
    }
  }

  return {
    isBusy: (targetKey) => busy.has(targetKey),
    version: () => changed.Version(),
    open,
  };
}

export function registerRepositoryActionSlot(
  ctx: GuiWindowContext,
  ui: GuiUi,
  config: RepositoryActionConfig,
): RepositoryAction {
  const action = createRepositoryAction(ctx, config);
  registerActionSlot(ctx, ui, config, action);
  return action;
}
