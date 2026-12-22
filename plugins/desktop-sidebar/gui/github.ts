import ui from "@opencode/ui";
import type { IssueInfo, LabelInfo, PullRequestInfo } from "../src/logic.ts";
import {
  checkStatusTone,
  compareArgs,
  createKeyedTaskQueue,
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
import type { PullRequestsController } from "./pull-requests";

type Subscribe = <Event>(
  signal: GuiEventSignal<Event>,
  handler: (event: Event) => void,
) => GuiSignalConnection;

interface GitHubDeps {
  readonly Server: GuiServices["Server"];
  readonly Sessions: GuiServices["Sessions"];
  readonly Layout: GuiServices["Layout"];
  readonly System: GuiServices["System"];
  readonly Toast: GuiServices["Toast"];
  readonly run: (
    program: string,
    args: readonly string[],
    directory: string,
  ) => Promise<GuiProcessResult | null>;
  readonly subscribe: Subscribe;
  readonly isDisposed: () => boolean;
  readonly notify: () => void;
  readonly epochFor: (directory: string) => number;
  readonly bumpEpoch: (directory: string) => number;
  readonly cards: PullRequestsController;
}

export interface GitHubSection {
  readonly nodes: readonly GuiNode[];
  readonly branch: string | null | undefined;
  readonly pullRequestNumber: number | null;
}

export interface GitHubController {
  branchFor(directory: string): string | null | undefined;
  knownDirectories(): Set<string>;
  refreshDirectory(directory: string | null | undefined): Promise<void>;
  reloadDirectory(directory: string | null | undefined): Promise<void>;
  refreshGitHub(directory: string | null | undefined): void;
  ensureBranchLoaded(directory: string | null | undefined): void;
  renderSection(directory: string | null | undefined): GitHubSection;
}

const TONE_COLOR = {
  success: "status-success",
  danger: "status-danger",
  warning: "status-warning",
  neutral: "text-muted",
};

function tagVariant(tag: string): "warning" | "accent" | "subtle" | "neutral" {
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

function renderRowLabel(icon: string, label: string): GuiNode {
  return ui.row({ gap: 6, align: "center" }, [
    ui.icon(icon, { size: 12, color: "text-weak" }),
    ui.text(label, { size: 12, color: "text-weak" }),
  ]);
}

function renderTags(prefix: string, labels: readonly LabelInfo[]): GuiNode[] {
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
}: GitHubDeps): GitHubController {
  const branches = new Map<string, string | null>();
  const branchQueue = createKeyedTaskQueue();
  const branchFailed = new Set<string>();
  const repos = new Map<string, string | null>();
  const repoQueue = createKeyedTaskQueue();
  const pullRequests = new Map<string, PullRequestInfo | null>();
  const pullRequestQueue = createKeyedTaskQueue();
  const pullRequestFailed = new Set<string>();
  const issues = new Map<string, IssueInfo>();
  const issueQueue = createKeyedTaskQueue();

  function issueCacheKey(directory: string, repo: string, number: number): string {
    return `${directory}\0${repo}#${number}`;
  }

  function directoryPrefix(directory: string): string {
    return `${directory}\0`;
  }

  function deleteDirectoryEntries<T>(map: Map<string, T>, directory: string) {
    const prefix = directoryPrefix(directory);
    for (const key of [...map.keys()]) {
      if (key.startsWith(prefix)) {
        map.delete(key);
      }
    }
  }

  function deleteDirectorySet(set: Set<string>, directory: string) {
    const prefix = directoryPrefix(directory);
    for (const key of [...set]) {
      if (key.startsWith(prefix)) {
        set.delete(key);
      }
    }
  }

  function clearBranchScoped(directory: string) {
    deleteDirectoryEntries(pullRequests, directory);
    deleteDirectorySet(pullRequestFailed, directory);
    deleteDirectoryEntries(issues, directory);
  }

  function branchFor(directory: string) {
    return branches.get(directory);
  }

  function knownDirectories(): Set<string> {
    const directories = new Set<string>([...branches.keys(), ...repos.keys(), ...branchFailed]);
    for (const key of [...pullRequests.keys(), ...pullRequestFailed, ...issues.keys()]) {
      const separator = key.indexOf("\0");
      if (separator > 0) {
        directories.add(key.slice(0, separator));
      }
    }
    const routed = Sessions.Routed();
    if (routed && typeof routed.directory === "string" && routed.directory.length > 0) {
      directories.add(routed.directory);
    }
    return directories;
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

  async function openExternal(url: string | null | undefined) {
    if (!url) {
      return;
    }
    try {
      await System.OpenExternal(url);
    } catch {
      Toast.Show({
        title: "Sidebar",
        description: "Could not open the link.",
        variant: "error",
      });
    }
  }

  function loadIssueState(directory: string, repo: string, number: number): Promise<void> {
    const key = issueCacheKey(directory, repo, number);
    return issueQueue.run(key, async () => {
      const epoch = epochFor(directory);
      let info: IssueInfo | null = null;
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
      }
    });
  }

  function loadRepo(directory: string): Promise<void> {
    return repoQueue.run(directory, async () => {
      let epoch = epochFor(directory);
      let repo: string | null = null;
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
          const previous = repos.get(directory);
          if (repo !== null) {
            if (previous !== undefined && previous !== repo) {
              deleteDirectoryEntries(issues, directory);
              if (previous !== null) {
                epoch = bumpEpoch(directory);
              }
            }
            repos.set(directory, repo);
          } else if (!repos.has(directory)) {
            repos.set(directory, null);
          }
          notify();
        }
      }
      if (isDisposed() || epoch !== epochFor(directory)) {
        return;
      }
      const effectiveRepo = repos.get(directory);
      const branch = branches.get(directory);
      const issueNumber = parseIssueNumber(branch);
      if (typeof effectiveRepo === "string" && issueNumber !== null) {
        await loadIssueState(directory, effectiveRepo, issueNumber);
      }
    });
  }

  function loadPullRequest(directory: string, branch: string): Promise<void> {
    const key = `${directory}\0${branch}`;
    return pullRequestQueue.run(key, async () => {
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
      }
    });
  }

  function refreshGitHub(directory: string | null | undefined) {
    if (!directory || isDisposed()) {
      return;
    }
    const branch = branches.get(directory);
    if (typeof branch === "string" && branch.length > 0) {
      void loadPullRequest(directory, branch);
    } else {
      void loadBranch(directory);
    }
    const repo = repos.get(directory);
    if (typeof repo === "string") {
      const issueNumber = parseIssueNumber(branch);
      if (issueNumber !== null) {
        void loadIssueState(directory, repo, issueNumber);
      }
    } else {
      void loadRepo(directory);
    }
    void cards.load(directory, true);
  }

  function loadBranch(directory: string): Promise<void> {
    return branchQueue.run(directory, async () => {
      const epoch = epochFor(directory);
      branchFailed.delete(directory);
      try {
        const output = await run("git", ["branch", "--show-current"], directory);
        if (isDisposed() || epoch !== epochFor(directory)) {
          return;
        }
        if (output?.ok) {
          const previous = branches.get(directory);
          const branch = output.stdout.trim() || null;
          branches.set(directory, branch);
          branchFailed.delete(directory);
          if (previous !== undefined && previous !== branch) {
            clearBranchScoped(directory);
            bumpEpoch(directory);
          }
          notify();
        } else if (!branches.has(directory)) {
          branchFailed.add(directory);
        }
      } finally {
        if (!isDisposed()) {
          notify();
        }
      }
      if (isDisposed()) {
        return;
      }
      await loadRepo(directory);
      if (isDisposed()) {
        return;
      }
      const branch = branches.get(directory);
      if (typeof branch === "string" && branch.length > 0) {
        await loadPullRequest(directory, branch);
      }
    });
  }

  function refreshDirectory(directory: string | null | undefined): Promise<void> {
    if (!directory || isDisposed()) {
      return Promise.resolve();
    }
    bumpEpoch(directory);
    const branch = loadBranch(directory);
    const cardsPromise = cards.load(directory, true);
    return Promise.all([branch, cardsPromise]).then(() => undefined);
  }

  function reloadDirectory(directory: string | null | undefined): Promise<void> {
    return refreshDirectory(directory);
  }

  subscribe(Server.OnEvent("vcs.branch.updated", { allServers: true }), (event) => {
    if (isDisposed()) {
      return;
    }
    const directory = event.directory ?? event.data?.location?.directory ?? null;
    if (typeof directory === "string" && directory.length > 0) {
      void refreshDirectory(directory);
      return;
    }
    for (const dir of knownDirectories()) {
      void refreshDirectory(dir);
    }
  });

  function ensureBranchLoaded(directory: string | null | undefined) {
    if (
      directory &&
      !branches.has(directory) &&
      !branchQueue.isRunning(directory) &&
      !branchFailed.has(directory) &&
      !isDisposed()
    ) {
      void loadBranch(directory);
    }
  }

  function renderSection(directory: string | null | undefined): GitHubSection {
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
      issueNumber !== null && typeof repo === "string" && directory
        ? (issues.get(issueCacheKey(directory, repo, issueNumber)) ?? null)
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
    const issueLabel = branchFailedHere
      ? formatIssueLabel(issueNumber, issueState, true)
      : branch === undefined
        ? "…"
        : formatIssueLabel(issueNumber, issueState);

    const nodes = mergedPullRequest
      ? []
      : [
          ui.divider({ w: "full" }),
          ui.col({ w: "full", gap: 8 }, [
            ui.text("GitHub", { size: 13, weight: "semibold" }),
            ...(pullRequest || pullRequestUnavailable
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
            ...(pullRequest || pullRequestUnavailable
              ? [
                  ui.row({ w: "full", gap: 12, justify: "between" }, [
                    renderRowLabel("merge", "Merge"),
                    ui.text(mergeText, { size: 12, color: mergeColor }),
                  ]),
                  ...(pullRequest
                    ? [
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
                    onPress: () => {
                      void openExternal(pullRequestAction);
                    },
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
                    onPress: () => {
                      void openExternal(issueAction);
                    },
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
    refreshDirectory,
    reloadDirectory,
    refreshGitHub,
    ensureBranchLoaded,
    renderSection,
  };
}
