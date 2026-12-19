import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  formatBranchLabel,
  issueUrl,
  issueViewArgs,
  parseIssueClosed,
  parseIssueNumber,
  parsePullRequest,
  parseRemoteUrl,
  parseRepoJson,
  pullRequestArgs,
} from "../src/logic.ts";

const COMMAND_TIMEOUT_SECONDS = 8;

export default plugin.defineWindow((ctx) => {
  const Process = ctx.GetService("Process");
  const System = ctx.GetService("System");
  const Toast = ctx.GetService("Toast");
  const Server = ctx.GetService("Server");
  const changed = ctx.CreateSignal();

  const branches = new Map();
  const branchLoading = new Set();
  const repos = new Map();
  const repoLoading = new Set();
  const pullRequests = new Map();
  const pullRequestLoading = new Set();
  const issues = new Map();
  const issueLoading = new Set();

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

  function openExternal(title, url) {
    if (!url) {
      return;
    }
    try {
      System.OpenExternal(url);
    } catch {
      Toast.Show({
        title,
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
    issues.set(key, output?.ok ? parseIssueClosed(output.stdout) === true : false);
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
    pullRequests.set(key, output?.ok ? parsePullRequest(output.stdout) : null);
    pullRequestLoading.delete(key);
    changed.Fire();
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
    changed.Fire();
    task.spawn(loadBranch, directory);
  }

  Server.OnEvent("vcs.branch.updated").Connect((event) => {
    const directory = event.directory ?? event.data?.location?.directory ?? null;
    if (typeof directory === "string" && directory.length > 0) {
      refreshDirectory(directory);
      return;
    }
    for (const dir of new Set([...branches.keys(), ...repos.keys()])) {
      refreshDirectory(dir);
    }
  });

  ctx.AddPanel({
    id: "main",
    title: "Branch",
    description: "Current branch, pull request and issue links",
    order: 70,
    render: (view, props) => {
      const directory = props.directory;
      if (!directory) {
        return null;
      }

      if (!branches.has(directory) && !branchLoading.has(directory)) {
        task.spawn(loadBranch, directory);
      }

      const branch = branches.has(directory) ? branches.get(directory) : undefined;
      const repo = repos.has(directory) ? repos.get(directory) : undefined;
      const pullRequest = branch ? (pullRequests.get(`${directory}\0${branch}`) ?? null) : null;
      const issueNumber = parseIssueNumber(branch);
      const issueLink =
        issueNumber !== null && typeof repo === "string" ? issueUrl(repo, issueNumber) : null;
      const issueClosed =
        issueNumber !== null && typeof repo === "string"
          ? issues.get(`${repo}#${issueNumber}`) === true
          : false;

      return view.Memo(
        "branch-panel",
        `${props.sessionId}:${directory}:${changed.Version()}`,
        () => {
          const branchLabel = branch === undefined ? "…" : formatBranchLabel(branch);
          const pullRequestLabel = pullRequest
            ? pullRequest.state === "MERGED"
              ? "Merged"
              : pullRequest.state === "CLOSED"
                ? "Closed"
                : "Open"
            : "None";
          const issueLabel =
            issueNumber === null
              ? "None"
              : `#${issueNumber}${issueClosed ? " (closed)" : " (open)"}`;

          return ui.col({ w: "full", gap: 12, pad: 16 }, [
            ui.text("Branch", { size: 15, weight: "semibold" }),
            ui.col({ w: "full", gap: 4 }, [
              ui.row({ w: "full", gap: 12, justify: "between" }, [
                ui.text("Current", { size: 13, color: "text-weak" }),
                ui.text(branchLabel, {
                  size: 13,
                  weight: "medium",
                  mono: true,
                  truncate: true,
                  maxW: 240,
                  selectable: true,
                }),
              ]),
              ui.row({ w: "full", gap: 12, justify: "between" }, [
                ui.text("Pull request", { size: 13, color: "text-weak" }),
                ui.text(pullRequestLabel, { size: 13, color: "text-base" }),
              ]),
              ui.row({ w: "full", gap: 12, justify: "between" }, [
                ui.text("Issue", { size: 13, color: "text-weak" }),
                ui.text(issueLabel, { size: 13, color: "text-base" }),
              ]),
            ]),
            ui.col({ w: "full", gap: 8 }, [
              ui.button({
                text: pullRequest ? "Open pull request" : "No pull request",
                icon: "arrow-up-right",
                variant: "outline",
                size: "small",
                w: "full",
                disabled: !pullRequest,
                onPress: () => openExternal("Branch", pullRequest?.url ?? null),
              }),
              ui.button({
                text: issueLink ? `Open issue #${issueNumber}` : "No linked issue",
                icon: "arrow-up-right",
                variant: "outline",
                size: "small",
                w: "full",
                disabled: !issueLink,
                onPress: () => openExternal("Branch", issueLink),
              }),
            ]),
          ]);
        },
      );
    },
  });
});
