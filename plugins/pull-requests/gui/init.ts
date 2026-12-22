import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  buttonHelp,
  formatError,
  LABEL,
  pullRequestsUrl,
  resolveRepositoryUrl,
} from "../src/logic.ts";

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

  async function openPullRequests(targetKey: string, directory: string) {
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
      const url = pullRequestsUrl(repositoryUrl);
      if (!url) {
        Toast.Show({
          title: "Pull requests",
          description: "No web remote found for this folder.",
          variant: "default",
        });
        return;
      }
      System.OpenExternal(url);
    } catch (error) {
      if (!disposed) {
        Toast.Show({
          title: "Pull requests",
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
    id: "pull-requests",
    at: "session.panel.end",
    order: 48,
    render: (view, props) => {
      const directory = props.directory;
      const sessionId = props.sessionId;
      if (!directory || !sessionId) {
        return null;
      }

      const targetKey = `${sessionId}:${directory}`;
      const isBusy = busy.has(targetKey);
      return view.Memo(
        "pull-requests-button",
        `${targetKey}:${isBusy ? 1 : 0}:${changed.Version()}`,
        () =>
          ui.iconButton({
            icon: "pull-request",
            label: LABEL,
            help: buttonHelp(isBusy),
            variant: "ghost",
            size: "small",
            disabled: isBusy,
            onPress: () => {
              void openPullRequests(targetKey, directory);
            },
          }),
      );
    },
  });
});
