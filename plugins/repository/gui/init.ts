import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import { formatError, parseGhRepoUrl, parseRemoteUrl } from "../src/logic.ts";

const COMMAND_TIMEOUT_SECONDS = 8;

export default plugin.defineWindow((ctx) => {
  const Process = ctx.GetService("Process");
  const System = ctx.GetService("System");
  const Toast = ctx.GetService("Toast");
  const changed = ctx.CreateSignal();
  const busy = new Set();

  async function run(program, args, cwd) {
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

  async function resolveRepositoryUrl(directory) {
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

  async function openRepository(targetKey, directory) {
    if (busy.has(targetKey)) {
      return;
    }

    busy.add(targetKey);
    changed.Fire();

    try {
      const url = await resolveRepositoryUrl(directory);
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
      Toast.Show({
        title: "Repository",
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
    title: "Repository",
    description: "Open the project repository in the browser",
    order: 50,
    render: (view, props) => {
      const targetKey = `${props.sessionId}:${props.directory}`;
      const isBusy = busy.has(targetKey);

      return view.Memo(
        "repository-panel",
        `${targetKey}:${isBusy ? 1 : 0}:${changed.Version()}`,
        () =>
          ui.col({ w: "full", gap: 12, pad: 16 }, [
            ui.text("Repository", { size: 15, weight: "semibold" }),
            ui.text("Resolves the origin remote of the session folder, falling back to gh.", {
              size: 12,
              color: "text-weak",
            }),
            ui.button({
              text: isBusy ? "Opening…" : "Open repository",
              icon: "github",
              variant: "outline",
              size: "normal",
              w: "full",
              loading: isBusy,
              onPress: () => {
                void openRepository(targetKey, props.directory);
              },
            }),
          ]),
      );
    },
  });
});
