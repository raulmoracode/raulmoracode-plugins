import { describe, expect, it, vi } from "vitest";
import type { OpenPullRequest } from "../src/pull-requests";
import {
  checkoutPullRequestArgs,
  isCurrentPullRequestBranch,
  openPullRequestsArgs,
  otherOpenPullRequests,
  parseOpenPullRequests,
  sameOpenPullRequests,
} from "../src/pull-requests";

vi.mock("@opencode/ui", () => ({
  default: {
    frame: (props: unknown, children: unknown) => ({ kind: "frame", props, children }),
    text: (text: string, props: unknown) => ({ kind: "text", text, props }),
    icon: (name: string, props: unknown) => ({ kind: "icon", name, props }),
    row: (props: unknown, children: unknown) => ({ kind: "row", props, children }),
    col: (props: unknown, children: unknown) => ({ kind: "col", props, children }),
  },
}));

const { createPullRequests } = await import("../gui/pull-requests");

interface MockNode {
  readonly kind: string;
  readonly props?: Record<string, unknown>;
  readonly children?: readonly MockNode[];
}

function cardsOf(node: MockNode): MockNode[] {
  return (node.children ?? []).filter((child) => child.kind === "frame");
}

async function flushMicrotasks(turns = 10) {
  for (let index = 0; index < turns; index++) {
    await Promise.resolve();
  }
}

describe("open pull request helpers", () => {
  it("builds open pull request arguments and parses cards", () => {
    expect(openPullRequestsArgs()).toEqual([
      "pr",
      "list",
      "--state",
      "open",
      "--limit",
      "100",
      "--json",
      "number,title,headRefName,isCrossRepository",
    ]);
    expect(checkoutPullRequestArgs(71)).toEqual(["pr", "checkout", "71"]);
    expect(
      parseOpenPullRequests(
        JSON.stringify([
          { number: 71, title: " Open PR ", headRefName: " feat/71-card " },
          { number: 72, headRefName: "fix/72", isCrossRepository: true },
          { number: 71, title: "Duplicate" },
          { number: 0, title: "Invalid" },
          { number: "73", title: "Invalid" },
          null,
        ]),
      ),
    ).toEqual([
      { number: 71, title: "Open PR", headRefName: "feat/71-card", isCrossRepository: false },
      { number: 72, title: "#72", headRefName: "fix/72", isCrossRepository: true },
    ]);
    expect(parseOpenPullRequests("[]")).toEqual([]);
    expect(parseOpenPullRequests("{}")).toBeNull();
    expect(parseOpenPullRequests("not json")).toBeNull();
    expect(parseOpenPullRequests(null)).toBeNull();
    const open: OpenPullRequest[] = [
      { number: 71, title: "Current", headRefName: "feat/71-current", isCrossRepository: false },
      { number: 72, title: "Other number", headRefName: "feat/72-other", isCrossRepository: false },
      { number: 73, title: "Other branch", headRefName: "fix/73-branch", isCrossRepository: false },
    ];
    expect(otherOpenPullRequests(open, 71, "feat/71-current")).toEqual([
      { number: 72, title: "Other number", headRefName: "feat/72-other", isCrossRepository: false },
      { number: 73, title: "Other branch", headRefName: "fix/73-branch", isCrossRepository: false },
    ]);
    expect(otherOpenPullRequests(open, null, "feat/72-other")).toEqual([
      { number: 71, title: "Current", headRefName: "feat/71-current", isCrossRepository: false },
      { number: 73, title: "Other branch", headRefName: "fix/73-branch", isCrossRepository: false },
    ]);
    expect(otherOpenPullRequests(open, null, null)).toEqual(open);
    expect(otherOpenPullRequests(open, 71, "  ")).toHaveLength(2);
    expect(otherOpenPullRequests([], 71, "feat/71-current")).toEqual([]);
    const fork: OpenPullRequest = {
      number: 74,
      title: "Fork PR",
      headRefName: "feat/71-current",
      isCrossRepository: true,
    };
    expect(otherOpenPullRequests([...open, fork], 71, "feat/71-current")).toContainEqual(fork);
    expect(otherOpenPullRequests([fork], 74, "feat/71-current")).toEqual([]);
    const sameRepo = {
      headRefName: "feat/71-current",
      isCrossRepository: false,
    };
    const forkPullRequest = {
      headRefName: "feat/71-current",
      isCrossRepository: true,
    };
    expect(isCurrentPullRequestBranch("feat/71-current", sameRepo)).toBe(true);
    expect(isCurrentPullRequestBranch("  feat/71-current  ", sameRepo)).toBe(true);
    expect(isCurrentPullRequestBranch("feat/71-current", forkPullRequest)).toBe(false);
    expect(isCurrentPullRequestBranch("main", sameRepo)).toBe(false);
    expect(isCurrentPullRequestBranch("", sameRepo)).toBe(false);
    expect(isCurrentPullRequestBranch(null, sameRepo)).toBe(false);
    expect(
      isCurrentPullRequestBranch("feat/71-current", {
        headRefName: "",
        isCrossRepository: false,
      }),
    ).toBe(false);
  });

  it("detects changes in the open pull request list", () => {
    const first: OpenPullRequest = {
      number: 71,
      title: "First",
      headRefName: "feat/71-first",
      isCrossRepository: false,
    };
    const second: OpenPullRequest = {
      number: 72,
      title: "Second",
      headRefName: "feat/72-second",
      isCrossRepository: false,
    };

    expect(sameOpenPullRequests(undefined, undefined)).toBe(true);
    expect(sameOpenPullRequests(null, [])).toBe(false);
    expect(sameOpenPullRequests(undefined, [first])).toBe(false);
    expect(sameOpenPullRequests([first], [first])).toBe(true);
    expect(sameOpenPullRequests([first, second], [second, first])).toBe(true);
    expect(sameOpenPullRequests([first], [first, second])).toBe(false);
    expect(sameOpenPullRequests([first], [{ ...first, title: "Renamed" }])).toBe(false);
    expect(sameOpenPullRequests([first], [{ ...first, headRefName: "feat/71-renamed" }])).toBe(
      false,
    );
    expect(sameOpenPullRequests([first], [{ ...first, isCrossRepository: true }])).toBe(false);
    expect(sameOpenPullRequests([first], [second])).toBe(false);
    expect(sameOpenPullRequests([], [])).toBe(true);
  });

  it("keeps the pull request switch lock until the derived refresh resolves", async () => {
    const checkouts: number[] = [];
    let releaseRefresh: (() => void) | undefined;
    const refreshCalls: string[] = [];
    let refreshCount = 0;
    const controller = createPullRequests({
      run: async (_program, args) => {
        if (args[0] === "pr" && args[1] === "checkout") {
          checkouts.push(Number(args[2]));
          return { ok: true, stdout: "" };
        }
        return {
          ok: true,
          stdout: JSON.stringify([
            { number: 71, title: "First", headRefName: "feat/71-first" },
            { number: 72, title: "Second", headRefName: "feat/72-second" },
          ]),
        };
      },
      Toast: { Show: vi.fn() },
      notify: () => {},
      isDisposed: () => false,
      epochFor: () => 0,
      branchFor: () => "main",
      refreshDirectory: (directory) => {
        refreshCalls.push(directory);
        refreshCount++;
        if (refreshCount === 1) {
          return new Promise<void>((resolve) => {
            releaseRefresh = resolve;
          });
        }
        return Promise.resolve();
      },
      reloadDirectory: async () => {},
    });

    await controller.load("/repo", true);
    const render = () => controller.renderSection("/repo", "main", null) as unknown as MockNode;
    const initialCards = cardsOf(render());
    expect(initialCards).toHaveLength(2);
    const firstPress = initialCards[0]?.props?.onPress as (() => void) | undefined;
    expect(firstPress).toBeDefined();
    firstPress?.();
    await flushMicrotasks();

    expect(checkouts).toEqual([71]);
    expect(refreshCalls).toEqual(["/repo"]);
    expect(releaseRefresh).toBeDefined();
    const lockedCards = cardsOf(render());
    expect(lockedCards.every((card) => card.props?.disabled === true)).toBe(true);

    const secondPress = lockedCards[1]?.props?.onPress as (() => void) | undefined;
    secondPress?.();
    await flushMicrotasks();
    expect(checkouts).toEqual([71]);

    releaseRefresh?.();
    await flushMicrotasks();
    const unlockedCards = cardsOf(render());
    expect(unlockedCards.every((card) => card.props?.disabled === false)).toBe(true);
    const retryPress = unlockedCards[1]?.props?.onPress as (() => void) | undefined;
    retryPress?.();
    await flushMicrotasks();
    expect(checkouts).toEqual([71, 72]);
  });
});
