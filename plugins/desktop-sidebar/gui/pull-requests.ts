import ui from "@opencode/ui";
import type { OpenPullRequest } from "../src/logic.ts";
import {
  checkoutPullRequestArgs,
  createKeyedTaskQueue,
  isCurrentPullRequestBranch,
  openPullRequestsArgs,
  otherOpenPullRequests,
  parseOpenPullRequests,
  sameOpenPullRequests,
} from "../src/logic.ts";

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
  readonly refreshDirectory: (directory: string) => Promise<void>;
  readonly reloadDirectory: (directory: string) => Promise<void>;
}

export interface PullRequestsController {
  load(directory: string, force?: boolean): Promise<void>;
  check(directory: string | null | undefined): void;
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
  reloadDirectory,
}: PullRequestsDeps): PullRequestsController {
  const openPullRequests = new Map<string, OpenPullRequest[] | null>();
  const loadQueue = createKeyedTaskQueue();
  const switchingPullRequests = new Map<string, number>();

  function loadOpenPullRequests(directory: string, force = false): Promise<void> {
    if (!force && (openPullRequests.has(directory) || loadQueue.isRunning(directory))) {
      return Promise.resolve();
    }
    return loadQueue.run(directory, async () => {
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
        if (!isDisposed()) {
          notify();
        }
      }
    });
  }

  function check(directory: string | null | undefined) {
    if (directory && !isDisposed()) {
      void checkOpenPullRequests(directory);
    }
  }

  async function checkOpenPullRequests(directory: string) {
    if (loadQueue.isRunning(directory) || isDisposed()) {
      return;
    }
    await loadQueue.run(directory, async () => {
      const epoch = epochFor(directory);
      const output = await run("gh", openPullRequestsArgs(), directory);
      if (isDisposed() || epoch !== epochFor(directory)) {
        return;
      }
      if (!output?.ok) {
        return;
      }
      const items = parseOpenPullRequests(output.stdout);
      if (!items) {
        return;
      }
      if (
        openPullRequests.has(directory) &&
        sameOpenPullRequests(openPullRequests.get(directory), items)
      ) {
        return;
      }
      openPullRequests.set(directory, items);
      notify();
    });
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
      await reloadDirectory(directory);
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
      await refreshDirectory(directory);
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
    const openLoading = Boolean(directory && loadQueue.isRunning(directory));
    if (
      directory &&
      !openPullRequests.has(directory) &&
      !loadQueue.isRunning(directory) &&
      !isDisposed()
    ) {
      void loadOpenPullRequests(directory);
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
            label: `#${item.number} ${item.title}`,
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
            ui.row({ w: "full", gap: 8, align: "center", justify: "between", minW: 0 }, [
              ui.row({ gap: 6, align: "center", grow: 1, shrink: true, minW: 0 }, [
                ui.icon("pull-request", { size: 12, color: "text-weak", shrink: false }),
                ui.text(item.title, {
                  size: 12,
                  weight: "medium",
                  color: "text-base",
                  truncate: true,
                  grow: 1,
                  shrink: true,
                  minW: 0,
                }),
              ]),
              ui.text(`#${item.number}`, {
                size: 12,
                color: "text-weak",
                tabular: true,
                shrink: false,
              }),
            ]),
          ],
        ),
      );
    }

    return ui.col({ w: "full", gap: 8 }, [
      ui.text("Pull requests", { size: 13, weight: "semibold" }),
      ...pullRequestCards,
    ]);
  }

  return {
    load: loadOpenPullRequests,
    check,
    renderSection,
  };
}
