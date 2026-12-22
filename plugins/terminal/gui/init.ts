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
    id: "terminal",
    at: "session.panel.end",
    order: 20,
    icon: "terminal",
    label: LABEL,
    title: "Terminal",
    timeoutSeconds: COMMAND_TIMEOUT_SECONDS,
    launchFailureMessage: "could not launch iTerm2 or Terminal",
    launchSteps,
    formatError,
  });
});
