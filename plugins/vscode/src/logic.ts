import type { LaunchStep } from "./desktop";

export {
  ACTION_BUSY_LABEL as LABEL_BUSY,
  buttonHelp,
  type LaunchRunner,
  type LaunchStep,
  launchWithFallback,
  registerLaunchActionSlot,
  resolveTargetPath,
} from "./desktop";

export const LABEL = "Open in VS Code";
export const COMMAND_TIMEOUT_SECONDS = 10;

/** Launch steps in fallback order: the `code` CLI, then the VS Code application. */
export function launchSteps(targetPath: string): readonly LaunchStep[] {
  return [
    { program: "code", args: [targetPath] },
    { program: "open", args: ["-a", "Visual Studio Code", targetPath] },
  ];
}

export function formatError(_error?: unknown): string {
  return "VS Code: could not open the session folder. Check that Visual Studio Code is installed.";
}
