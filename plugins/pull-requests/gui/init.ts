import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  type OpenPullRequest,
  openPullRequestsArgs,
  parseOpenPullRequests,
  parseSelectedPullRequest,
  SELECTION_CONTRACT,
  type SelectedPullRequest,
} from "../src/logic.ts";

const COMMAND_TIMEOUT_SECONDS = 8;
const DETAIL_PANEL = "raulmoracode-sidebar:main";

export default plugin.defineWindow((ctx) => {
  const Process = ctx.GetService("Process");
  const Contracts = ctx.GetService("Contracts");
  const Layout = ctx.GetService("Layout");
  const Server = ctx.GetService("Server");
  const changed = ctx.CreateSignal();
  const lists = new Map<string, OpenPullRequest[] | null>();
  const loading = new Set<string>();
  let selected: SelectedPullRequest | null = null;
  let disposed = false;

  function select(value: unknown) {
    const next = parseSelectedPullRequest(value);
    if (!next) {
      return;
    }
    if (
      selected &&
      selected.repo === next.repo &&
      selected.number === next.number &&
      selected.title === next.title
    ) {
      return;
    }
    selected = next;
    publishSelection();
    changed.Fire();
  }

  function publishSelection() {
    Contracts.Provide(SELECTION_CONTRACT, {
      Current: () => selected,
      Select: select,
    });
  }
  publishSelection();

  ctx.Disposing.Connect(() => {
    disposed = true;
  });

  async function run(program: string, args: string[], directory: string) {
    try {
      return await Process.RunAsync({
        program,
        args,
        cwd: directory,
        timeout: COMMAND_TIMEOUT_SECONDS,
      });
    } catch {
      return null;
    }
  }

  async function loadPullRequests(directory: string, force = false) {
    if (loading.has(directory)) {
      return;
    }
    if (!force && lists.has(directory)) {
      return;
    }
    loading.add(directory);
    changed.Fire();
    const output = await run("gh", openPullRequestsArgs(), directory);
    const pullRequests = output?.ok ? parseOpenPullRequests(output.stdout) : null;
    lists.set(directory, pullRequests);
    loading.delete(directory);
    changed.Fire();
  }

  function refresh(directory: string | null | undefined) {
    if (!directory) {
      return;
    }
    lists.delete(directory);
    changed.Fire();
    task.spawn(loadPullRequests, directory, true);
  }

  Server.OnEvent("vcs.branch.updated", { allServers: true }).Connect((event) => {
    const directory = event.directory ?? event.data?.location?.directory ?? null;
    if (typeof directory === "string" && directory.length > 0) {
      lists.delete(directory);
    } else {
      lists.clear();
    }
    changed.Fire();
  });

  function openInSidebar(pullRequest: OpenPullRequest, sessionId: string) {
    select({
      repo: pullRequest.repo,
      number: pullRequest.number,
      title: pullRequest.title,
    });
    Layout.OpenPanel(DETAIL_PANEL, { sessionId });
  }

  ctx.AddPanel({
    id: "pull-requests",
    title: "Pull requests",
    description: "Lists open pull requests as cards",
    icon: "pull-request",
    order: 20,
    render: (view, props) => {
      const directory = props.directory;
      if (directory && !lists.has(directory) && !loading.has(directory) && !disposed) {
        task.spawn(loadPullRequests, directory);
      }

      return view.Memo(
        "pull-requests-panel",
        `${props.sessionId}:${directory}:${changed.Version()}:${selected?.repo ?? ""}:${selected?.number ?? 0}`,
        () => {
          const items = directory && lists.has(directory) ? lists.get(directory) : undefined;
          const isLoading = Boolean(directory && loading.has(directory));
          const header = ui.row({ w: "full", gap: 8, align: "center", justify: "between" }, [
            ui.text("Open pull requests", { size: 13, weight: "semibold", grow: 1 }),
            ui.iconButton({
              icon: "refresh",
              label: "Refresh pull requests",
              help: isLoading ? "Loading…" : "Refresh pull requests",
              variant: "ghost",
              size: "small",
              disabled: isLoading || !directory,
              onPress: () => refresh(directory),
            }),
          ]);

          let content: ReturnType<typeof ui.frame>[] = [];
          if (isLoading && !items) {
            content = [ui.text("Loading pull requests…", { size: 12, color: "text-weak" })];
          } else if (items === null) {
            content = [ui.text("Could not load pull requests.", { size: 12, color: "text-weak" })];
          } else if (!items) {
            content = [];
          } else if (items.length === 0) {
            content = [ui.text("No open pull requests.", { size: 12, color: "text-weak" })];
          } else {
            content = items.map((pullRequest) => {
              const active =
                selected?.repo === pullRequest.repo && selected?.number === pullRequest.number;
              return ui.frame(
                {
                  key: `pr:${pullRequest.number}`,
                  role: "button",
                  label: pullRequest.title,
                  selected: active,
                  w: "full",
                  px: 10,
                  py: 8,
                  radius: 6,
                  border: active ? "border-focus" : "border-weak",
                  fill: active ? "surface-selected" : "surface-1",
                  hover: "surface-hover",
                  press: "surface-press",
                  focusable: true,
                  cursor: "pointer",
                  onPress: () => openInSidebar(pullRequest, props.sessionId),
                },
                [
                  ui.text(pullRequest.title, {
                    size: 12,
                    weight: active ? "semibold" : "medium",
                    color: "text-base",
                  }),
                ],
              );
            });
          }

          return ui.col({ w: "full", h: "full", gap: 8, pad: 16, scrollY: true }, [
            header,
            ...content,
          ]);
        },
      );
    },
  });
});
