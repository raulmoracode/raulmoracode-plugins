import ui from "@opencode/ui";
import {
  checkStatusTone,
  compareArgs,
  formatBranchLabel,
  formatCheckSummary,
  formatCommitSummary,
  formatFileCount,
  formatInt,
  formatIssueLabel,
  githubActionLinks,
  isMergedPullRequest,
  isPullRequestQueryUnavailable,
  issueUrl,
  issueViewArgs,
  labelTextColor,
  mergeStatusLabel,
  mergeStatusTone,
  parseCompare,
  parseIssueInfo,
  parseIssueNumber,
  parsePullRequest,
  parseRemoteUrl,
  parseRepoJson,
  pullRequestArgs,
  pullRequestLabel,
  pullRequestRepo,
  refreshDirectoriesForVisibleSidebar,
  visiblePullRequest,
} from "../src/logic.ts";

const TONE_COLOR = {
  success: "status-success",
  danger: "status-danger",
  warning: "status-warning",
  neutral: "text-muted",
};

function tagVariant(tag) {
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
}

function renderRowLabel(icon, label) {
  return ui.row({ gap: 6, align: "center" }, [
    ui.icon(icon, { size: 12, color: "text-weak" }),
    ui.text(label, { size: 12, color: "text-weak" }),
  ]);
}

function renderTags(prefix, labels) {
  return labels.length > 0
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
}

export function createGitHub({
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
}) {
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
  const issues = new Map();
  const issueLoading = new Set();
  const issuePending = new Set();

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

  function branchFor(directory) {
    return branches.get(directory);
  }

  function knownDirectories() {
    return new Set([...branches.keys(), ...repos.keys()]);
  }

  subscribe(Server.OnEvent("session.execution.succeeded", { allServers: true }), () => {
    if (isDisposed()) {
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
      knownDirectories(),
    );
    for (const directory of directories) {
      refreshGitHub(directory);
    }
  });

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
      if (isDisposed() || epoch !== epochFor(directory)) {
        return;
      }
      if (output?.ok) {
        info = parseIssueInfo(output.stdout);
        if (info) {
          completed = true;
        }
      }
    } finally {
      if (!isDisposed() && epoch === epochFor(directory)) {
        if (completed && info) {
          issues.set(key, info);
        } else if (!issues.has(key)) {
          issues.set(key, { closed: null, title: "", labels: [] });
        }
        notify();
      }
      issueLoading.delete(key);
      const retry = issuePending.delete(key);
      if (!isDisposed() && retry) {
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
      if (isDisposed() || epoch !== epochFor(directory)) {
        return;
      }
      if (remote?.ok) {
        repo = parseRemoteUrl(remote.stdout);
      }
      if (!repo) {
        const fallback = await run("gh", ["repo", "view", "--json", "nameWithOwner"], directory);
        if (isDisposed() || epoch !== epochFor(directory)) {
          return;
        }
        if (fallback?.ok) {
          repo = parseRepoJson(fallback.stdout);
        }
      }
      completed = true;
    } finally {
      if (completed && !isDisposed() && epoch === epochFor(directory)) {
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
      if (!isDisposed() && retry) {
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
      if (isDisposed() || epoch !== epochFor(directory)) {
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
        if (isDisposed() || epoch !== epochFor(directory)) {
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
      if (!isDisposed() && epoch === epochFor(directory)) {
        notify();
      }
      pullRequestLoading.delete(key);
      const retry = pullRequestPending.delete(key);
      if (!isDisposed() && retry) {
        void loadPullRequest(directory, branch);
      }
    }
  }

  function refreshGitHub(directory, showCardLoading = false) {
    if (!directory || isDisposed()) {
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
      cards.refresh(directory);
    } else {
      task.spawn(cards.load, directory, true);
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
      if (isDisposed() || epoch !== epochFor(directory)) {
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
      if (!isDisposed()) {
        notify();
      }
      if (!isDisposed() && retry) {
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
    cards.clear(directory);
    notify();
    task.spawn(loadBranch, directory);
    task.spawn(cards.load, directory, true);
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
    task.spawn(cards.load, directory, true);
  }

  subscribe(Server.OnEvent("vcs.branch.updated", { allServers: true }), (event) => {
    if (isDisposed()) {
      return;
    }
    const directory = event.directory ?? event.data?.location?.directory ?? null;
    if (typeof directory === "string" && directory.length > 0) {
      refreshDirectory(directory);
      return;
    }
    for (const dir of knownDirectories()) {
      refreshDirectory(dir);
    }
  });

  function ensureBranchLoaded(directory) {
    if (
      directory &&
      !branches.has(directory) &&
      !branchLoading.has(directory) &&
      !branchFailed.has(directory) &&
      !isDisposed()
    ) {
      task.spawn(loadBranch, directory);
    }
  }

  function renderSection(directory) {
    const branchFailedHere = Boolean(directory && branchFailed.has(directory));
    const branch = directory && branches.has(directory) ? branches.get(directory) : undefined;
    const repo = directory && repos.has(directory) ? repos.get(directory) : undefined;
    const pullRequestKey = directory && branch ? `${directory}\0${branch}` : null;
    const cachedPullRequest = pullRequestKey ? (pullRequests.get(pullRequestKey) ?? null) : null;
    const pullRequestFailedHere = Boolean(pullRequestKey && pullRequestFailed.has(pullRequestKey));
    const pullRequestUnavailable = isPullRequestQueryUnavailable(
      branchFailedHere,
      pullRequestFailedHere,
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
      branch === undefined ? (branchFailedHere ? "Unavailable" : "…") : formatBranchLabel(branch);
    const pullRequestText = pullRequestLabel(pullRequest, pullRequestUnavailable);
    const pullRequestTitle = pullRequest?.title ?? "";
    const mergeText = mergeStatusLabel(pullRequest, pullRequestUnavailable);
    const mergeColor = TONE_COLOR[mergeStatusTone(pullRequest)];
    const checksText = pullRequest
      ? formatCheckSummary(pullRequest.checks)
      : pullRequestUnavailable
        ? "Unavailable"
        : "None";
    const checksColor = TONE_COLOR[pullRequest ? checkStatusTone(pullRequest.checks) : "neutral"];
    const commitText = pullRequest
      ? formatCommitSummary(pullRequest)
      : pullRequestUnavailable
        ? "Unavailable"
        : "None";
    const issueState =
      issueNumber === null
        ? null
        : typeof repo === "string"
          ? issueInfo
          : { closed: null, title: "", labels: [] };
    const issueLabel = formatIssueLabel(issueNumber, issueState);

    const nodes = mergedPullRequest
      ? []
      : [
          ui.divider({ w: "full" }),
          ui.col({ w: "full", gap: 8 }, [
            ui.text("GitHub", { size: 13, weight: "semibold" }),
            ...(pullRequest
              ? [
                  ui.row({ w: "full", gap: 12, justify: "between" }, [
                    renderRowLabel("check", "Checks"),
                    ui.text(checksText, { size: 12, color: checksColor }),
                  ]),
                  ui.row({ w: "full", gap: 12, justify: "between" }, [
                    renderRowLabel("commit", "Commits"),
                    ui.text(commitText, { size: 12, tabular: true }),
                  ]),
                ]
              : []),
            ui.row({ w: "full", gap: 12, justify: "between" }, [
              renderRowLabel("branch", "Branch"),
              ui.text(branchLabel, {
                size: 12,
                weight: "medium",
                mono: true,
                wrap: true,
                grow: 1,
                shrink: true,
                minW: 0,
                textAlign: "end",
                selectable: true,
              }),
            ]),
            ui.row({ w: "full", gap: 10, justify: "between", align: "center" }, [
              renderRowLabel("pull-request", "Pull request"),
              ...(pullRequestTitle
                ? [
                    ui.text(pullRequestTitle, {
                      size: 11,
                      weight: "bold",
                      color: "text-base",
                      truncate: true,
                      grow: 1,
                    }),
                  ]
                : []),
              ui.text(pullRequestText, { size: 12 }),
            ]),
            ui.row({ w: "full", gap: 10, justify: "between", align: "center" }, [
              renderRowLabel("issue", "Issue"),
              ...(issueInfo?.title
                ? [
                    ui.text(issueInfo.title, {
                      size: 11,
                      weight: "bold",
                      color: "text-base",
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
                    renderRowLabel("merge", "Merge"),
                    ui.text(mergeText, { size: 12, color: mergeColor }),
                  ]),
                  ui.row({ w: "full", gap: 12, justify: "between" }, [
                    renderRowLabel("changes", "Changes"),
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
              renderRowLabel("tag", "PR tags"),
              ui.row(
                { gap: 4, wrap: true, justify: "end", grow: 1 },
                renderTags("pr", pullRequestTags),
              ),
            ]),
            ui.row({ w: "full", gap: 12, justify: "between", align: "start" }, [
              renderRowLabel("tag", "Issue tags"),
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
        ];

    return {
      nodes,
      branch,
      pullRequestNumber: pullRequest?.number ?? null,
    };
  }

  return {
    branchFor,
    knownDirectories,
    waitForBranch,
    refreshDirectory,
    reloadDirectory,
    refreshGitHub,
    ensureBranchLoaded,
    renderSection,
  };
}
