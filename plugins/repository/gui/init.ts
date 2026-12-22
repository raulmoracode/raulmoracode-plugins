import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import { buttonHelp, formatError, LABEL, resolveRepositoryUrl } from "../src/logic.ts";

const COMMAND_TIMEOUT_SECONDS = 8;

export default plugin.defineWindow((ctx) => {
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

  function run(program: string, args: readonly string[], cwd: string) {
    return Process.RunAsync({
      program,
      args,
      cwd,
      timeout: COMMAND_TIMEOUT_SECONDS,
    });
  }

  async function openRepository(targetKey: string, directory: string) {
    if (disposed || busy.has(targetKey)) {
      return;
    }

    busy.add(targetKey);
    notify();

    try {
      const url = await resolveRepositoryUrl(directory, run);
      if (disposed) {
        return;
      }
      if (!url) {
        Toast.Show({
          title: "Repository",
          description: "No web remote found for this folder.",
          variant: "default",
        });
        return;
      }
      System.OpenExternal(url);
    } catch (error) {
      if (!disposed) {
        Toast.Show({
          title: "Repository",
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
    id: "repository",
    at: "session.panel.end",
    order: 50,
    render: (view, props) => {
      const directory = props.directory;
      const sessionId = props.sessionId;
      if (!directory || !sessionId) {
        return null;
      }

      const targetKey = `${sessionId}:${directory}`;
      const isBusy = busy.has(targetKey);
      return view.Memo(
        "repository-button",
        `${targetKey}:${isBusy ? 1 : 0}:${changed.Version()}`,
        () =>
          ui.iconButton({
            icon: "github",
            label: LABEL,
            help: buttonHelp(isBusy),
            variant: "ghost",
            size: "small",
            disabled: isBusy,
            onPress: () => {
              void openRepository(targetKey, directory);
            },
          }),
      );
    },
  });
});
