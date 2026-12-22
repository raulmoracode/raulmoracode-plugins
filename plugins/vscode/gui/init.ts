import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  buttonHelp,
  formatError,
  LABEL,
  launchWithFallback,
  resolveTargetPath,
} from "../src/logic.ts";

const COMMAND_TIMEOUT_SECONDS = 10;

export default plugin.defineWindow((ctx) => {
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

  async function launch(targetPath: string) {
    const launched = await launchWithFallback(targetPath, (step) =>
      Process.RunAsync({
        program: step.program,
        args: step.args,
        timeout: COMMAND_TIMEOUT_SECONDS,
      }),
    );
    if (!launched) {
      throw new Error("could not launch Visual Studio Code");
    }
  }

  async function openInVSCode(targetKey: string, directory: string) {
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
      await launch(targetPath);
    } catch (error) {
      if (!disposed) {
        Toast.Show({
          title: "VS Code",
          description: formatError(error),
          variant: "error",
        });
      }
    } finally {
      busy.delete(targetKey);
      notify();
    }
  }

  ctx.AddSlot({
    id: "vscode",
    at: "session.panel.end",
    order: 30,
    render: (view, props) => {
      const directory = props.directory;
      const sessionId = props.sessionId;
      if (!directory || !sessionId) {
        return null;
      }

      const targetKey = `${sessionId}:${directory}`;
      const isBusy = busy.has(targetKey);
      return view.Memo("vscode-button", `${targetKey}:${isBusy ? 1 : 0}:${changed.Version()}`, () =>
        ui.iconButton({
          icon: "vscode",
          label: LABEL,
          help: buttonHelp(isBusy),
          variant: "ghost",
          size: "small",
          disabled: isBusy,
          onPress: () => {
            void openInVSCode(targetKey, directory);
          },
        }),
      );
    },
  });
});
