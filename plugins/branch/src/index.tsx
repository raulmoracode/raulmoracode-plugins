/** @jsxImportSource @opentui/solid */

import { execFile } from "node:child_process";
import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { TextAttributes } from "@opentui/core";
import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import {
  formatBranchLabel,
  type IconMode,
  iconSet,
  issueUrl,
  issueViewArgs,
  isWithinProject,
  type PullRequestInfo,
  parseIconMode,
  parseIssueClosed,
  parseIssueNumber,
  parsePullRequest,
  parseRemoteUrl,
  parseRepoJson,
  projectRootFrom,
  pullRequestArgs,
} from "./logic";

const COMMAND_TIMEOUT_MS = 8_000;
const MAX_OUTPUT_BYTES = 64 * 1024;

function run(command: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { cwd, timeout: COMMAND_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES, windowsHide: true },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(stdout);
      },
    );
  });
}

function optionValue(options: unknown, key: string): unknown {
  if (!options || typeof options !== "object") {
    return undefined;
  }
  return (options as Record<string, unknown>)[key];
}

async function resolveRepo(directory: string): Promise<string | null> {
  try {
    const remote = await run("git", ["remote", "get-url", "origin"], directory);
    const repo = parseRemoteUrl(remote);
    if (repo) {
      return repo;
    }
  } catch {
    // No usable origin remote; try the GitHub CLI below.
  }

  try {
    const output = await run("gh", ["repo", "view", "--json", "nameWithOwner"], directory);
    return parseRepoJson(output);
  } catch {
    return null;
  }
}

async function resolvePullRequest(
  directory: string,
  branch: string,
): Promise<PullRequestInfo | null> {
  try {
    const output = await run("gh", pullRequestArgs(branch), directory);
    return parsePullRequest(output);
  } catch {
    return null;
  }
}

async function resolveIssueClosed(
  directory: string,
  repo: string,
  number: number,
): Promise<boolean> {
  try {
    const output = await run("gh", issueViewArgs(repo, number), directory);
    return parseIssueClosed(output) === true;
  } catch {
    return false;
  }
}

function openerForPlatform(platform: NodeJS.Platform): string | null {
  if (platform === "darwin") {
    return "open";
  }
  if (platform === "linux") {
    return "xdg-open";
  }
  return null;
}

function View(props: { sessionID: string; icons: IconMode }) {
  const context = usePlugin();
  const theme = () => context.theme;
  const glyphs = iconSet(props.icons);

  let disposed = false;
  let repoRequest = 0;
  let pullRequestRequest = 0;
  let issueRequest = 0;

  const session = createMemo(() => context.data.session.get(props.sessionID));
  const location = createMemo(() => {
    const directory = session()?.location.directory;
    return directory ? { directory } : (context.location ?? context.data.location.default());
  });
  const branch = createMemo(() => context.data.location.vcs.info(location())?.branch.current);

  const [repo, setRepo] = createSignal<string | null>(null);
  const [pullRequest, setPullRequest] = createSignal<PullRequestInfo | null>(null);
  const [issueClosed, setIssueClosed] = createSignal(false);
  const [busy, setBusy] = createSignal(false);

  const repoCache = new Map<string, string | null>();
  const repoPending = new Map<string, Promise<string | null>>();
  const pullRequestCache = new Map<string, PullRequestInfo | null>();
  const pullRequestPending = new Map<string, Promise<PullRequestInfo | null>>();
  const issueStateCache = new Map<string, boolean>();
  const issueStatePending = new Map<string, Promise<boolean>>();

  function loadRepo(directory: string): Promise<string | null> {
    const cached = repoCache.get(directory);
    if (cached !== undefined) {
      return Promise.resolve(cached);
    }

    const pending = repoPending.get(directory);
    if (pending) {
      return pending;
    }

    const request = resolveRepo(directory).then((value) => {
      repoCache.set(directory, value);
      repoPending.delete(directory);
      return value;
    });
    repoPending.set(directory, request);
    return request;
  }

  function loadPullRequest(directory: string, branchName: string): Promise<PullRequestInfo | null> {
    const key = `${directory}\0${branchName}`;
    const cached = pullRequestCache.get(key);
    if (cached !== undefined) {
      return Promise.resolve(cached);
    }

    const pending = pullRequestPending.get(key);
    if (pending) {
      return pending;
    }

    const request = resolvePullRequest(directory, branchName).then((value) => {
      pullRequestCache.set(key, value);
      pullRequestPending.delete(key);
      return value;
    });
    pullRequestPending.set(key, request);
    return request;
  }

  function loadIssueState(directory: string, repoName: string, number: number): Promise<boolean> {
    const key = `${repoName}#${number}`;
    const cached = issueStateCache.get(key);
    if (cached !== undefined) {
      return Promise.resolve(cached);
    }

    const pending = issueStatePending.get(key);
    if (pending) {
      return pending;
    }

    const request = resolveIssueClosed(directory, repoName, number).then((value) => {
      issueStateCache.set(key, value);
      issueStatePending.delete(key);
      return value;
    });
    issueStatePending.set(key, request);
    return request;
  }

  createEffect(() => {
    void context.data.location.vcs.sync(location()).catch(() => {});
  });

  const unsubscribe = context.data.on("vcs.branch.updated", (event) => {
    const directory = location().directory;
    const updated = event.location?.directory;
    if (updated && updated !== directory) {
      return;
    }
    void context.data.location.vcs.sync(location()).catch(() => {});
  });
  onCleanup(unsubscribe);

  createEffect(() => {
    const directory = location().directory;
    const currentBranch = branch();
    if (!directory || !currentBranch) {
      setRepo(null);
      return;
    }

    const request = ++repoRequest;
    void loadRepo(directory).then((value) => {
      if (!disposed && request === repoRequest) {
        setRepo(value);
      }
    });
  });

  createEffect(() => {
    const directory = location().directory;
    const currentBranch = branch();
    if (!directory || !currentBranch) {
      setPullRequest(null);
      return;
    }

    const request = ++pullRequestRequest;
    void loadPullRequest(directory, currentBranch).then((value) => {
      if (!disposed && request === pullRequestRequest) {
        setPullRequest(value);
      }
    });
  });

  const issue = createMemo(() => {
    const number = parseIssueNumber(branch());
    const name = repo();
    if (number === null || name === null) {
      return null;
    }
    return issueUrl(name, number);
  });

  createEffect(() => {
    const directory = location().directory;
    const number = parseIssueNumber(branch());
    const name = repo();
    if (!directory || number === null || name === null) {
      setIssueClosed(false);
      return;
    }

    const request = ++issueRequest;
    void loadIssueState(directory, name, number).then((closed) => {
      if (!disposed && request === issueRequest) {
        setIssueClosed(closed);
      }
    });
  });

  const pullRequestGlyph = createMemo(() => {
    const pr = pullRequest();
    if (!pr) {
      return glyphs.pullRequest;
    }
    if (pr.state === "MERGED") {
      return glyphs.pullRequestMerged;
    }
    return pr.state === "CLOSED" ? glyphs.pullRequestClosed : glyphs.pullRequest;
  });

  const issueGlyph = createMemo(() => (issueClosed() ? glyphs.issueClosed : glyphs.issue));

  async function openLink(url: string | null) {
    if (!url || busy()) {
      return;
    }

    const directory = location().directory;
    if (!directory) {
      return;
    }

    const command = openerForPlatform(process.platform);
    if (!command) {
      context.ui.toast.show({
        title: "Branch",
        message: "Opening links is supported on macOS and Linux.",
        variant: "warning",
        sessionID: props.sessionID,
      });
      return;
    }

    setBusy(true);
    try {
      await run(command, [url], directory);
    } catch {
      context.ui.toast.show({
        title: "Branch",
        message: "Could not open the link.",
        variant: "error",
        sessionID: props.sessionID,
      });
    } finally {
      setBusy(false);
    }
  }

  const openPullRequest = () => {
    void openLink(pullRequest()?.url ?? null);
  };
  const openIssue = () => {
    void openLink(issue());
  };

  onCleanup(() => {
    disposed = true;
  });

  return (
    <box>
      <text fg={theme().text.base} attributes={TextAttributes.BOLD}>
        Branch
      </text>
      <box flexDirection="row" gap={1}>
        <text fg={theme().text.base} selectable={false}>
          {glyphs.branch} {formatBranchLabel(branch())}
        </text>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: OpenTUI text renderables accept mouse handlers. */}
        <text
          fg={pullRequest() ? theme().hue.accent[200] : theme().text.muted}
          selectable={false}
          onMouseDown={pullRequest() ? openPullRequest : undefined}
        >
          {pullRequestGlyph()}
        </text>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: OpenTUI text renderables accept mouse handlers. */}
        <text
          fg={issue() ? theme().hue.accent[200] : theme().text.muted}
          selectable={false}
          onMouseDown={issue() ? openIssue : undefined}
        >
          {issueGlyph()}
        </text>
      </box>
    </box>
  );
}

export default Plugin.define({
  id: "raulmoracode.branch",
  setup(context) {
    const iconMode = parseIconMode(optionValue(context.options, "icons"));
    const projectDirectory =
      projectRootFrom(import.meta.url) ??
      context.location?.directory ??
      context.data.location.default().directory;
    context.ui.slot({
      append: "sidebar.content",
      render: (input) => {
        const directory = context.data.session.get(input.sessionID)?.location.directory;
        if (!isWithinProject(directory, projectDirectory)) {
          return null;
        }
        return <View sessionID={input.sessionID} icons={iconMode} />;
      },
    });
  },
});
