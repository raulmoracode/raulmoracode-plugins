import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  COMMAND_TIMEOUT_SECONDS,
  formatError,
  LABEL,
  launchSteps,
  registerLaunchActionSlot,
} from "../src/logic.ts";

export default plugin.defineWindow((ctx) => {
  registerLaunchActionSlot(ctx, ui, {
    id: "vscode",
    at: "session.panel.end",
    order: 30,
    icon: "vscode",
    label: LABEL,
    title: "VS Code",
    timeoutSeconds: COMMAND_TIMEOUT_SECONDS,
    launchFailureMessage: "could not launch Visual Studio Code",
    launchSteps,
    formatError,
  });
});
