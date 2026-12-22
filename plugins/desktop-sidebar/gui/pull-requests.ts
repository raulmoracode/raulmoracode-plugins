import ui from "@opencode/ui";
import type { OpenPullRequest } from "../src/logic.ts";
import {
  checkoutPullRequestArgs,
  isCurrentPullRequestBranch,
  mergeableStatus,
  openPullRequestsArgs,
  otherOpenPullRequests,
  parseOpenPullRequests,
} from "../src/logic.ts";

const STATUS_COLOR = {
  success: "status-success",
  danger: "status-danger",
  warning: "status-warning",
  neutral: "text-muted",
};

interface PullRequestsDeps {
  readonly run: (
    program: string,
    args: readonly string[],
    directory: string,
  ) => Promise<GuiProcessResult | null>;
  readonly Toast: GuiServices["Toast"];
  readonly notify: () => void;
  readonly isDisposed: () => boolean;
  readonly epochFor: (directory: string) => number;
  readonly branchFor: (directory: string) => string | null | undefined;
  readonly refreshDirectory: (directory: string) => void;
  readonly waitForBranch: (directory: string) => Promise<void>;
  readonly refreshGitHub: (directory: string | null | undefined) => void;
}

export interface PullRequestsController {
  load(directory: string, force?: boolean): Promise<void>;
  refresh(directory: string | null | undefined): void;
  clear(directory: string): void;
  renderSection(
    directory: string | null | undefined,
    branch: string | null | undefined,
    currentPullRequestNumber: number | null,
  ): GuiNode;
}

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
}: PullRequestsDeps): PullRequestsController {
  const openPullRequests = new Map<string, OpenPullRequest[] | null>();
  const openPullRequestsLoading = new Set<string>();
  const openPullRequestsPending = new Set<string>();
  const switchingPullRequests = new Map<string, number>();

  async function loadOpenPullRequests(directory: string, force = false) {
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

  function refreshOpenPullRequests(directory: string | null | undefined) {
    if (!directory || isDisposed()) {
      return;
    }
    task.spawn(loadOpenPullRequests, directory, true);
  }

  async function switchPullRequest(
    directory: string | null | undefined,
    pullRequest: OpenPullRequest,
  ) {
    if (!directory || switchingPullRequests.has(directory) || isDisposed()) {
      return;
    }
    const currentBranch = branchFor(directory);
    if (isCurrentPullRequestBranch(currentBranch, pullRequest)) {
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

  function renderSection(
    directory: string | null | undefined,
    branch: string | null | undefined,
    currentPullRequestNumber: number | null,
  ): GuiNode {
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
      pullRequestCards = otherItems.map((item) => {
        const status = mergeableStatus(item.mergeable);
        return ui.frame(
          {
            key: `pr-card:${item.number}`,
            role: "button",
            label: `#${item.number} ${item.title} · ${status.label}`,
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
            ui.col({ w: "full", gap: 4 }, [
              ui.row({ w: "full", gap: 8, align: "center", justify: "between" }, [
                ui.row({ gap: 6, align: "center", grow: 1 }, [
                  ui.icon("pull-request", { size: 12, color: "text-weak" }),
                  ui.text(item.title, {
                    size: 12,
                    weight: "medium",
                    color: "text-base",
                    truncate: true,
                    grow: 1,
                  }),
                ]),
                ui.text(`#${item.number}`, {
                  size: 12,
                  color: "text-weak",
                  tabular: true,
                  shrink: false,
                }),
              ]),
              ui.text(status.label, { size: 11, color: STATUS_COLOR[status.tone] }),
            ]),
          ],
        );
      });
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

  function clear(directory: string) {
    openPullRequests.delete(directory);
  }

  return {
    load: loadOpenPullRequests,
    refresh: refreshOpenPullRequests,
    clear,
    renderSection,
  };
}
