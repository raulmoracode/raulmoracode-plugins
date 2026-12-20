import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import { formatError, LABEL, resolveTargetPath } from "../src/logic.ts";

const COMMAND_TIMEOUT_SECONDS = 10;

export default plugin.defineWindow((ctx) => {
  const Process = ctx.GetService("Process");
  const Toast = ctx.GetService("Toast");
  const changed = ctx.CreateSignal();
  const busy = new Set<string>();

  async function run(program: string, args: readonly string[]) {
    try {
      return await Process.RunAsync({
        program,
        args,
        timeout: COMMAND_TIMEOUT_SECONDS,
      });
    } catch {
      return null;
    }
  }

  function resultMessage(result: GuiProcessResult | null) {
    if (!result) {
      return "";
    }
    const error = typeof result.error === "string" ? result.error.trim() : "";
    if (error) {
      return error;
    }
    return typeof result.stderr === "string" ? result.stderr.trim() : "";
  }

  async function launch(targetPath: string) {
    const cli = await run("code", [targetPath]);
    if (cli?.ok) {
      return;
    }

    const app = await run("open", ["-a", "Visual Studio Code", targetPath]);
    if (app?.ok) {
      return;
    }
    throw new Error(
      resultMessage(app) || resultMessage(cli) || "could not launch Visual Studio Code",
    );
  }

  async function openInVSCode(targetKey: string, directory: string) {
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
          help: isBusy ? "Opening…" : LABEL,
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
