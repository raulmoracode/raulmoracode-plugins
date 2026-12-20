import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  addSkill,
  aggregateUsage,
  checkoutPullRequestArgs,
  checkStatusTone,
  compareArgs,
  contextPercent,
  emptyState,
  formatBranchLabel,
  formatCheckSummary,
  formatCommitSummary,
  formatFileCount,
  formatInt,
  formatIssueLabel,
  formatModelTotals,
  formatMoney,
  githubActionLinks,
  hiddenSkills,
  isMergedPullRequest,
  isRecord,
  issueUrl,
  issueViewArgs,
  labelTextColor,
  mergeStatusLabel,
  mergeStatusTone,
  messageTokens,
  openPullRequestsArgs,
  otherOpenPullRequests,
  parseActivation,
  parseCompare,
  parseIgnore,
  parseIssueInfo,
  parseIssueNumber,
  parseOpenPullRequests,
  parsePullRequest,
  parseRemoteUrl,
  parseRepoJson,
  pullRequestArgs,
  pullRequestLabel,
  pullRequestRepo,
  refreshDirectoriesForVisibleSidebar,
  safeNumber,
  seedFromMessages,
  sessionContextTokens,
  sessionUsageTokens,
  shortModelLabel,
  visiblePullRequest,
  visibleSkills,
} from "../src/logic.ts";

const COMMAND_TIMEOUT_SECONDS = 8;
const MAX_MODEL_ROWS = 10;
const TONE_COLOR = {
  success: "status-success",
  danger: "status-danger",
  warning: "status-warning",
  neutral: "text-muted",
};

export default plugin.defineWindow((ctx) => {
  const Sessions = ctx.GetService("Sessions");
  const Server = ctx.GetService("Server");
  const Models = ctx.GetService("Models");
  const Process = ctx.GetService("Process");
  const Layout = ctx.GetService("Layout");
  const System = ctx.GetService("System");
  const Toast = ctx.GetService("Toast");
  const options = isRecord(ctx.options) ? ctx.options : {};
  const ignore = hiddenSkills(parseIgnore(options.ignore), options.showOrchestrator === true);
  const changed = ctx.CreateSignal();

  let disposed = false;
  let watchTask = null;
  let startupTask = null;
  const connections = [];
  function subscribe(signal, handler) {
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
  });

  const skillStates = new Map();
  const branches = new Map();
  const branchLoading = new Set();
  const branchPending = new Set();
  const branchFailed = new Set();
  const branchWaiters = new Map();
  const repos = new Map();
  const repoLoading = new Set();
  const repoPending = new Set();
  const pullRequests = new Map();
  const pullRequestLoading = new Set();
  const pullRequestPending = new Set();
  const pullRequestFailed = new Set();
  const openPullRequests = new Map();
  const openPullRequestsLoading = new Set();
  const openPullRequestsPending = new Set();
  const switchingPullRequests = new Map();
  const issues = new Map();
  const issueLoading = new Set();
  const issuePending = new Set();
  const epochs = new Map();

  function notify() {
    if (!disposed) {
      changed.Fire();
    }
  }

  function epochFor(directory) {
    return epochs.get(directory) ?? 0;
  }

  function bumpEpoch(directory) {
    const next = epochFor(directory) + 1;
    epochs.set(directory, next);
    return next;
  }

  function waitForBranch(directory) {
    if (!branchLoading.has(directory)) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const waiters = branchWaiters.get(directory) ?? [];
      waiters.push(resolve);
      branchWaiters.set(directory, waiters);
    });
  }

  function resolveBranchWaiters(directory) {
    const waiters = branchWaiters.get(directory);
    if (!waiters) {
      return;
    }
    branchWaiters.delete(directory);
    for (const resolve of waiters) {
      resolve();
    }
  }

  function updateSkillSession(sessionId, reduce) {
    const before = skillStates.get(sessionId) ?? emptyState();
    const next = reduce(before);
    if (next !== before) {
      skillStates.set(sessionId, next);
      notify();
    }
  }

  subscribe(Server.OnEvent("session.skill.activated", { allServers: true }), (event) => {
    if (disposed) {
      return;
    }
    const activation = parseActivation(event.data);
    if (!activation) {
      return;
    }
    updateSkillSession(activation.sessionID, (state) => addSkill(state, activation.skill));
  });

  subscribe(Server.OnEvent("session.execution.started", { allServers: true }), (event) => {
    if (disposed) {
      return;
    }
    const data = event.data;
    if (!isRecord(data) || typeof data.sessionID !== "string") {
      return;
    }
    if (skillStates.delete(data.sessionID)) {
      notify();
    }
  });

  subscribe(Server.OnEvent("session.execution.succeeded", { allServers: true }), () => {
    if (disposed) {
      return;
    }
    notify();
    const session = Sessions.Routed();
    if (!session) {
      return;
    }
    const directories = refreshDirectoriesForVisibleSidebar(
      session,
      Layout.RegionOpen(session.id),
      new Set([...branches.keys(), ...repos.keys()]),
    );
    for (const directory of directories) {
      refreshGitHub(directory);
    }
  });

  async function run(program, args, directory) {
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

  function openExternal(url) {
    if (!url) {
      return;
    }
    try {
      System.OpenExternal(url);
    } catch {
      Toast.Show({
        title: "Sidebar",
        description: "Could not open the link.",
        variant: "error",
      });
    }
  }

  async function loadIssueState(directory, repo, number) {
    const key = `${repo}#${number}`;
    if (issueLoading.has(key)) {
      issuePending.add(key);
      return;
    }
    issueLoading.add(key);
    const epoch = epochFor(directory);
    let info = null;
    let completed = false;
    try {
      const output = await run("gh", issueViewArgs(repo, number), directory);
      if (disposed || epoch !== epochFor(directory)) {
        return;
      }
      if (output?.ok) {
        info = parseIssueInfo(output.stdout);
        if (info) {
          completed = true;
        }
      }
    } finally {
      if (!disposed && epoch === epochFor(directory)) {
        if (completed && info) {
          issues.set(key, info);
        } else if (!issues.has(key)) {
          issues.set(key, { closed: null, title: "", labels: [] });
        }
        notify();
      }
      issueLoading.delete(key);
      const retry = issuePending.delete(key);
      if (!disposed && retry) {
        void loadIssueState(directory, repo, number);
      }
    }
  }

  async function loadRepo(directory) {
    if (repoLoading.has(directory)) {
      repoPending.add(directory);
      return;
    }
    repoLoading.add(directory);
    const epoch = epochFor(directory);
    let repo = null;
    let completed = false;
    try {
      const remote = await run("git", ["remote", "get-url", "origin"], directory);
      if (disposed || epoch !== epochFor(directory)) {
        return;
      }
      if (remote?.ok) {
        repo = parseRemoteUrl(remote.stdout);
      }
      if (!repo) {
        const fallback = await run("gh", ["repo", "view", "--json", "nameWithOwner"], directory);
        if (disposed || epoch !== epochFor(directory)) {
          return;
        }
        if (fallback?.ok) {
          repo = parseRepoJson(fallback.stdout);
        }
      }
      completed = true;
    } finally {
      if (completed && !disposed && epoch === epochFor(directory)) {
        if (repo !== null) {
          repos.set(directory, repo);
        } else if (!repos.has(directory)) {
          repos.set(directory, null);
        }
        notify();

        const branch = branches.get(directory);
        const number = parseIssueNumber(branch);
        if (typeof repo === "string" && number !== null) {
          void loadIssueState(directory, repo, number);
        }
      }
      repoLoading.delete(directory);
      const retry = repoPending.delete(directory);
      if (!disposed && retry) {
        void loadRepo(directory);
      }
    }
  }

  async function loadPullRequest(directory, branch) {
    const key = `${directory}\0${branch}`;
    if (pullRequestLoading.has(key)) {
      pullRequestPending.add(key);
      return;
    }
    pullRequestLoading.add(key);
    const epoch = epochFor(directory);
    try {
      const output = await run("gh", pullRequestArgs(branch), directory);
      if (disposed || epoch !== epochFor(directory)) {
        return;
      }
      if (!output?.ok) {
        if (!pullRequests.has(key)) {
          pullRequestFailed.add(key);
        }
        return;
      }
      let info = parsePullRequest(output.stdout);
      if (!info) {
        if (typeof output.stdout === "string" && output.stdout.trim() === "[]") {
          pullRequests.set(key, null);
          pullRequestFailed.delete(key);
        } else if (!pullRequests.has(key)) {
          pullRequestFailed.add(key);
        }
        return;
      }
      pullRequests.set(key, info);
      pullRequestFailed.delete(key);
      notify();
      const repo = pullRequestRepo(info.url);
      if (repo && info.baseRefName && info.headRefName) {
        const compare = await run(
          "gh",
          compareArgs(repo, info.baseRefName, info.headRefName),
          directory,
        );
        if (disposed || epoch !== epochFor(directory)) {
          return;
        }
        const counts = compare?.ok ? parseCompare(compare.stdout) : null;
        if (counts) {
          info = { ...info, aheadBy: counts.aheadBy, behindBy: counts.behindBy };
          pullRequests.set(key, info);
          notify();
        }
      }
    } finally {
      if (!disposed && epoch === epochFor(directory)) {
        notify();
      }
      pullRequestLoading.delete(key);
      const retry = pullRequestPending.delete(key);
      if (!disposed && retry) {
        void loadPullRequest(directory, branch);
      }
    }
  }

  async function loadOpenPullRequests(directory, force = false) {
    if (openPullRequestsLoading.has(directory)) {
      if (force) {
        openPullRequestsPending.add(directory);
      }
      return;
    }
    if (!force && openPullRequests.has(directory)) {
      return;
    }
    openPullRequestsLoading.add(directory);
    const epoch = epochFor(directory);
    try {
      notify();
      const output = await run("gh", openPullRequestsArgs(), directory);
      if (disposed || epoch !== epochFor(directory)) {
        return;
      }
      if (output?.ok) {
        const items = parseOpenPullRequests(output.stdout);
        if (items) {
          openPullRequests.set(directory, items);
        } else if (!openPullRequests.has(directory)) {
          openPullRequests.set(directory, null);
        }
      } else if (!openPullRequests.has(directory)) {
        openPullRequests.set(directory, null);
      }
    } finally {
      openPullRequestsLoading.delete(directory);
      const retry = openPullRequestsPending.delete(directory);
      if (!disposed) {
        notify();
      }
      if (!disposed && retry) {
        void loadOpenPullRequests(directory, true);
      }
    }
  }

  function refreshOpenPullRequests(directory) {
    if (!directory || disposed) {
      return;
    }
    task.spawn(loadOpenPullRequests, directory, true);
  }

  function refreshGitHub(directory, showCardLoading = false) {
    if (!directory || disposed) {
      return;
    }
    const branch = branches.get(directory);
    if (typeof branch === "string" && branch.length > 0) {
      task.spawn(loadPullRequest, directory, branch);
    } else {
      task.spawn(loadBranch, directory);
    }
    const repo = repos.get(directory);
    if (typeof repo === "string") {
      const issueNumber = parseIssueNumber(branch);
      if (issueNumber !== null) {
        task.spawn(loadIssueState, directory, repo, issueNumber);
      }
    } else {
      task.spawn(loadRepo, directory);
    }
    if (showCardLoading) {
      refreshOpenPullRequests(directory);
    } else {
      task.spawn(loadOpenPullRequests, directory, true);
    }
  }

  async function switchPullRequest(directory, pullRequest) {
    if (!directory || switchingPullRequests.has(directory) || disposed) {
      return;
    }
    const currentBranch = branches.get(directory);
    if (currentBranch && pullRequest.headRefName && currentBranch === pullRequest.headRefName) {
      refreshDirectory(directory);
      return;
    }
    switchingPullRequests.set(directory, pullRequest.number);
    try {
      notify();
      const output = await run("gh", checkoutPullRequestArgs(pullRequest.number), directory);
      if (disposed) {
        return;
      }
      if (!output?.ok) {
        Toast.Show({
          title: "Pull request",
          description: `Could not switch to pull request #${pullRequest.number}.`,
          variant: "error",
        });
        return;
      }
      refreshDirectory(directory);
      await waitForBranch(directory);
    } finally {
      switchingPullRequests.delete(directory);
      notify();
    }
  }

  async function loadBranch(directory) {
    if (branchLoading.has(directory)) {
      branchPending.add(directory);
      return;
    }
    branchLoading.add(directory);
    branchFailed.delete(directory);
    const epoch = epochFor(directory);
    let branch = null;
    let loaded = false;
    let retryScheduled = false;
    try {
      const output = await run("git", ["branch", "--show-current"], directory);
      if (disposed || epoch !== epochFor(directory)) {
        return;
      }
      if (output?.ok) {
        branch = output.stdout.trim() || null;
        branches.set(directory, branch);
        branchFailed.delete(directory);
        loaded = true;
        notify();
      } else if (!branches.has(directory)) {
        branchFailed.add(directory);
      }
    } finally {
      branchLoading.delete(directory);
      const retry = branchPending.delete(directory);
      if (!disposed) {
        notify();
      }
      if (!disposed && retry) {
        retryScheduled = true;
        void loadBranch(directory);
      } else {
        resolveBranchWaiters(directory);
      }
    }
    if (!retryScheduled && loaded && branch) {
      void loadRepo(directory);
      void loadPullRequest(directory, branch);
    }
  }

  function refreshDirectory(directory) {
    if (!directory) {
      return;
    }
    bumpEpoch(directory);
    branches.delete(directory);
    branchFailed.delete(directory);
    repos.delete(directory);
    for (const key of [...pullRequests.keys()]) {
      if (key.startsWith(`${directory}\0`)) {
        pullRequests.delete(key);
      }
    }
    for (const key of [...pullRequestFailed]) {
      if (key.startsWith(`${directory}\0`)) {
        pullRequestFailed.delete(key);
      }
    }
    openPullRequests.delete(directory);
    notify();
    task.spawn(loadBranch, directory);
    task.spawn(loadOpenPullRequests, directory, true);
  }

  function reloadDirectory(directory) {
    if (!directory) {
      return;
    }
    bumpEpoch(directory);
    branchFailed.delete(directory);
    for (const key of [...pullRequestFailed]) {
      if (key.startsWith(`${directory}\0`)) {
        pullRequestFailed.delete(key);
      }
    }
    task.spawn(loadBranch, directory);
    task.spawn(loadOpenPullRequests, directory, true);
  }

  subscribe(Server.OnEvent("vcs.branch.updated", { allServers: true }), (event) => {
    if (disposed) {
      return;
    }
    const directory = event.directory ?? event.data?.location?.directory ?? null;
    if (typeof directory === "string" && directory.length > 0) {
      refreshDirectory(directory);
      return;
    }
    for (const dir of new Set([...branches.keys(), ...repos.keys()])) {
      refreshDirectory(dir);
    }
  });

  let wasRegionOpen = null;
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
        for (const directory of new Set([...branches.keys(), ...repos.keys()])) {
          refreshDirectory(directory);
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
      new Set([...branches.keys(), ...repos.keys()]),
    );
    for (const directory of directories) {
      reloadDirectory(directory);
    }
  });

  function usageFor(sessionId, session, rawMessages) {
    const encoded = Server.EncodeUri(sessionId);
    const sessionResource = Server.Resource(`/api/session/${encoded}`, session.version, {
      server: session.serverId,
    });
    const sessionData = sessionResource.json?.data;
    const messages = Array.isArray(rawMessages)
      ? rawMessages.filter((message) => message?.type === "assistant")
      : [];
    const data = aggregateUsage(messages, {
      cost: sessionData?.cost ?? session.cost,
      tokens: sessionData?.tokens ?? sessionUsageTokens(session.usage),
    });
    const totalTokens = messageTokens(sessionData?.tokens);
    if (totalTokens > 0) {
      return { ...data, totalTokens };
    }
    return data;
  }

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
      if (
        directory &&
        !branches.has(directory) &&
        !branchLoading.has(directory) &&
        !branchFailed.has(directory) &&
        !disposed
      ) {
        task.spawn(loadBranch, directory);
      }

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
          const contextTokens = sessionContextTokens(session.usage);
          const providerId = session.usageProviderId ?? session.providerId;
          const modelId = session.usageModelId ?? session.modelId;
          const model = providerId && modelId ? Models.Get(providerId, modelId) : null;
          const contextWindow = safeNumber(model?.contextLimit);
          const percent = contextPercent(contextTokens, contextWindow);
          const tone = percent >= 90 ? "danger" : percent >= 70 ? "warning" : "accent";
          const limit = contextWindow > 0 ? formatInt(contextWindow) : "--";

          const rawMessages = Array.isArray(messageResource.json?.data)
            ? messageResource.json.data
            : [];
          const usage = usageFor(props.sessionId, session, rawMessages);
          const summary = `${formatInt(usage.totalTokens)}${usage.hasCost ? ` (${formatMoney(usage.totalCost)})` : ""}`;
          const modelRows = usage.perModel.slice(0, MAX_MODEL_ROWS).map((row) =>
            ui.row({ w: "full", gap: 12, justify: "between" }, [
              ui.text(shortModelLabel(row.model), {
                size: 12,
                color: "text-weak",
                truncate: true,
                grow: 1,
              }),
              ui.text(formatModelTotals(row.tokens, row.cost, usage.hasPerModelCost), {
                size: 12,
                color: "text-base",
                tabular: true,
              }),
            ]),
          );
          if (usage.perModel.length > MAX_MODEL_ROWS) {
            modelRows.push(
              ui.text(`+${usage.perModel.length - MAX_MODEL_ROWS} more`, {
                size: 12,
                color: "text-weaker",
              }),
            );
          }

          const rawSkills = [...rawMessages].reverse();
          const currentSkills = skillStates.get(props.sessionId) ?? emptyState();
          const seeded = seedFromMessages(currentSkills, rawSkills);
          if (seeded !== currentSkills) {
            skillStates.set(props.sessionId, seeded);
          }
          const activeSkills = visibleSkills(seeded, ignore, true);

          const branchFailedHere = Boolean(directory && branchFailed.has(directory));
          const branch = directory && branches.has(directory) ? branches.get(directory) : undefined;
          const repo = directory && repos.has(directory) ? repos.get(directory) : undefined;
          const pullRequestKey = directory && branch ? `${directory}\0${branch}` : null;
          const cachedPullRequest = pullRequestKey
            ? (pullRequests.get(pullRequestKey) ?? null)
            : null;
          const pullRequestFailedHere = Boolean(
            pullRequestKey && pullRequestFailed.has(pullRequestKey),
          );
          const mergedPullRequest = isMergedPullRequest(cachedPullRequest);
          const pullRequest = visiblePullRequest(cachedPullRequest);
          const issueNumber = parseIssueNumber(branch);
          const issueLink =
            issueNumber !== null && typeof repo === "string" ? issueUrl(repo, issueNumber) : null;
          const { pullRequestUrl: pullRequestAction, issueUrl: issueAction } = githubActionLinks(
            branch,
            pullRequest?.url,
            issueLink,
          );
          const issueInfo =
            issueNumber !== null && typeof repo === "string"
              ? (issues.get(`${repo}#${issueNumber}`) ?? null)
              : null;
          const issueTags = issueInfo?.labels ?? [];
          const pullRequestTags = pullRequest?.labels ?? [];
          const branchLabel =
            branch === undefined
              ? branchFailedHere
                ? "Unavailable"
                : "…"
              : formatBranchLabel(branch);
          const pullRequestText = pullRequestLabel(pullRequest, pullRequestFailedHere);
          const pullRequestTitle = pullRequest?.title ?? "";
          const mergeText = mergeStatusLabel(pullRequest, pullRequestFailedHere);
          const mergeColor = TONE_COLOR[mergeStatusTone(pullRequest)];
          const checksText = pullRequest
            ? formatCheckSummary(pullRequest.checks)
            : pullRequestFailedHere
              ? "Unavailable"
              : "None";
          const checksColor =
            TONE_COLOR[pullRequest ? checkStatusTone(pullRequest.checks) : "neutral"];
          const commitText = pullRequest
            ? formatCommitSummary(pullRequest)
            : pullRequestFailedHere
              ? "Unavailable"
              : "None";
          const issueState =
            issueNumber === null
              ? null
              : typeof repo === "string"
                ? issueInfo
                : { closed: null, title: "", labels: [] };
          const issueLabel = formatIssueLabel(issueNumber, issueState);
          const openItems =
            directory && openPullRequests.has(directory)
              ? openPullRequests.get(directory)
              : undefined;
          const openLoading = Boolean(directory && openPullRequestsLoading.has(directory));
          if (
            directory &&
            !openPullRequests.has(directory) &&
            !openPullRequestsLoading.has(directory) &&
            !disposed
          ) {
            task.spawn(loadOpenPullRequests, directory);
          }
          const otherItems =
            openItems && openItems.length > 0
              ? otherOpenPullRequests(openItems, pullRequest?.number ?? null, branch)
              : openItems;
          const switchingNumber = directory ? (switchingPullRequests.get(directory) ?? null) : null;
          let pullRequestCards: ReturnType<typeof ui.frame>[] = [];
          if (openLoading && openItems === undefined) {
            pullRequestCards = [
              ui.text("Loading pull requests…", { size: 12, color: "text-weak" }),
            ];
          } else if (openItems === null) {
            pullRequestCards = [
              ui.text("Could not load pull requests.", { size: 12, color: "text-weak" }),
            ];
          } else if (!openItems) {
            pullRequestCards = [];
          } else if (openItems.length === 0) {
            pullRequestCards = [
              ui.text("No open pull requests.", { size: 12, color: "text-weak" }),
            ];
          } else if (!otherItems || otherItems.length === 0) {
            pullRequestCards = [
              ui.text("No other open pull requests.", { size: 12, color: "text-weak" }),
            ];
          } else {
            pullRequestCards = otherItems.map((item) =>
              ui.frame(
                {
                  key: `pr-card:${item.number}`,
                  role: "button",
                  label: item.title,
                  disabled: switchingNumber !== null,
                  w: "full",
                  px: 10,
                  py: 8,
                  radius: 6,
                  border: "border-weak",
                  fill: "surface-1",
                  hover: "surface-hover",
                  press: "surface-press",
                  focusable: true,
                  cursor: "pointer",
                  onPress: () => switchPullRequest(directory, item),
                },
                [
                  ui.text(item.title, {
                    size: 12,
                    weight: "medium",
                    color: "text-base",
                    truncate: true,
                  }),
                ],
              ),
            );
          }
          const tagVariant = (tag) => {
            if (tag.startsWith("risk:")) {
              return "warning";
            }
            if (tag.startsWith("type:")) {
              return "accent";
            }
            if (tag.startsWith("area:")) {
              return "subtle";
            }
            return "neutral";
          };
          const renderTags = (prefix, labels) =>
            labels.length > 0
              ? labels.map((tag) =>
                  tag.color
                    ? ui.row(
                        {
                          key: `${prefix}:${tag.name}`,
                          align: "center",
                          px: 6,
                          py: 2,
                          radius: 4,
                          fill: tag.color,
                          color: labelTextColor(tag.color),
                        },
                        [
                          ui.text(tag.name, {
                            size: 11,
                            weight: "medium",
                            color: labelTextColor(tag.color),
                          }),
                        ],
                      )
                    : ui.badge({
                        key: `${prefix}:${tag.name}`,
                        text: tag.name,
                        variant: tagVariant(tag.name),
                      }),
                )
              : [ui.text("None", { size: 12, color: "text-muted" })];

          return ui.col({ w: "full", h: "full", gap: 16, pad: 16, scrollY: true }, [
            ui.col({ w: "full", gap: 8 }, [
              ui.text("Context usage", { size: 13, weight: "semibold" }),
              ui.row({ w: "full", gap: 10, align: "center" }, [
                ui.progressBar({
                  value: percent,
                  max: 100,
                  tone,
                  height: 8,
                  grow: 1,
                  label: "Context usage",
                }),
                ui.text(`${percent}%`, { size: 12, weight: "semibold", tabular: true }),
              ]),
              ui.row({ w: "full", gap: 12, justify: "between" }, [
                ui.text("Used", { size: 12, color: "text-weak" }),
                ui.text(formatInt(contextTokens), { size: 12, tabular: true }),
              ]),
              ui.row({ w: "full", gap: 12, justify: "between" }, [
                ui.text("Context window", { size: 12, color: "text-weak" }),
                ui.text(limit, { size: 12, tabular: true }),
              ]),
              ui.row({ w: "full", gap: 12, justify: "between" }, [
                ui.text("Session cost", { size: 12, color: "text-weak" }),
                ui.text(formatMoney(session.cost), { size: 12, tabular: true }),
              ]),
            ]),
            ui.divider({ w: "full" }),
            ui.col({ w: "full", gap: 8 }, [
              ui.row({ w: "full", gap: 12, justify: "between", align: "center" }, [
                ui.text("Session Tokens", { size: 13, weight: "semibold", grow: 1 }),
                ui.text(summary, { size: 12, weight: "semibold", tabular: true }),
              ]),
              ...(modelRows.length > 0
                ? modelRows
                : [ui.text("No token usage yet.", { size: 12, color: "text-weak" })]),
            ]),
            ui.divider({ w: "full" }),
            ui.col({ w: "full", gap: 6 }, [
              ui.text("Skills", { size: 13, weight: "semibold" }),
              ...(activeSkills.length > 0
                ? activeSkills.map((skill) => ui.text(skill.name, { size: 12, color: "text-weak" }))
                : [ui.text("No skills active in this turn.", { size: 12, color: "text-weak" })]),
            ]),
            ...(mergedPullRequest
              ? []
              : [
                  ui.divider({ w: "full" }),
                  ui.col({ w: "full", gap: 8 }, [
                    ui.text("GitHub", { size: 13, weight: "semibold" }),
                    ...(pullRequest
                      ? [
                          ui.row({ w: "full", gap: 12, justify: "between" }, [
                            ui.text("Checks", { size: 12, color: "text-weak" }),
                            ui.text(checksText, { size: 12, color: checksColor }),
                          ]),
                          ui.row({ w: "full", gap: 12, justify: "between" }, [
                            ui.text("Commits", { size: 12, color: "text-weak" }),
                            ui.text(commitText, { size: 12, tabular: true }),
                          ]),
                        ]
                      : []),
                    ui.row({ w: "full", gap: 12, justify: "between" }, [
                      ui.text("Branch", { size: 12, color: "text-weak" }),
                      ui.text(branchLabel, {
                        size: 12,
                        weight: "medium",
                        mono: true,
                        truncate: true,
                        maxW: 220,
                        selectable: true,
                      }),
                    ]),
                    ui.row({ w: "full", gap: 10, justify: "between", align: "center" }, [
                      ui.text("Pull request", { size: 12, color: "text-weak" }),
                      ...(pullRequestTitle
                        ? [
                            ui.text(pullRequestTitle, {
                              size: 11,
                              color: "text-muted",
                              truncate: true,
                              grow: 1,
                            }),
                          ]
                        : []),
                      ui.text(pullRequestText, { size: 12 }),
                    ]),
                    ui.row({ w: "full", gap: 10, justify: "between", align: "center" }, [
                      ui.text("Issue", { size: 12, color: "text-weak" }),
                      ...(issueInfo?.title
                        ? [
                            ui.text(issueInfo.title, {
                              size: 11,
                              color: "text-muted",
                              truncate: true,
                              grow: 1,
                            }),
                          ]
                        : []),
                      ui.text(issueLabel, { size: 12 }),
                    ]),
                    ...(pullRequest
                      ? [
                          ui.row({ w: "full", gap: 12, justify: "between" }, [
                            ui.text("Merge", { size: 12, color: "text-weak" }),
                            ui.text(mergeText, { size: 12, color: mergeColor }),
                          ]),
                          ui.row({ w: "full", gap: 12, justify: "between" }, [
                            ui.text("Changes", { size: 12, color: "text-weak" }),
                            ui.row({ gap: 4, align: "center" }, [
                              ui.text(`+${formatInt(pullRequest.additions)}`, {
                                size: 12,
                                color: "status-success",
                                tabular: true,
                              }),
                              ui.text(`−${formatInt(pullRequest.deletions)}`, {
                                size: 12,
                                color: "status-danger",
                                tabular: true,
                              }),
                              ui.text(`· ${formatFileCount(pullRequest.changedFiles)}`, {
                                size: 12,
                                color: "text-weak",
                                tabular: true,
                              }),
                            ]),
                          ]),
                        ]
                      : []),
                    ui.row({ w: "full", gap: 12, justify: "between", align: "start", mt: 4 }, [
                      ui.text("PR tags", { size: 12, color: "text-weak" }),
                      ui.row(
                        { gap: 4, wrap: true, justify: "end", grow: 1 },
                        renderTags("pr", pullRequestTags),
                      ),
                    ]),
                    ui.row({ w: "full", gap: 12, justify: "between", align: "start" }, [
                      ui.text("Issue tags", { size: 12, color: "text-weak" }),
                      ui.row(
                        { gap: 4, wrap: true, justify: "end", grow: 1 },
                        renderTags("issue", issueTags),
                      ),
                    ]),
                    ...(pullRequestAction
                      ? [
                          ui.button({
                            text: "Open pull request",
                            icon: "pull-request",
                            variant: "outline",
                            size: "small",
                            w: "full",
                            mt: 4,
                            onPress: () => openExternal(pullRequestAction),
                          }),
                        ]
                      : []),
                    ...(issueAction
                      ? [
                          ui.button({
                            text: "Open issue",
                            icon: "issue",
                            variant: "outline",
                            size: "small",
                            w: "full",
                            mt: pullRequestAction ? 0 : 4,
                            onPress: () => openExternal(issueAction),
                          }),
                        ]
                      : []),
                  ]),
                ]),
            ui.divider({ w: "full" }),
            ui.col({ w: "full", gap: 8 }, [
              ui.row({ w: "full", gap: 8, align: "center", justify: "between" }, [
                ui.text("Pull requests", { size: 13, weight: "semibold", grow: 1 }),
                ui.iconButton({
                  icon: "refresh",
                  label: "Refresh pull requests",
                  help: openLoading ? "Loading…" : "Refresh pull requests",
                  variant: "ghost",
                  size: "small",
                  disabled: openLoading || !directory,
                  onPress: () => refreshGitHub(directory, true),
                }),
              ]),
              ...pullRequestCards,
            ]),
          ]);
        },
      );
    },
  });
});
