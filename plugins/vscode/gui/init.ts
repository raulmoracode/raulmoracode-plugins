import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import { formatError, LABEL, resolveTargetPath } from "../src/logic.ts";

const COMMAND_TIMEOUT_SECONDS = 10;

export default plugin.defineWindow((ctx) => {
  const Process = ctx.GetService("Process");
  const Toast = ctx.GetService("Toast");
  const changed = ctx.CreateSignal();
  const busy = new Set();

  async function launch(targetPath) {
    const cli = await Process.RunAsync({
      program: "code",
      args: [targetPath],
      timeout: COMMAND_TIMEOUT_SECONDS,
    });
    if (cli.ok) {
      return;
    }

    const app = await Process.RunAsync({
      program: "open",
      args: ["-a", "Visual Studio Code", targetPath],
      timeout: COMMAND_TIMEOUT_SECONDS,
    });
    if (!app.ok) {
      throw new Error(app.error || app.stderr.trim() || "could not launch Visual Studio Code");
    }
  }

  async function openInVSCode(targetKey, directory) {
    if (busy.has(targetKey)) {
      return;
    }

    busy.add(targetKey);
    changed.Fire();

    try {
      const targetPath = resolveTargetPath(undefined, directory);
      if (!targetPath) {
        throw new Error("the session folder could not be resolved");
      }
      await launch(targetPath);
    } catch (error) {
      Toast.Show({
        title: "VS Code",
        description: formatError(error),
        variant: "error",
      });
    } finally {
      busy.delete(targetKey);
      changed.Fire();
    }
  }

  ctx.AddPanel({
    id: "main",
    title: "VS Code",
    description: "Open the session folder in Visual Studio Code",
    order: 30,
    render: (view, props) => {
      const targetKey = `${props.sessionId}:${props.directory}`;
      const isBusy = busy.has(targetKey);

      return view.Memo("vscode-panel", `${targetKey}:${isBusy ? 1 : 0}:${changed.Version()}`, () =>
        ui.col({ w: "full", gap: 12, pad: 16 }, [
          ui.text("Visual Studio Code", { size: 15, weight: "semibold" }),
          ui.text(props.directory, {
            size: 12,
            color: "text-weak",
            mono: true,
            selectable: true,
            wrap: true,
          }),
          ui.button({
            text: isBusy ? "Opening…" : LABEL,
            icon: "code",
            variant: "outline",
            size: "normal",
            w: "full",
            loading: isBusy,
            onPress: () => {
              void openInVSCode(targetKey, props.directory);
            },
          }),
        ]),
      );
    },
  });
});
