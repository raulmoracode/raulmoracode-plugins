import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  formatError,
  LABEL,
  LABEL_BUSY,
  parseGhRepoUrl,
  parseRemoteUrl,
  pullRequestsUrl,
} from "../src/logic.ts";

const COMMAND_TIMEOUT_SECONDS = 8;

export default plugin.defineWindow((ctx) => {
  const Process = ctx.GetService("Process");
  const System = ctx.GetService("System");
  const Toast = ctx.GetService("Toast");
  const changed = ctx.CreateSignal();
  const busy = new Set<string>();

  async function run(program: string, args: readonly string[], cwd: string) {
    try {
      return await Process.RunAsync({
        program,
        args,
        cwd,
        timeout: COMMAND_TIMEOUT_SECONDS,
      });
    } catch {
      return null;
    }
  }

  async function resolveRepositoryUrl(directory: string): Promise<string | null> {
    const remote = await run("git", ["remote", "get-url", "origin"], directory);
    if (remote?.ok) {
      const url = parseRemoteUrl(remote.stdout);
      if (url) {
        return url;
      }
    }

    const fallback = await run("gh", ["repo", "view", "--json", "url"], directory);
    if (fallback?.ok) {
      return parseGhRepoUrl(fallback.stdout);
    }
    return null;
  }

  async function openPullRequests(targetKey: string, directory: string) {
    if (busy.has(targetKey)) {
      return;
    }

    busy.add(targetKey);
    changed.Fire();

    try {
      const repositoryUrl = await resolveRepositoryUrl(directory);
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
      Toast.Show({
        title: "Pull requests",
        description: formatError(error),
        variant: "error",
      });
    } finally {
      busy.delete(targetKey);
      changed.Fire();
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
            help: isBusy ? LABEL_BUSY : LABEL,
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
