import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  addSkill,
  aggregateUsage,
  checkStatusTone,
  compareArgs,
  compareUrl,
  contextPercent,
  emptyState,
  formatBranchLabel,
  formatCheckSummary,
  formatCommitSummary,
  formatFileCount,
  formatInt,
  formatModelTotals,
  formatMoney,
  hiddenSkills,
  isRecord,
  issueUrl,
  issueViewArgs,
  labelTextColor,
  mergeStatusLabel,
  mergeStatusTone,
  messageTokens,
  parseActivation,
  parseCompare,
  parseIgnore,
  parseIssueInfo,
  parseIssueNumber,
  parsePullRequest,
  parsePullRequestView,
  parseRemoteUrl,
  parseRepoJson,
  parseSelectedPullRequest,
  pullRequestArgs,
  pullRequestLabel,
  pullRequestRepo,
  safeNumber,
  seedFromMessages,
  selectedPullRequestArgs,
  sessionContextTokens,
  sessionUsageTokens,
  shortModelLabel,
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
  const Contracts = ctx.GetService("Contracts");
  const options = isRecord(ctx.options) ? ctx.options : {};
  const ignore = hiddenSkills(parseIgnore(options.ignore), options.showOrchestrator === true);
  const changed = ctx.CreateSignal();

  let disposed = false;
  let selectionConnection: { Disconnect(): void } | null = null;
  let selectionLiveConnection: { Disconnect(): void } | null = null;
  ctx.Disposing.Connect(() => {
    disposed = true;
    selectionConnection?.Disconnect();
    selectionLiveConnection?.Disconnect();
    selectionConnection = null;
    selectionLiveConnection = null;
  });

  const skillStates = new Map();
  const branches = new Map();
  const branchLoading = new Set();
  const repos = new Map();
  const repoLoading = new Set();
  const pullRequests = new Map();
  const pullRequestLoading = new Set();
  const selectedPullRequests = new Map();
  const selectedPullRequestLoading = new Set();
  const issues = new Map();
  const issueLoading = new Set();
  let selectedSelection: ReturnType<typeof parseSelectedPullRequest> = null;

  function syncSelection() {
    selectionConnection?.Disconnect();
    selectionConnection = null;
    const service = selectionLive.Get();
    selectedSelection = service ? parseSelectedPullRequest(service.Current()) : null;
    if (service && typeof service.Changed?.Connect === "function") {
      selectionConnection = service.Changed.Connect(() => {
        selectedSelection = parseSelectedPullRequest(service.Current());
        changed.Fire();
      });
    }
    changed.Fire();
  }
  const selectionLive = Contracts.Use("raulmoracode-pull-requests.selection");
  selectionLiveConnection = selectionLive.Changed.Connect(() => {
    syncSelection();
  });
  syncSelection();

  function updateSkillSession(sessionId, reduce) {
    const before = skillStates.get(sessionId) ?? emptyState();
    const next = reduce(before);
    if (next !== before) {
      skillStates.set(sessionId, next);
      changed.Fire();
    }
  }

  Server.OnEvent("session.skill.activated", { allServers: true }).Connect((event) => {
    const activation = parseActivation(event.data);
    if (!activation) {
      return;
    }
    updateSkillSession(activation.sessionID, (state) => addSkill(state, activation.skill));
  });

  Server.OnEvent("session.execution.started", { allServers: true }).Connect((event) => {
    const data = event.data;
    if (!isRecord(data) || typeof data.sessionID !== "string") {
      return;
    }
    if (skillStates.delete(data.sessionID)) {
      changed.Fire();
    }
  });

  Server.OnEvent("session.execution.succeeded", { allServers: true }).Connect(() => {
    changed.Fire();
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
      return;
    }
    issueLoading.add(key);
    const output = await run("gh", issueViewArgs(repo, number), directory);
    const info = output?.ok ? parseIssueInfo(output.stdout) : null;
    issues.set(key, info ?? { closed: null, title: "", labels: [] });
    issueLoading.delete(key);
    changed.Fire();
  }

  async function loadRepo(directory) {
    if (repoLoading.has(directory)) {
      return;
    }
    repoLoading.add(directory);

    let repo = null;
    const remote = await run("git", ["remote", "get-url", "origin"], directory);
    if (remote?.ok) {
      repo = parseRemoteUrl(remote.stdout);
    }
    if (!repo) {
      const fallback = await run("gh", ["repo", "view", "--json", "nameWithOwner"], directory);
      if (fallback?.ok) {
        repo = parseRepoJson(fallback.stdout);
      }
    }

    repos.set(directory, repo);
    repoLoading.delete(directory);
    changed.Fire();

    const branch = branches.get(directory);
    const number = parseIssueNumber(branch);
    if (typeof repo === "string" && number !== null) {
      void loadIssueState(directory, repo, number);
    }
  }

  async function loadPullRequest(directory, branch) {
    const key = `${directory}\0${branch}`;
    if (pullRequestLoading.has(key)) {
      return;
    }
    pullRequestLoading.add(key);
    const output = await run("gh", pullRequestArgs(branch), directory);
    let info = output?.ok ? parsePullRequest(output.stdout) : null;
    pullRequests.set(key, info);
    changed.Fire();
    const repo = info ? pullRequestRepo(info.url) : null;
    if (info && repo && info.baseRefName && info.headRefName) {
      const compare = await run(
        "gh",
        compareArgs(repo, info.baseRefName, info.headRefName),
        directory,
      );
      const counts = compare?.ok ? parseCompare(compare.stdout) : null;
      if (counts) {
        info = { ...info, aheadBy: counts.aheadBy, behindBy: counts.behindBy };
        pullRequests.set(key, info);
      }
    }
    pullRequestLoading.delete(key);
    changed.Fire();
  }

  async function loadSelectedPullRequest(directory: string, repo: string, number: number) {
    const key = `${directory}\0selected\0${repo}#${number}`;
    if (selectedPullRequestLoading.has(key)) {
      return;
    }
    selectedPullRequestLoading.add(key);
    const output = await run("gh", selectedPullRequestArgs(repo, number), directory);
    let info = output?.ok ? parsePullRequestView(output.stdout) : null;
    if (info) {
      const infoRepo = pullRequestRepo(info.url);
      if (infoRepo && info.baseRefName && info.headRefName) {
        const compare = await run(
          "gh",
          compareArgs(infoRepo, info.baseRefName, info.headRefName),
          directory,
        );
        const counts = compare?.ok ? parseCompare(compare.stdout) : null;
        if (counts) {
          info = { ...info, aheadBy: counts.aheadBy, behindBy: counts.behindBy };
        }
      }
    }
    selectedPullRequests.set(key, info);
    selectedPullRequestLoading.delete(key);
    changed.Fire();
    if (info) {
      const issueNumber = parseIssueNumber(info.headRefName);
      if (issueNumber !== null) {
        void loadIssueState(directory, repo, issueNumber);
      }
    }
  }

  async function loadBranch(directory) {
    if (branchLoading.has(directory)) {
      return;
    }
    branchLoading.add(directory);
    const output = await run("git", ["branch", "--show-current"], directory);
    const branch = output?.ok ? output.stdout.trim() || null : null;
    branches.set(directory, branch);
    branchLoading.delete(directory);
    changed.Fire();

    if (branch) {
      void loadRepo(directory);
      void loadPullRequest(directory, branch);
    }
  }

  function refreshDirectory(directory) {
    branches.delete(directory);
    repos.delete(directory);
    for (const key of [...pullRequests.keys()]) {
      if (key.startsWith(`${directory}\0`)) {
        pullRequests.delete(key);
      }
    }
    for (const key of [...selectedPullRequests.keys()]) {
      if (key.startsWith(`${directory}\0`)) {
        selectedPullRequests.delete(key);
      }
    }
    changed.Fire();
    task.spawn(loadBranch, directory);
  }

  Server.OnEvent("vcs.branch.updated", { allServers: true }).Connect((event) => {
    const directory = event.directory ?? event.data?.location?.directory ?? null;
    if (typeof directory === "string" && directory.length > 0) {
      refreshDirectory(directory);
      return;
    }
    for (const dir of new Set([...branches.keys(), ...repos.keys()])) {
      refreshDirectory(dir);
    }
  });

  let wasRegionOpen = false;
  function watchRegion() {
    if (disposed) {
      return;
    }
    task.delay(0.25, () => {
      if (disposed) {
        return;
      }
      const session = Sessions.Routed();
      if (!session) {
        wasRegionOpen = false;
        watchRegion();
        return;
      }
      const open = Layout.RegionOpen(session.id);
      if (open && !wasRegionOpen) {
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
      if (directory && !branches.has(directory) && !branchLoading.has(directory)) {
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
          const seeded = seedFromMessages(
            skillStates.get(props.sessionId) ?? emptyState(),
            rawSkills,
          );
          const activeSkills = visibleSkills(seeded, ignore, true);

          const branch = directory && branches.has(directory) ? branches.get(directory) : undefined;
          const repo = directory && repos.has(directory) ? repos.get(directory) : undefined;
          const activeSelection =
            selectedSelection && typeof repo === "string" && selectedSelection.repo === repo
              ? selectedSelection
              : null;
          const selectedKey =
            directory && activeSelection
              ? `${directory}\0selected\0${activeSelection.repo}#${activeSelection.number}`
              : null;
          if (
            selectedKey &&
            !selectedPullRequests.has(selectedKey) &&
            !selectedPullRequestLoading.has(selectedKey) &&
            !disposed
          ) {
            task.spawn(
              loadSelectedPullRequest,
              directory,
              activeSelection.repo,
              activeSelection.number,
            );
          }
          const selectedPullRequest = selectedKey
            ? (selectedPullRequests.get(selectedKey) ?? null)
            : null;
          const currentPullRequest =
            directory && branch ? (pullRequests.get(`${directory}\0${branch}`) ?? null) : null;
          const pullRequest = activeSelection ? selectedPullRequest : currentPullRequest;
          const selectedLoading = Boolean(
            selectedKey && selectedPullRequestLoading.has(selectedKey),
          );
          const issueBranch = activeSelection ? (pullRequest?.headRefName ?? "") : branch;
          const issueNumber = parseIssueNumber(issueBranch);
          if (
            directory &&
            typeof repo === "string" &&
            issueNumber !== null &&
            !issues.has(`${repo}#${issueNumber}`) &&
            !issueLoading.has(`${repo}#${issueNumber}`)
          ) {
            task.spawn(loadIssueState, directory, repo, issueNumber);
          }
          const issueLink =
            issueNumber !== null && typeof repo === "string" ? issueUrl(repo, issueNumber) : null;
          const issueInfo =
            issueNumber !== null && typeof repo === "string"
              ? (issues.get(`${repo}#${issueNumber}`) ?? null)
              : null;
          const issueClosed = issueInfo?.closed === true;
          const issueTags = issueInfo?.labels ?? [];
          const pullRequestTags = pullRequest?.labels ?? [];
          const branchLabel = branch === undefined ? "…" : formatBranchLabel(branch);
          const pullRequestText =
            activeSelection && !pullRequest
              ? `#${activeSelection.number} (${selectedLoading ? "loading…" : "unavailable"})`
              : pullRequestLabel(pullRequest);
          const pullRequestTitle = pullRequest?.title || activeSelection?.title || "";
          const mergeText = mergeStatusLabel(pullRequest);
          const mergeColor = TONE_COLOR[mergeStatusTone(pullRequest)];
          const checksText = pullRequest ? formatCheckSummary(pullRequest.checks) : "None";
          const checksColor =
            TONE_COLOR[pullRequest ? checkStatusTone(pullRequest.checks) : "neutral"];
          const commitText = formatCommitSummary(pullRequest);
          const createPullRequestUrl =
            typeof repo === "string" && branch ? compareUrl(repo, branch) : null;
          const pullRequestAction =
            pullRequest?.url ?? (activeSelection ? null : createPullRequestUrl);
          const issueLabel =
            issueNumber === null
              ? "None"
              : `#${issueNumber}${issueClosed ? " (closed)" : " (open)"}`;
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
              ...(activeSelection && pullRequest?.headRefName && pullRequest?.baseRefName
                ? [
                    ui.row({ w: "full", gap: 12, justify: "between" }, [
                      ui.text("PR branch", { size: 12, color: "text-weak" }),
                      ui.text(`${pullRequest.headRefName} → ${pullRequest.baseRefName}`, {
                        size: 11,
                        mono: true,
                        truncate: true,
                        maxW: 220,
                        selectable: true,
                      }),
                    ]),
                  ]
                : []),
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
              ui.button({
                text: pullRequest || activeSelection ? "Open pull request" : "Create pull request",
                icon: "pull-request",
                variant: "outline",
                size: "small",
                w: "full",
                mt: 4,
                disabled: !pullRequestAction,
                onPress: () => openExternal(pullRequestAction),
              }),
              ui.button({
                text: issueLink ? "Open issue" : "No linked issue",
                icon: "issue",
                variant: "outline",
                size: "small",
                w: "full",
                disabled: !issueLink,
                onPress: () => openExternal(issueLink),
              }),
            ]),
          ]);
        },
      );
    },
  });
});
