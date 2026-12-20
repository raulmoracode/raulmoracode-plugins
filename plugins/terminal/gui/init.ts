import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import { formatError, LABEL, launchArgs, resolveTargetPath } from "../src/logic.ts";

const COMMAND_TIMEOUT_SECONDS = 10;

export default plugin.defineWindow((ctx) => {
  const Process = ctx.GetService("Process");
  const Toast = ctx.GetService("Toast");
  const changed = ctx.CreateSignal();
  const busy = new Set();

  async function launch(targetPath) {
    try {
      return await Process.RunAsync({
        program: "open",
        args: launchArgs(targetPath),
        timeout: COMMAND_TIMEOUT_SECONDS,
      });
    } catch {
      return null;
    }
  }

  function resultMessage(result) {
    if (!result) {
      return "";
    }

    const error = typeof result.error === "string" ? result.error.trim() : "";
    if (error) {
      return error;
    }
    return typeof result.stderr === "string" ? result.stderr.trim() : "";
  }

  async function openTerminal(targetKey, directory) {
    if (busy.has(targetKey)) {
      return;
    }

    busy.add(targetKey);
    changed.Fire();

    try {
      const targetPath = resolveTargetPath(directory);
      if (!targetPath) {
        throw new Error("the session folder could not be resolved");
      }
      const result = await launch(targetPath);
      if (!result?.ok) {
        throw new Error(resultMessage(result) || "could not launch Terminal");
      }
    } catch (error) {
      Toast.Show({
        title: "Terminal",
        description: formatError(error),
        variant: "error",
      });
    } finally {
      busy.delete(targetKey);
      changed.Fire();
    }
  }

  ctx.AddSlot({
    id: "terminal",
    at: "session.panel.end",
    order: 20,
    render: (view, props) => {
      const directory = props.directory;
      const sessionId = props.sessionId;
      if (!directory || !sessionId) {
        return null;
      }

      const targetKey = `${sessionId}:${directory}`;
      const isBusy = busy.has(targetKey);
      return view.Memo(
        "terminal-button",
        `${targetKey}:${isBusy ? 1 : 0}:${changed.Version()}`,
        () =>
          ui.iconButton({
            icon: "terminal",
            label: LABEL,
            help: isBusy ? "Opening…" : LABEL,
            variant: "ghost",
            size: "small",
            disabled: isBusy,
            onPress: () => {
              void openTerminal(targetKey, directory);
            },
          }),
      );
    },
  });
});
