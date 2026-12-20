/** @jsxImportSource @opentui/solid */

import { execFile } from "node:child_process";
import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { TextAttributes } from "@opentui/core";
import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import {
  type CacheOutcome,
  createLoaderCache,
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
  sameDirectory,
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

async function resolveRepo(directory: string): Promise<CacheOutcome<string | null>> {
  let anySucceeded = false;
  let anyFailed = false;

  try {
    const remote = await run("git", ["remote", "get-url", "origin"], directory);
    anySucceeded = true;
    const repo = parseRemoteUrl(remote);
    if (repo) {
      return { value: repo, cacheable: true };
    }
  } catch {
    // No usable origin remote; try the GitHub CLI below.
    anyFailed = true;
  }

  try {
    const output = await run("gh", ["repo", "view", "--json", "nameWithOwner"], directory);
    anySucceeded = true;
    const repo = parseRepoJson(output);
    if (repo) {
      return { value: repo, cacheable: true };
    }
  } catch {
    anyFailed = true;
  }

  return { value: null, cacheable: anySucceeded && !anyFailed };
}

async function resolvePullRequest(
  directory: string,
  branch: string,
): Promise<CacheOutcome<PullRequestInfo | null>> {
  try {
    const output = await run("gh", pullRequestArgs(branch), directory);
    return { value: parsePullRequest(output), cacheable: true };
  } catch {
    return { value: null, cacheable: false };
  }
}

async function resolveIssueClosed(
  directory: string,
  repo: string,
  number: number,
): Promise<CacheOutcome<boolean>> {
  try {
    const output = await run("gh", issueViewArgs(repo, number), directory);
    const closed = parseIssueClosed(output);
    return { value: closed === true, cacheable: closed !== null };
  } catch {
    return { value: false, cacheable: false };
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
  const [refresh, setRefresh] = createSignal(0);

  const repoCache = createLoaderCache<string | null>();
  const pullRequestCache = createLoaderCache<PullRequestInfo | null>();
  const issueStateCache = createLoaderCache<boolean>();

  function loadRepo(directory: string): Promise<string | null> {
    return repoCache.load(directory, () => resolveRepo(directory));
  }

  function loadPullRequest(directory: string, branchName: string): Promise<PullRequestInfo | null> {
    return pullRequestCache.load(`${directory}\0${branchName}`, () =>
      resolvePullRequest(directory, branchName),
    );
  }

  function loadIssueState(directory: string, repoName: string, number: number): Promise<boolean> {
    return issueStateCache.load(`${repoName}#${number}`, () =>
      resolveIssueClosed(directory, repoName, number),
    );
  }

  function invalidateAndRefresh() {
    repoCache.invalidate();
    pullRequestCache.invalidate();
    issueStateCache.invalidate();
    setRefresh((value) => value + 1);
  }

  createEffect(() => {
    void context.data.location.vcs.sync(location()).catch(() => {});
  });

  const unsubscribeBranch = context.data.on("vcs.branch.updated", (event) => {
    const directory = location().directory;
    const updated = event.location?.directory;
    if (updated && !sameDirectory(updated, directory)) {
      return;
    }
    invalidateAndRefresh();
    void context.data.location.vcs.sync(location()).catch(() => {});
  });

  const unsubscribeSucceeded = context.data.on("session.execution.succeeded", (event) => {
    const data: unknown = event.data;
    const sessionID =
      data && typeof data === "object" ? (data as { sessionID?: unknown }).sessionID : undefined;
    if (
      sessionID !== props.sessionID &&
      !sameDirectory(event.location?.directory, location().directory)
    ) {
      return;
    }
    invalidateAndRefresh();
    void context.data.location.vcs.sync(location()).catch(() => {});
  });

  onCleanup(() => {
    unsubscribeBranch();
    unsubscribeSucceeded();
  });

  createEffect(() => {
    refresh();
    const directory = location().directory;
    const currentBranch = branch();
    const request = ++repoRequest;
    if (!directory || !currentBranch) {
      setRepo(null);
      return;
    }

    setRepo(null);
    void loadRepo(directory)
      .then((value) => {
        if (!disposed && request === repoRequest) {
          setRepo(value);
        }
      })
      .catch(() => {
        if (!disposed && request === repoRequest) {
          setRepo(null);
        }
      });
  });

  createEffect(() => {
    refresh();
    const directory = location().directory;
    const currentBranch = branch();
    const request = ++pullRequestRequest;
    if (!directory || !currentBranch) {
      setPullRequest(null);
      return;
    }

    setPullRequest(null);
    void loadPullRequest(directory, currentBranch)
      .then((value) => {
        if (!disposed && request === pullRequestRequest) {
          setPullRequest(value);
        }
      })
      .catch(() => {
        if (!disposed && request === pullRequestRequest) {
          setPullRequest(null);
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
    refresh();
    const directory = location().directory;
    const number = parseIssueNumber(branch());
    const name = repo();
    const request = ++issueRequest;
    if (!directory || number === null || name === null) {
      setIssueClosed(false);
      return;
    }

    setIssueClosed(false);
    void loadIssueState(directory, name, number)
      .then((closed) => {
        if (!disposed && request === issueRequest) {
          setIssueClosed(closed);
        }
      })
      .catch(() => {
        if (!disposed && request === issueRequest) {
          setIssueClosed(false);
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
          focusable={pullRequest() !== null}
          onMouseDown={pullRequest() ? openPullRequest : undefined}
          onKeyDown={(key) => {
            if (key.name === "return" || key.name === "enter" || key.name === "space") {
              key.preventDefault();
              openPullRequest();
            }
          }}
        >
          {pullRequestGlyph()}
        </text>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: OpenTUI text renderables accept mouse handlers. */}
        <text
          fg={issue() ? theme().hue.accent[200] : theme().text.muted}
          selectable={false}
          focusable={issue() !== null}
          onMouseDown={issue() ? openIssue : undefined}
          onKeyDown={(key) => {
            if (key.name === "return" || key.name === "enter" || key.name === "space") {
              key.preventDefault();
              openIssue();
            }
          }}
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
    const projectDirectory = projectRootFrom(import.meta.url);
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
