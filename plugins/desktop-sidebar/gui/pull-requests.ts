import ui from "@opencode/ui";
import {
  checkoutPullRequestArgs,
  openPullRequestsArgs,
  otherOpenPullRequests,
  parseOpenPullRequests,
} from "../src/logic.ts";

export function createPullRequests({
  run,
  Toast,
  notify,
  isDisposed,
  epochFor,
  branchFor,
  refreshDirectory,
  waitForBranch,
  refreshGitHub,
}) {
  const openPullRequests = new Map();
  const openPullRequestsLoading = new Set();
  const openPullRequestsPending = new Set();
  const switchingPullRequests = new Map();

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
      if (isDisposed() || epoch !== epochFor(directory)) {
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
      if (!isDisposed()) {
        notify();
      }
      if (!isDisposed() && retry) {
        void loadOpenPullRequests(directory, true);
      }
    }
  }

  function refreshOpenPullRequests(directory) {
    if (!directory || isDisposed()) {
      return;
    }
    task.spawn(loadOpenPullRequests, directory, true);
  }

  async function switchPullRequest(directory, pullRequest) {
    if (!directory || switchingPullRequests.has(directory) || isDisposed()) {
      return;
    }
    const currentBranch = branchFor(directory);
    if (currentBranch && pullRequest.headRefName && currentBranch === pullRequest.headRefName) {
      refreshDirectory(directory);
      return;
    }
    switchingPullRequests.set(directory, pullRequest.number);
    try {
      notify();
      const output = await run("gh", checkoutPullRequestArgs(pullRequest.number), directory);
      if (isDisposed()) {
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

  function renderSection(directory, branch, currentPullRequestNumber) {
    const openItems =
      directory && openPullRequests.has(directory) ? openPullRequests.get(directory) : undefined;
    const openLoading = Boolean(directory && openPullRequestsLoading.has(directory));
    if (
      directory &&
      !openPullRequests.has(directory) &&
      !openPullRequestsLoading.has(directory) &&
      !isDisposed()
    ) {
      task.spawn(loadOpenPullRequests, directory);
    }
    const otherItems =
      openItems && openItems.length > 0
        ? otherOpenPullRequests(openItems, currentPullRequestNumber, branch)
        : openItems;
    const switchingNumber = directory ? (switchingPullRequests.get(directory) ?? null) : null;
    let pullRequestCards: ReturnType<typeof ui.frame>[] = [];
    if (openLoading && openItems === undefined) {
      pullRequestCards = [ui.text("Loading pull requests…", { size: 12, color: "text-weak" })];
    } else if (openItems === null) {
      pullRequestCards = [
        ui.text("Could not load pull requests.", { size: 12, color: "text-weak" }),
      ];
    } else if (!openItems) {
      pullRequestCards = [];
    } else if (openItems.length === 0) {
      pullRequestCards = [ui.text("No open pull requests.", { size: 12, color: "text-weak" })];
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

    return ui.col({ w: "full", gap: 8 }, [
      ui.row({ w: "full", gap: 8, align: "center", justify: "between" }, [
        ui.text("Pull requests", { size: 13, weight: "semibold", grow: 1 }),
        ui.iconButton({
          icon: "refresh",
          label: "Refresh pull requests",
          help: openLoading ? "Loading…" : "Refresh pull requests",
          variant: "ghost",
          size: "small",
          disabled: openLoading || !directory,
          onPress: () => refreshGitHub(directory),
        }),
      ]),
      ...pullRequestCards,
    ]);
  }

  function clear(directory) {
    openPullRequests.delete(directory);
  }

  return {
    load: loadOpenPullRequests,
    refresh: refreshOpenPullRequests,
    clear,
    renderSection,
  };
}
