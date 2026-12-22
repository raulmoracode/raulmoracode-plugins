import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  hiddenSkills,
  inspectIgnore,
  inspectShowOrchestrator,
  isRecord,
  refreshDirectoriesForVisibleSidebar,
} from "../src/logic.ts";
import type { GitHubController } from "./github";
import { createGitHub } from "./github";
import type { PullRequestsController } from "./pull-requests";
import { createPullRequests } from "./pull-requests";
import { createSkills } from "./skills";
import { createUsage } from "./usage";

const COMMAND_TIMEOUT_SECONDS = 8;
const PULL_REQUEST_POLL_SECONDS = 30;
const SKILL_SWEEP_SECONDS = 10;

export default plugin.defineWindow((ctx) => {
  const Sessions = ctx.GetService("Sessions");
  const Server = ctx.GetService("Server");
  const Models = ctx.GetService("Models");
  const Process = ctx.GetService("Process");
  const Layout = ctx.GetService("Layout");
  const System = ctx.GetService("System");
  const Toast = ctx.GetService("Toast");
  const options = isRecord(ctx.options) ? ctx.options : {};
  const ignoreInspection = inspectIgnore(options.ignore);
  const showInspection = inspectShowOrchestrator(options.showOrchestrator);
  const ignore = hiddenSkills(ignoreInspection.ignore, showInspection.showOrchestrator);
  const optionDiagnostics = [...ignoreInspection.diagnostics, ...showInspection.diagnostics];
  if (optionDiagnostics.length > 0) {
    const shown = optionDiagnostics.slice(0, 3).join(" ");
    const extra = optionDiagnostics.length > 3 ? ` (+${optionDiagnostics.length - 3} more)` : "";
    Toast.Show({
      title: "Sidebar",
      description: `${shown}${extra}`,
      variant: "warning",
    });
  }
  const changed = ctx.CreateSignal();

  let disposed = false;
  let watchTask: GuiTaskHandle | null = null;
  let startupTask: GuiTaskHandle | null = null;
  let pullRequestPollTask: GuiTaskHandle | null = null;
  let skillSweepTask: GuiTaskHandle | null = null;
  const connections: GuiSignalConnection[] = [];
  function subscribe<Event>(
    signal: GuiEventSignal<Event>,
    handler: (event: Event) => void,
  ): GuiSignalConnection {
    const connection = signal.Connect(handler);
    connections.push(connection);
    return connection;
  }
  ctx.Disposing.Connect(() => {
    disposed = true;
    for (const connection of connections) {
      connection.Disconnect();
    }
    connections.length = 0;
    if (watchTask) {
      task.cancel(watchTask);
      watchTask = null;
    }
    if (startupTask) {
      task.cancel(startupTask);
      startupTask = null;
    }
    if (pullRequestPollTask) {
      task.cancel(pullRequestPollTask);
      pullRequestPollTask = null;
    }
    if (skillSweepTask) {
      task.cancel(skillSweepTask);
      skillSweepTask = null;
    }
  });

  const epochs = new Map<string, number>();

  function isDisposed() {
    return disposed;
  }

  function notify() {
    if (!disposed) {
      changed.Fire();
    }
  }

  function epochFor(directory: string): number {
    return epochs.get(directory) ?? 0;
  }

  function bumpEpoch(directory: string): number {
    const next = epochFor(directory) + 1;
    epochs.set(directory, next);
    return next;
  }

  async function run(
    program: string,
    args: readonly string[],
    directory?: string | null,
  ): Promise<GuiProcessResult | null> {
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

  const usage = createUsage({ Models, Server });
  const skills = createSkills({ Server, subscribe, isDisposed, notify, ignore });
  const cards: PullRequestsController = createPullRequests({
    run,
    Toast,
    notify,
    isDisposed,
    epochFor,
    branchFor: (directory) => github.branchFor(directory),
    refreshDirectory: (directory) => github.refreshDirectory(directory),
    reloadDirectory: (directory) => github.reloadDirectory(directory),
  });
  const github: GitHubController = createGitHub({
    Server,
    Sessions,
    Layout,
    System,
    Toast,
    run,
    subscribe,
    isDisposed,
    notify,
    epochFor,
    bumpEpoch,
    cards,
  });

  let wasRegionOpen: boolean | null = null;
  function watchRegion() {
    if (disposed) {
      return;
    }
    watchTask = task.delay(0.25, () => {
      watchTask = null;
      if (disposed) {
        return;
      }
      const session = Sessions.Routed();
      if (!session) {
        wasRegionOpen = null;
        watchRegion();
        return;
      }
      const open = Layout.RegionOpen(session.id);
      if (open && wasRegionOpen === false) {
        const state = Layout.PanelState("main", session.id);
        if (state !== "visible" && state !== "selected") {
          Layout.OpenPanel("main", { sessionId: session.id });
        }
        const directories = refreshDirectoriesForVisibleSidebar(
          session,
          true,
          github.knownDirectories(),
        );
        for (const directory of directories) {
          void github.reloadDirectory(directory);
        }
      }
      wasRegionOpen = open;
      watchRegion();
    });
  }
  watchRegion();

  startupTask = task.delay(0.5, () => {
    startupTask = null;
    if (disposed) {
      return;
    }
    const session = Sessions.Routed();
    if (!session) {
      return;
    }
    const directories = refreshDirectoriesForVisibleSidebar(
      session,
      Layout.RegionOpen(session.id),
      github.knownDirectories(),
    );
    for (const directory of directories) {
      void github.reloadDirectory(directory);
    }
  });

  function pollPullRequests() {
    if (disposed) {
      return;
    }
    pullRequestPollTask = task.delay(PULL_REQUEST_POLL_SECONDS, () => {
      pullRequestPollTask = null;
      if (disposed) {
        return;
      }
      const session = Sessions.Routed();
      if (session && Layout.RegionOpen(session.id)) {
        const directory = session.directory;
        if (typeof directory === "string" && directory.length > 0) {
          cards.check(directory);
        }
      }
      pollPullRequests();
    });
  }
  pollPullRequests();

  function sweepSkills() {
    if (disposed) {
      return;
    }
    skillSweepTask = task.delay(SKILL_SWEEP_SECONDS, () => {
      skillSweepTask = null;
      if (disposed) {
        return;
      }
      if (skills.sweep()) {
        notify();
      }
      sweepSkills();
    });
  }
  sweepSkills();

  ctx.AddPanel({
    id: "main",
    title: "Sidebar",
    description: "Context, tokens, skills and GitHub at a glance",
    order: 10,
    first: true,
    launcher: false,
    render: (view, props) => {
      const session = Sessions.Get(props.sessionId);
      if (!session) {
        return null;
      }
      const directory = props.directory;
      github.ensureBranchLoaded(directory);

      const encoded = Server.EncodeUri(props.sessionId);
      const messageResource = Server.Resource(
        `/api/session/${encoded}/message?limit=200&order=desc`,
        session.messagesVersion,
        { server: session.serverId },
      );

      return view.Memo(
        "sidebar-panel",
        `${props.sessionId}:${session.version}:${session.messagesVersion}:${directory}:${changed.Version()}`,
        () => {
          const contextSection = usage.renderContext(session);
          const messageData = messageResource.json?.data;
          const rawMessages: readonly unknown[] = Array.isArray(messageData) ? messageData : [];
          const tokensSection = usage.renderSessionTokens(props.sessionId, session, rawMessages);
          const skillsSection = skills.renderSection(
            props.sessionId,
            rawMessages,
            session.messagesVersion,
          );
          const githubView = github.renderSection(directory);
          const cardsSection = cards.renderSection(
            directory,
            githubView.branch,
            githubView.pullRequestNumber,
          );

          return ui.col({ w: "full", h: "full", gap: 16, pad: 16, scrollY: true }, [
            contextSection,
            ui.divider({ w: "full" }),
            tokensSection,
            ui.divider({ w: "full" }),
            skillsSection,
            ...githubView.nodes,
            ui.divider({ w: "full" }),
            cardsSection,
          ]);
        },
      );
    },
  });
});
