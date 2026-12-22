import { type LaunchStep, launchWithFallback, resolveTargetPath } from "./launch";
import { resolveRepositoryUrl } from "./remote";

export const ACTION_BUSY_LABEL = "Opening…";

/** Returns the busy help text while an action is running, otherwise the action label. */
export function buttonHelp(label: string, isBusy: boolean): string {
  return isBusy ? ACTION_BUSY_LABEL : label;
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
