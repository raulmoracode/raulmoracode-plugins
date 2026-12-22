import { describe, expect, it, vi } from "vitest";
import {
  checkStatusTone,
  compareArgs,
  createKeyedTaskQueue,
  formatBranchLabel,
  formatCheckSummary,
  formatCommitSummary,
  formatFileCount,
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
  parseLabelColor,
  parseLabels,
  parsePullRequest,
  parseRemoteUrl,
  parseRepoJson,
  pullRequestArgs,
  pullRequestLabel,
  pullRequestRepo,
  refreshDirectoriesForVisibleSidebar,
  summarizeChecks,
  visiblePullRequest,
} from "../src/github";

vi.mock("@opencode/ui", () => ({
  default: {
    row: (props: unknown, children: unknown) => ({ kind: "row", props, children }),
    col: (props: unknown, children: unknown) => ({ kind: "col", props, children }),
    frame: (props: unknown, children: unknown) => ({ kind: "frame", props, children }),
    text: (text: string, props: unknown) => ({ kind: "text", text, props }),
    icon: (name: string, props: unknown) => ({ kind: "icon", name, props }),
    divider: (props: unknown) => ({ kind: "divider", props }),
    badge: (props: unknown) => ({ kind: "badge", props }),
    button: (props: unknown) => ({ kind: "button", props }),
  },
}));

const { createGitHub } = await import("../gui/github");

interface MockNode {
  readonly kind: string;
  readonly props?: Record<string, unknown>;
  readonly text?: string;
  readonly children?: readonly MockNode[];
}

function collectTexts(node: MockNode): string[] {
  const texts: string[] = [];
  if (node.kind === "text" && typeof node.text === "string") {
    texts.push(node.text);
  }
  for (const child of node.children ?? []) {
    texts.push(...collectTexts(child));
  }
  return texts;
}

function findRow(node: MockNode, label: string): MockNode | undefined {
  if (node.kind === "row") {
    const texts = collectTexts(node);
    if (texts[0] === label && texts.length > 1) {
      return node;
    }
  }
  for (const child of node.children ?? []) {
    const found = findRow(child, label);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

function rowValueNode(node: MockNode, label: string): MockNode | undefined {
  if (node.kind === "row") {
    const texts = collectTexts(node);
    if (texts[0] === label && texts.length > 1) {
      const value = texts[texts.length - 1];
      const findText = (current: MockNode): MockNode | undefined => {
        if (current.kind === "text" && current.text === value) {
          return current;
        }
        for (const child of current.children ?? []) {
          const found = findText(child);
          if (found) {
            return found;
          }
        }
        return undefined;
      };
      const found = findText(node);
      if (found) {
        return found;
      }
    }
  }
  for (const child of node.children ?? []) {
    const found = rowValueNode(child, label);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

function rowValue(node: MockNode, label: string): string | undefined {
  const row = findRow(node, label);
  if (!row) {
    return undefined;
  }
  const texts = collectTexts(row);
  return texts[texts.length - 1];
}

const SECTION_ROW_LABELS = new Set([
  "Checks",
  "Commits",
  "Merge",
  "Changes",
  "Branch",
  "Pull request",
  "Issue",
  "PR tags",
  "Issue tags",
]);

function collectRowLabels(node: MockNode): string[] {
  const labels: string[] = [];
  if (node.kind === "row") {
    const texts = collectTexts(node);
    if (texts.length > 1 && texts[0] !== undefined && SECTION_ROW_LABELS.has(texts[0])) {
      labels.push(texts[0]);
    }
  }
  for (const child of node.children ?? []) {
    labels.push(...collectRowLabels(child));
  }
  return labels;
}

interface FakeGitHubOverrides {
  readonly System?: GuiServices["System"];
  readonly Toast?: GuiServices["Toast"];
}

function fakeGitHub(
  respond: (program: string, args: readonly string[]) => GuiProcessResult | null,
  routedDirectory?: string,
  overrides: FakeGitHubOverrides = {},
) {
  const epochs = new Map<string, number>();
  const handlers = new Map<string, ((event: unknown) => void)[]>();
  const cardLoads: {
    readonly directory: string;
    readonly force: boolean | undefined;
    readonly branch: string | null | undefined;
  }[] = [];
  const calls: string[] = [];
  let controller: ReturnType<typeof createGitHub> | undefined;
  const created = createGitHub({
    Server: {
      OnEvent: (name: string) => ({
        Connect: (handler: (event: unknown) => void) => {
          const list = handlers.get(name) ?? [];
          list.push(handler);
          handlers.set(name, list);
          return { Disconnect() {} };
        },
      }),
      EncodeUri: (value: string) => value,
      Resource: () => ({}),
    } as unknown as GuiServices["Server"],
    Sessions: {
      Routed: () =>
        routedDirectory ? ({ directory: routedDirectory } as unknown as GuiSession) : null,
      Get: () => null,
    } as unknown as GuiServices["Sessions"],
    Layout: {
      RegionOpen: () => false,
      PanelState: () => null,
      OpenPanel: () => {},
    },
    System: overrides.System ?? { OpenExternal: () => {} },
    Toast: overrides.Toast ?? { Show: () => {} },
    run: async (program, args, directory) => {
      calls.push(`${directory}:${program}:${args[0] ?? ""}`);
      return respond(program, args);
    },
    subscribe: <Event>(signal: GuiEventSignal<Event>, handler: (event: Event) => void) =>
      signal.Connect(handler),
    isDisposed: () => false,
    notify: () => {},
    epochFor: (directory) => epochs.get(directory) ?? 0,
    bumpEpoch: (directory) => {
      const next = (epochs.get(directory) ?? 0) + 1;
      epochs.set(directory, next);
      return next;
    },
    cards: {
      load: async (directory, force) => {
        calls.push(`${directory}:cards:load`);
        cardLoads.push({
          directory,
          force,
          branch: controller?.branchFor(directory),
        });
      },
      check: () => {},
      renderSection: () => ({ kind: "col", children: [] }) as unknown as GuiNode,
    },
  });
  controller = created;

  function emit(name: string, event: unknown) {
    for (const handler of handlers.get(name) ?? []) {
      handler(event);
    }
  }

  return Object.assign(created, { handlers, cardLoads, calls, emit });
}

async function flushMicrotasks(turns = 5) {
  for (let index = 0; index < turns; index++) {
    await Promise.resolve();
  }
}

async function waitFor(predicate: () => boolean, turns = 500) {
  for (let index = 0; index < turns; index++) {
    if (predicate()) {
      return;
    }
    await Promise.resolve();
  }
  throw new Error("condition was not met");
}

function findButton(node: MockNode, text: string): MockNode | undefined {
  if (node.kind === "button" && node.props?.text === text) {
    return node;
  }
  for (const child of node.children ?? []) {
    const found = findButton(child, text);
    if (found) {
      return found;
    }
  }
  return undefined;
}

function renderSection(github: ReturnType<typeof fakeGitHub>, directory: string): MockNode {
  const section = github.renderSection(directory);
  return { kind: "root", children: section.nodes as unknown as readonly MockNode[] };
}

function githubResponse(
  program: string,
  args: readonly string[],
  branch: string,
): GuiProcessResult {
  if (program === "git" && args[0] === "branch") {
    return { ok: true, stdout: `${branch}\n` };
  }
  if (program === "git" && args[0] === "remote") {
    return { ok: true, stdout: "https://github.com/owner/repo.git" };
  }
  if (program === "gh" && args[0] === "pr") {
    const number = branch.startsWith("feat/1") ? 5 : 6;
    const title = branch.startsWith("feat/1") ? "First PR" : "Second PR";
    return {
      ok: true,
      stdout: JSON.stringify([
        {
          url: `https://github.com/owner/repo/pull/${number}`,
          state: "OPEN",
          title,
          baseRefName: "main",
          headRefName: branch,
        },
      ]),
    };
  }
  if (program === "gh" && args[0] === "api") {
    return { ok: true, stdout: '{"ahead_by":1,"behind_by":0}' };
  }
  if (program === "gh" && args[0] === "issue") {
    const number = args[2] === "2" ? 2 : 1;
    const title = number === 1 ? "First issue" : "Second issue";
    return {
      ok: true,
      stdout: JSON.stringify({ state: "OPEN", title, labels: [] }),
    };
  }
  return { ok: true, stdout: "" };
}

describe("branch helpers", () => {
  it("parses issue branches, remotes, PRs and issues", () => {
    expect(parseIssueNumber("feat/70-desktop-sidebar")).toBe(70);
    expect(parseIssueNumber("main")).toBeNull();
    expect(parseIssueNumber("feat/0-bad")).toBeNull();
    expect(parseRemoteUrl("git@github.com:owner/repo.git")).toBe("owner/repo");
    expect(parseRemoteUrl("https://github.com/owner/repo.git")).toBe("owner/repo");
    expect(parseRemoteUrl("https://user:token@github.com/owner/repo.git")).toBe("owner/repo");
    expect(parseRemoteUrl("ssh://git@github.com:22/owner/repo.git")).toBe("owner/repo");
    expect(parseRemoteUrl("git://github.com/owner/repo.GIT")).toBe("owner/repo");
    expect(parseRemoteUrl("https://github.com/owner/repo/")).toBe("owner/repo");
    expect(parseRemoteUrl("git@github.com:owner/repo.git/")).toBe("owner/repo");
    expect(parseRemoteUrl("https://github.com/owner/repo/tree/main")).toBeNull();
    expect(parseRemoteUrl("https://github.com:443/owner/repo")).toBeNull();
    expect(parseRemoteUrl("http://github.com:8080/owner/repo")).toBeNull();
    expect(parseRemoteUrl("https://gitlab.com/owner/repo.git")).toBeNull();
    expect(parseRemoteUrl("not a remote")).toBeNull();
    expect(parseRemoteUrl("https://github.com/../repo")).toBeNull();
    expect(parseRemoteUrl("git@github.com:owner/repo/nested")).toBeNull();
    expect(parseRemoteUrl("git@GITHUB.COM:owner/repo.GIT?x=1#y")).toBe("owner/repo");
    expect(parseRemoteUrl("")).toBeNull();
    expect(parseRemoteUrl(undefined)).toBeNull();
    expect(formatBranchLabel("  main  ")).toBe("main");
    expect(formatBranchLabel("")).toBe("detached");

    expect(
      parsePullRequest(
        JSON.stringify([
          {
            url: "https://github.com/owner/repo/pull/1",
            state: "MERGED",
            title: "  Add feature  ",
            isDraft: false,
            mergeable: "MERGEABLE",
            reviewDecision: "APPROVED",
            statusCheckRollup: [
              { __typename: "CheckRun", status: "COMPLETED", conclusion: "SUCCESS" },
              { __typename: "CheckRun", status: "IN_PROGRESS", conclusion: "" },
              { __typename: "StatusContext", state: "FAILURE" },
            ],
            additions: 12,
            deletions: 3,
            changedFiles: 2,
            commits: [{}, {}],
            baseRefName: "main",
            headRefName: "feat/70-desktop-sidebar",
            labels: [
              { name: "type:feat", color: "a2eeef" },
              { name: "risk:consequential", color: "fbca04" },
            ],
          },
        ]),
      ),
    ).toEqual({
      number: 1,
      url: "https://github.com/owner/repo/pull/1",
      state: "MERGED",
      title: "Add feature",
      isDraft: false,
      mergeable: "MERGEABLE",
      reviewDecision: "APPROVED",
      checks: { total: 3, passed: 1, failed: 1, pending: 1 },
      additions: 12,
      deletions: 3,
      changedFiles: 2,
      commitCount: 2,
      baseRefName: "main",
      headRefName: "feat/70-desktop-sidebar",
      aheadBy: null,
      behindBy: null,
      labels: [
        { name: "type:feat", color: "#a2eeef" },
        { name: "risk:consequential", color: "#fbca04" },
      ],
    });
    expect(parsePullRequest("[]")).toBeNull();
    expect(
      parsePullRequest(JSON.stringify([{ url: "https://github.com/owner/repo/pull/71" }])),
    ).toEqual({
      number: 71,
      url: "https://github.com/owner/repo/pull/71",
      state: "OPEN",
      title: "",
      isDraft: false,
      mergeable: "UNKNOWN",
      reviewDecision: "",
      checks: { total: 0, passed: 0, failed: 0, pending: 0 },
      additions: 0,
      deletions: 0,
      changedFiles: 0,
      commitCount: 0,
      baseRefName: "",
      headRefName: "",
      aheadBy: null,
      behindBy: null,
      labels: [],
    });
    expect(
      parseIssueInfo(
        '{"state":"OPEN","title":"Add feature","labels":[{"name":"type:feat","color":"a2eeef"},{"name":"area:frontend","color":"84b6eb"}]}',
      ),
    ).toEqual({
      closed: false,
      title: "Add feature",
      labels: [
        { name: "type:feat", color: "#a2eeef" },
        { name: "area:frontend", color: "#84b6eb" },
      ],
    });
    expect(parseIssueInfo("[]")).toBeNull();
    expect(parseLabels(["a", { name: " b ", color: "abc" }, { name: "a" }, {}])).toEqual([
      { name: "a", color: null },
      { name: "b", color: "#aabbcc" },
    ]);
    expect(parseLabelColor("84B6EB")).toBe("#84b6eb");
    expect(parseLabelColor("xyz")).toBeNull();
    expect(labelTextColor("#fbca04")).toBe("#000000");
    expect(labelTextColor("#1b1f23")).toBe("#ffffff");
    expect(labelTextColor(null)).toBe("#ffffff");
    expect(parseRepoJson('{"nameWithOwner":"owner/repo"}')).toBe("owner/repo");
    expect(parseRepoJson("not json")).toBeNull();
    expect(parseRepoJson("null")).toBeNull();
    expect(parseRepoJson("[]")).toBeNull();
    expect(parseRepoJson('{"nameWithOwner":"not-a-repo"}')).toBeNull();
    expect(parseRepoJson('{"nameWithOwner":"../repo"}')).toBeNull();
    expect(parseRepoJson('{"nameWithOwner":"owner/.."}')).toBeNull();
    expect(parseRepoJson('{"nameWithOwner":42}')).toBeNull();
    expect(parseRepoJson(undefined)).toBeNull();
  });

  it("builds GitHub links and arguments", () => {
    expect(pullRequestRepo("https://github.com/owner/repo/pull/71")).toBe("owner/repo");
    expect(pullRequestRepo("https://example.com/owner/repo/pull/71")).toBeNull();
    expect(pullRequestRepo("https://github.com/../repo/pull/71")).toBeNull();
    expect(pullRequestRepo("https://github.com/owner/../pull/71")).toBeNull();
    expect(issueUrl("owner/repo", 12)).toBe("https://github.com/owner/repo/issues/12");
    expect(issueViewArgs("owner/repo", 12)).toEqual([
      "issue",
      "view",
      "12",
      "--repo",
      "owner/repo",
      "--json",
      "state,labels,title",
    ]);
    expect(compareArgs("owner/repo", "main", "feat/70-desktop-sidebar")).toEqual([
      "api",
      "repos/owner/repo/compare/main...feat%2F70-desktop-sidebar",
    ]);
    expect(
      githubActionLinks(
        "feat/70-desktop-sidebar",
        "https://github.com/o/r/pull/1",
        "https://github.com/o/r/issues/2",
      ),
    ).toEqual({
      pullRequestUrl: "https://github.com/o/r/pull/1",
      issueUrl: "https://github.com/o/r/issues/2",
    });
    expect(
      githubActionLinks(null, "https://github.com/o/r/pull/1", "https://github.com/o/r/issues/2"),
    ).toEqual({
      pullRequestUrl: null,
      issueUrl: null,
    });
    expect(
      githubActionLinks("  ", "https://github.com/o/r/pull/1", "https://github.com/o/r/issues/2"),
    ).toEqual({
      pullRequestUrl: null,
      issueUrl: null,
    });
    expect(githubActionLinks("main", null, "https://github.com/o/r/issues/2")).toEqual({
      pullRequestUrl: null,
      issueUrl: "https://github.com/o/r/issues/2",
    });
    expect(githubActionLinks("main", "https://github.com/o/r/pull/1", "")).toEqual({
      pullRequestUrl: "https://github.com/o/r/pull/1",
      issueUrl: null,
    });
    expect(
      githubActionLinks("main", "https://user:token@github.com/o/r/pull/1", "javascript:alert(1)"),
    ).toEqual({ pullRequestUrl: null, issueUrl: null });
    expect(
      githubActionLinks("main", "https://evil.example/o/r/pull/1", "https://github.com/o/r/pull/2"),
    ).toEqual({ pullRequestUrl: null, issueUrl: null });
    expect(
      githubActionLinks("main", "http://github.com/o/r/pull/1", "https://github.com/o/r/issues/2"),
    ).toEqual({
      pullRequestUrl: "http://github.com/o/r/pull/1",
      issueUrl: "https://github.com/o/r/issues/2",
    });
    expect(
      githubActionLinks(
        "main",
        "https://github.com/o/r/pull/1?redirect=x",
        "https://github.com/o/r/issues/0",
      ),
    ).toEqual({ pullRequestUrl: null, issueUrl: null });
    expect(
      githubActionLinks(
        "main",
        "https://github.com/o/r/pull/1",
        "https://github.com/../repo/issues/2",
      ),
    ).toEqual({ pullRequestUrl: "https://github.com/o/r/pull/1", issueUrl: null });
    expect(pullRequestArgs("feat/70-desktop-sidebar")).toContain(
      "number,url,state,labels,title,isDraft,mergeable,reviewDecision,statusCheckRollup,additions,deletions,changedFiles,commits,baseRefName,headRefName",
    );
    expect(parseCompare('{"ahead_by":11,"behind_by":2}')).toEqual({ aheadBy: 11, behindBy: 2 });
    expect(parseCompare('{"ahead_by":"11"}')).toBeNull();
    expect(parseCompare('{"ahead_by":-2,"behind_by":2.6}')).toEqual({ aheadBy: 0, behindBy: 3 });
    expect(parseCompare("not json")).toBeNull();
    expect(parseCompare(undefined)).toBeNull();
  });

  it("summarizes checks and formats GitHub status text", () => {
    expect(
      summarizeChecks([
        { status: "COMPLETED", conclusion: "SUCCESS" },
        { status: "COMPLETED", conclusion: "SKIPPED" },
        { status: "IN_PROGRESS", conclusion: "" },
        { conclusion: "FAILURE" },
        { state: "PENDING" },
      ]),
    ).toEqual({ total: 5, passed: 2, failed: 1, pending: 2 });
    expect(formatCheckSummary({ total: 0, passed: 0, failed: 0, pending: 0 })).toBe("None");
    expect(formatCheckSummary({ total: 4, passed: 3, failed: 1, pending: 0 })).toBe("× 1 failing");
    expect(formatCheckSummary({ total: 4, passed: 3, failed: 0, pending: 1 })).toBe("… 1 pending");
    expect(formatCheckSummary({ total: 4, passed: 4, failed: 0, pending: 0 })).toBe("✓ 4/4");
    expect(checkStatusTone({ total: 0, passed: 0, failed: 0, pending: 0 })).toBe("neutral");
    expect(checkStatusTone({ total: 1, passed: 0, failed: 1, pending: 0 })).toBe("danger");
    expect(checkStatusTone({ total: 1, passed: 0, failed: 0, pending: 1 })).toBe("warning");
    expect(checkStatusTone({ total: 1, passed: 1, failed: 0, pending: 0 })).toBe("success");

    const pullRequest = parsePullRequest(
      JSON.stringify([
        {
          url: "https://github.com/owner/repo/pull/71",
          state: "OPEN",
          isDraft: true,
          mergeable: "MERGEABLE",
          reviewDecision: "REVIEW_REQUIRED",
          additions: 1985,
          deletions: 233,
          changedFiles: 63,
          commits: [{}, {}],
        },
      ]),
    );
    expect(pullRequest).not.toBeNull();
    expect(pullRequestLabel(pullRequest)).toBe("#71 (draft)");
    expect(mergeStatusLabel(pullRequest)).toBe("Draft");
    expect(mergeStatusTone(pullRequest)).toBe("warning");
    expect(formatFileCount(1)).toBe("1 file");
    expect(formatFileCount(63)).toBe("63 files");
    expect(formatCommitSummary(pullRequest)).toBe("2 commits");
    expect(
      formatCommitSummary(pullRequest ? { ...pullRequest, aheadBy: 2, behindBy: 0 } : null),
    ).toBe("2 ahead");
    expect(
      formatCommitSummary(pullRequest ? { ...pullRequest, aheadBy: 2, behindBy: 1 } : null),
    ).toBe("2 ahead · 1 behind");
    expect(
      formatCommitSummary(pullRequest ? { ...pullRequest, aheadBy: 0, behindBy: 0 } : null),
    ).toBe("Up to date");
    expect(formatCommitSummary(null)).toBe("None");

    const status = (mergeable: string, reviewDecision: string) =>
      parsePullRequest(
        JSON.stringify([
          {
            url: "https://github.com/owner/repo/pull/71",
            mergeable,
            reviewDecision,
          },
        ]),
      );
    expect(mergeStatusLabel(status("CONFLICTING", "APPROVED"))).toBe("Conflicts");
    expect(mergeStatusTone(status("CONFLICTING", "APPROVED"))).toBe("danger");
    expect(mergeStatusLabel(status("MERGEABLE", "CHANGES_REQUESTED"))).toBe("Changes requested");
    expect(mergeStatusLabel(status("MERGEABLE", "APPROVED"))).toBe("Approved");
    expect(mergeStatusLabel(status("MERGEABLE", "REVIEW_REQUIRED"))).toBe("Review required");
    expect(mergeStatusLabel(status("MERGEABLE", ""))).toBe("Ready to merge");
    expect(mergeStatusLabel(status("UNKNOWN", ""))).toBe("Checking");
    expect(mergeStatusLabel(null)).toBe("None");
    expect(pullRequestLabel(null)).toBe("None");
    expect(pullRequestLabel(null, true)).toBe("Unavailable");
    const prWithState = (fields: Record<string, unknown>) =>
      parsePullRequest(
        JSON.stringify([{ url: "https://github.com/owner/repo/pull/71", ...fields }]),
      );
    expect(pullRequestLabel(prWithState({ state: "OPEN", isDraft: false }))).toBe("#71");
    expect(pullRequestLabel(prWithState({ state: "OPEN", isDraft: true }))).toBe("#71 (draft)");
    expect(pullRequestLabel(prWithState({ state: "CLOSED" }))).toBe("#71 (closed)");
    expect(pullRequestLabel(prWithState({ state: "MERGED" }))).toBe("#71 (merged)");
    expect(mergeStatusLabel(null, true)).toBe("Unavailable");
    expect(isPullRequestQueryUnavailable(false, false)).toBe(false);
    expect(isPullRequestQueryUnavailable(true, false)).toBe(true);
    expect(isPullRequestQueryUnavailable(false, true)).toBe(true);
    expect(isPullRequestQueryUnavailable(true, true)).toBe(true);
    expect(formatIssueLabel(null, null)).toBe("None");
    expect(formatIssueLabel(null, null, true)).toBe("Unavailable");
    expect(formatIssueLabel(12, null)).toBe("#12 (loading)");
    expect(formatIssueLabel(12, null, true)).toBe("Unavailable");
    expect(formatIssueLabel(12, { closed: null, title: "", labels: [] })).toBe("#12 (unknown)");
    expect(formatIssueLabel(12, { closed: false, title: "", labels: [] })).toBe("#12");
    expect(formatIssueLabel(12, { closed: true, title: "", labels: [] })).toBe("#12 (closed)");
  });

  it("queues a coalesced task and resolves its caller after the queued task finishes", async () => {
    const queue = createKeyedTaskQueue();
    const order: string[] = [];
    let releaseFirst: (() => void) | undefined;
    const first = queue.run("dir", async () => {
      order.push("first:start");
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      order.push("first:end");
    });
    expect(queue.isRunning("dir")).toBe(true);
    let queuedResolved = false;
    const queued = queue
      .run("dir", async () => {
        order.push("queued:start");
        await Promise.resolve();
        order.push("queued:end");
      })
      .then(() => {
        queuedResolved = true;
      });
    await Promise.resolve();
    expect(order).toEqual(["first:start"]);
    expect(releaseFirst).toBeDefined();
    releaseFirst?.();
    await queued;
    expect(queuedResolved).toBe(true);
    expect(order).toEqual(["first:start", "first:end", "queued:start", "queued:end"]);
    await first;
    expect(queue.isRunning("dir")).toBe(false);
  });

  it("drains queued tasks after the active task rejects and clears running state", async () => {
    const queue = createKeyedTaskQueue();
    const order: string[] = [];
    let releaseFirst: (() => void) | undefined;
    let firstRejected = false;
    const first = queue.run("dir", async () => {
      order.push("first:start");
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      order.push("first:reject");
      throw new Error("boom");
    });
    const firstSettled = first.catch((error: unknown) => {
      firstRejected = true;
      return error;
    });
    let queuedSettled = false;
    const queued = queue
      .run("dir", async () => {
        order.push("queued:start");
        await Promise.resolve();
        order.push("queued:end");
      })
      .then(() => {
        queuedSettled = true;
      });
    await Promise.resolve();
    expect(order).toEqual(["first:start"]);
    expect(releaseFirst).toBeDefined();
    releaseFirst?.();
    await queued;
    expect(queuedSettled).toBe(true);
    await firstSettled;
    expect(firstRejected).toBe(true);
    expect(order).toEqual(["first:start", "first:reject", "queued:start", "queued:end"]);
    expect(queue.isRunning("dir")).toBe(false);

    await queue.run("dir", async () => {
      order.push("later:run");
    });
    expect(order).toContain("later:run");
    expect(queue.isRunning("dir")).toBe(false);
  });

  it("refreshes visible GitHub directories for sidebar events and reloads", () => {
    expect(
      refreshDirectoriesForVisibleSidebar({ directory: "/repo" }, true, ["/other", "/repo"]),
    ).toEqual(["/repo", "/other"]);
    expect(refreshDirectoriesForVisibleSidebar({ directory: "/repo" }, false, ["/repo"])).toEqual(
      [],
    );
    expect(refreshDirectoriesForVisibleSidebar(null, true, ["/repo"])).toEqual([]);
    expect(refreshDirectoriesForVisibleSidebar({}, true, ["/repo", ""])).toEqual(["/repo"]);
  });

  it("hides merged pull requests from the GitHub panel", () => {
    const open = parsePullRequest(
      JSON.stringify([{ url: "https://github.com/owner/repo/pull/1", state: "OPEN" }]),
    );
    const closed = parsePullRequest(
      JSON.stringify([{ url: "https://github.com/owner/repo/pull/1", state: "CLOSED" }]),
    );
    const merged = parsePullRequest(
      JSON.stringify([{ url: "https://github.com/owner/repo/pull/1", state: "MERGED" }]),
    );
    expect(isMergedPullRequest(open)).toBe(false);
    expect(isMergedPullRequest(closed)).toBe(false);
    expect(isMergedPullRequest(merged)).toBe(true);
    expect(isMergedPullRequest(null)).toBe(false);
    expect(visiblePullRequest(open)).toEqual(open);
    expect(visiblePullRequest(closed)).toEqual(closed);
    expect(visiblePullRequest(merged)).toBeNull();
    expect(visiblePullRequest(null)).toBeNull();
  });

  it("keeps known-good GitHub data when a refresh fails transiently", async () => {
    let fail = false;
    const github = fakeGitHub((program, args) =>
      fail ? { ok: false, stdout: "" } : githubResponse(program, args, "feat/1-sidebar"),
    );
    await github.refreshDirectory("/repo");
    const before = renderSection(github, "/repo");
    expect(rowValue(before, "Branch")).toBe("feat/1-sidebar");
    expect(rowValue(before, "Pull request")).toBe("First PR");
    expect(collectTexts(before)).toContain("#5");
    expect(rowValue(before, "Issue")).toBe("First issue");
    expect(collectTexts(before)).toContain("#1");

    fail = true;
    await github.refreshDirectory("/repo");
    const after = renderSection(github, "/repo");
    expect(rowValue(after, "Branch")).toBe("feat/1-sidebar");
    expect(rowValue(after, "Pull request")).toBe("First PR");
    expect(collectTexts(after)).toContain("#5");
    expect(rowValue(after, "Issue")).toBe("First issue");
    expect(collectTexts(after)).toContain("#1");
    expect(collectTexts(after)).toContain("First PR");
    expect(collectTexts(after)).toContain("First issue");
  });

  it("treats branch output without stdout as unavailable and preserves a cached branch", async () => {
    const github = fakeGitHub(() => ({ ok: true }) as unknown as GuiProcessResult);
    await expect(github.refreshDirectory("/repo")).resolves.toBeUndefined();
    expect(rowValue(renderSection(github, "/repo"), "Branch")).toBe("Unavailable");

    let missingStdout = false;
    const cached = fakeGitHub((program, args) =>
      missingStdout && program === "git" && args[0] === "branch"
        ? ({ ok: true } as unknown as GuiProcessResult)
        : githubResponse(program, args, "feat/1-sidebar"),
    );
    await cached.refreshDirectory("/repo");
    expect(rowValue(renderSection(cached, "/repo"), "Branch")).toBe("feat/1-sidebar");
    missingStdout = true;
    await cached.refreshDirectory("/repo");
    expect(rowValue(renderSection(cached, "/repo"), "Branch")).toBe("feat/1-sidebar");
  });

  it("keeps cached issue info when malformed issue output arrives", async () => {
    let malformed = false;
    const github = fakeGitHub((program, args) => {
      if (malformed && program === "gh" && args[0] === "issue") {
        return { ok: true, stdout: "[]" };
      }
      return githubResponse(program, args, "feat/1-sidebar");
    });
    await github.refreshDirectory("/repo");
    expect(rowValue(renderSection(github, "/repo"), "Issue")).toBe("First issue");

    malformed = true;
    await github.refreshDirectory("/repo");
    expect(rowValue(renderSection(github, "/repo"), "Issue")).toBe("First issue");
  });

  it("styles the Branch row title like the other title rows", async () => {
    const github = fakeGitHub((program, args) => githubResponse(program, args, "feat/1-sidebar"));
    await github.refreshDirectory("/repo");
    const branch = rowValueNode(renderSection(github, "/repo"), "Branch");
    expect(branch?.text).toBe("feat/1-sidebar");
    expect(branch?.props).toEqual({
      size: 11,
      weight: "bold",
      color: "text-base",
      truncate: true,
      grow: 1,
      shrink: true,
      minW: 0,
      textAlign: "end",
    });
    expect(branch?.props).not.toHaveProperty("wrap");
    expect(branch?.props).not.toHaveProperty("mono");
  });

  it("clears branch-scoped cache only when the branch actually changes", async () => {
    let branch = "feat/1-sidebar";
    let failIssue = false;
    const github = fakeGitHub((program, args) => {
      if (failIssue && program === "gh" && args[0] === "issue") {
        return { ok: false, stdout: "" };
      }
      return githubResponse(program, args, branch);
    });
    await github.refreshDirectory("/repo");
    const first = renderSection(github, "/repo");
    expect(rowValue(first, "Issue")).toBe("First issue");
    expect(collectTexts(first)).toContain("#1");
    expect(collectTexts(first)).toContain("First issue");

    branch = "feat/2-other";
    await github.refreshDirectory("/repo");
    const second = renderSection(github, "/repo");
    expect(rowValue(second, "Branch")).toBe("feat/2-other");
    expect(rowValue(second, "Pull request")).toBe("Second PR");
    expect(collectTexts(second)).toContain("#6");
    expect(rowValue(second, "Issue")).toBe("Second issue");
    expect(collectTexts(second)).toContain("#2");
    expect(collectTexts(second)).toContain("Second PR");
    expect(collectTexts(second)).not.toContain("First PR");
    expect(collectTexts(second)).not.toContain("First issue");

    branch = "feat/1-sidebar";
    failIssue = true;
    await github.refreshDirectory("/repo");
    const back = renderSection(github, "/repo");
    expect(rowValue(back, "Issue")).toBe("#1 (unknown)");
    expect(collectTexts(back)).not.toContain("First issue");
  });

  it("refreshes the current branch instead of trusting a cached branch", async () => {
    let branch = "fix/258-align-plugin-contracts";
    let branchReads = 0;
    const github = fakeGitHub((program, args) => {
      if (program === "git" && args[0] === "branch") {
        branchReads += 1;
        return { ok: true, stdout: `${branch}\n` };
      }
      if (program === "git" && args[0] === "remote") {
        return { ok: true, stdout: "https://github.com/owner/repo.git" };
      }
      if (program === "gh" && args[0] === "pr") {
        const first = branch === "fix/258-align-plugin-contracts";
        return {
          ok: true,
          stdout: JSON.stringify([
            {
              url: `https://github.com/owner/repo/pull/${first ? 258 : 300}`,
              state: "OPEN",
              title: first ? "Align plugin contracts" : "Next sidebar change",
              baseRefName: "main",
              headRefName: branch,
            },
          ]),
        };
      }
      if (program === "gh" && args[0] === "api") {
        return { ok: true, stdout: '{"ahead_by":1,"behind_by":0}' };
      }
      if (program === "gh" && args[0] === "issue") {
        return { ok: true, stdout: JSON.stringify({ state: "OPEN", title: "", labels: [] }) };
      }
      return { ok: true, stdout: "" };
    });

    await github.refreshDirectory("/repo");
    const initial = renderSection(github, "/repo");
    expect(rowValue(initial, "Branch")).toBe("fix/258-align-plugin-contracts");
    expect(rowValue(initial, "Pull request")).toBe("Align plugin contracts");
    expect(collectTexts(initial)).toContain("#258");
    expect(collectTexts(initial)).toContain("Align plugin contracts");

    const readsBefore = branchReads;
    branch = "feat/300-next-sidebar";
    await github.refreshGitHub("/repo");

    expect(branchReads).toBeGreaterThan(readsBefore);
    const refreshed = renderSection(github, "/repo");
    expect(rowValue(refreshed, "Branch")).toBe("feat/300-next-sidebar");
    expect(rowValue(refreshed, "Pull request")).toBe("Next sidebar change");
    expect(collectTexts(refreshed)).toContain("#300");
    expect(collectTexts(refreshed)).toContain("Next sidebar change");
    expect(collectTexts(refreshed)).not.toContain("Align plugin contracts");
  });

  it("shows the new branch after a merged pull request hid the GitHub section", async () => {
    let branch = "fix/258-align-plugin-contracts";
    let merged = true;
    const github = fakeGitHub((program, args) => {
      if (program === "git" && args[0] === "branch") {
        return { ok: true, stdout: `${branch}\n` };
      }
      if (program === "git" && args[0] === "remote") {
        return { ok: true, stdout: "https://github.com/owner/repo.git" };
      }
      if (program === "gh" && args[0] === "pr") {
        return {
          ok: true,
          stdout: JSON.stringify([
            merged
              ? {
                  url: "https://github.com/owner/repo/pull/258",
                  state: "MERGED",
                  title: "Merged change",
                  baseRefName: "main",
                  headRefName: branch,
                }
              : {
                  url: "https://github.com/owner/repo/pull/301",
                  state: "OPEN",
                  title: "Fresh branch change",
                  baseRefName: "main",
                  headRefName: branch,
                },
          ]),
        };
      }
      if (program === "gh" && args[0] === "api") {
        return { ok: true, stdout: '{"ahead_by":1,"behind_by":0}' };
      }
      if (program === "gh" && args[0] === "issue") {
        return { ok: true, stdout: JSON.stringify({ state: "OPEN", title: "", labels: [] }) };
      }
      return { ok: true, stdout: "" };
    });

    await github.refreshDirectory("/repo");
    expect(github.renderSection("/repo").nodes).toEqual([]);

    branch = "feat/301-fresh";
    merged = false;
    await github.refreshGitHub("/repo");

    const refreshed = renderSection(github, "/repo");
    expect(rowValue(refreshed, "Branch")).toBe("feat/301-fresh");
    expect(rowValue(refreshed, "Pull request")).toBe("Fresh branch change");
    expect(collectTexts(refreshed)).toContain("#301");
    expect(collectTexts(refreshed)).toContain("Fresh branch change");
    expect(collectTexts(refreshed)).not.toContain("Merged change");
  });

  it("refreshes the branch before loading pull request cards", async () => {
    let branch = "feat/1-sidebar";
    const github = fakeGitHub((program, args) => githubResponse(program, args, branch));
    await github.refreshDirectory("/repo");
    branch = "feat/2-other";
    github.calls.length = 0;
    github.cardLoads.length = 0;

    await github.refreshDirectory("/repo");

    const branchIndex = github.calls.indexOf("/repo:git:branch");
    const prIndex = github.calls.indexOf("/repo:gh:pr");
    const cardsIndex = github.calls.indexOf("/repo:cards:load");
    expect(branchIndex).toBeGreaterThanOrEqual(0);
    expect(prIndex).toBeGreaterThan(branchIndex);
    expect(cardsIndex).toBeGreaterThan(prIndex);
    expect(github.cardLoads).toEqual([{ directory: "/repo", force: true, branch: "feat/2-other" }]);
  });

  it("refreshes only the directory named by vcs.branch.updated location", async () => {
    const github = fakeGitHub((program, args) => githubResponse(program, args, "feat/1-sidebar"));
    await github.refreshDirectory("/repo-a");
    await github.refreshDirectory("/repo-b");
    github.calls.length = 0;
    github.cardLoads.length = 0;

    github.emit("vcs.branch.updated", {
      location: { directory: "/repo-a" },
      directory: "/repo-b",
      data: { location: { directory: "/repo-b" } },
    });
    await waitFor(() => github.cardLoads.length > 0);
    await flushMicrotasks(100);

    expect(github.cardLoads.map((call) => call.directory)).toEqual(["/repo-a"]);
    expect(github.calls.every((call) => call.startsWith("/repo-a:"))).toBe(true);

    github.calls.length = 0;
    github.cardLoads.length = 0;
    github.emit("vcs.branch.updated", { data: { location: { directory: "/repo-b" } } });
    await waitFor(() => github.cardLoads.length > 0);
    await flushMicrotasks(100);

    expect(github.cardLoads.map((call) => call.directory)).toEqual(["/repo-b"]);
  });

  it("includes failed and routed directories in knownDirectories", async () => {
    const github = fakeGitHub(() => ({ ok: false, stdout: "" }), "/routed");
    await github.refreshDirectory("/failed");
    const known = github.knownDirectories();
    expect(known.has("/failed")).toBe(true);
    expect(known.has("/routed")).toBe(true);
  });

  it("renders row labels, numbers and right-aligned titles in order", async () => {
    const github = fakeGitHub((program, args) => githubResponse(program, args, "feat/1-sidebar"));
    await github.refreshDirectory("/repo");
    const section = renderSection(github, "/repo");
    const pullRequestRow = findRow(section, "Pull request");
    const issueRow = findRow(section, "Issue");
    const titleProps = {
      size: 11,
      weight: "bold",
      color: "text-base",
      truncate: true,
      grow: 1,
      shrink: true,
      minW: 0,
      textAlign: "end",
    };

    expect(pullRequestRow).toBeDefined();
    expect(collectTexts(pullRequestRow ?? section)).toEqual(["Pull request", "#5", "First PR"]);
    expect(pullRequestRow?.children?.map((child) => child.kind)).toEqual(["row", "text", "text"]);
    expect(pullRequestRow?.children?.[1]?.text).toBe("#5");
    expect(pullRequestRow?.children?.[2]?.text).toBe("First PR");
    expect(pullRequestRow?.children?.[2]?.props).toEqual(titleProps);

    expect(issueRow).toBeDefined();
    expect(collectTexts(issueRow ?? section)).toEqual(["Issue", "#1", "First issue"]);
    expect(issueRow?.children?.map((child) => child.kind)).toEqual(["row", "text", "text"]);
    expect(issueRow?.children?.[1]?.text).toBe("#1");
    expect(issueRow?.children?.[2]?.text).toBe("First issue");
    expect(issueRow?.children?.[2]?.props).toEqual(titleProps);
  });

  it("renders merge and changes rows above the branch row", async () => {
    const github = fakeGitHub((program, args) => githubResponse(program, args, "feat/1-sidebar"));
    await github.refreshDirectory("/repo");
    expect(collectRowLabels(renderSection(github, "/repo"))).toEqual([
      "Checks",
      "Commits",
      "Merge",
      "Changes",
      "Branch",
      "Pull request",
      "Issue",
      "PR tags",
      "Issue tags",
    ]);

    const unavailable = fakeGitHub((program, args) => {
      if (program === "gh" && args[0] === "pr") {
        return { ok: false, stdout: "" };
      }
      return githubResponse(program, args, "feat/1-sidebar");
    });
    await unavailable.refreshDirectory("/repo");
    expect(collectRowLabels(renderSection(unavailable, "/repo"))).toEqual([
      "Checks",
      "Commits",
      "Merge",
      "Branch",
      "Pull request",
      "Issue",
      "PR tags",
      "Issue tags",
    ]);
  });

  it("keeps numbers on the right when row titles are missing", async () => {
    const github = fakeGitHub((program, args) => {
      if (program === "gh" && args[0] === "pr") {
        return {
          ok: true,
          stdout: JSON.stringify([
            {
              url: "https://github.com/owner/repo/pull/5",
              state: "OPEN",
              title: "",
              baseRefName: "main",
              headRefName: "feat/1-sidebar",
            },
          ]),
        };
      }
      if (program === "gh" && args[0] === "issue") {
        return { ok: true, stdout: JSON.stringify({ state: "OPEN", title: "", labels: [] }) };
      }
      return githubResponse(program, args, "feat/1-sidebar");
    });
    await github.refreshDirectory("/repo");
    const section = renderSection(github, "/repo");
    const pullRequestRow = findRow(section, "Pull request");
    const issueRow = findRow(section, "Issue");

    expect(pullRequestRow).toBeDefined();
    expect(collectTexts(pullRequestRow ?? section)).toEqual(["Pull request", "#5"]);
    expect(pullRequestRow?.children?.map((child) => child.kind)).toEqual(["row", "text"]);

    expect(issueRow).toBeDefined();
    expect(collectTexts(issueRow ?? section)).toEqual(["Issue", "#1"]);
    expect(issueRow?.children?.map((child) => child.kind)).toEqual(["row", "text"]);
  });

  it("renders loading, unavailable and action rows", async () => {
    const idle = fakeGitHub(() => ({ ok: true, stdout: "" }));
    const loading = renderSection(idle, "/fresh");
    expect(rowValue(loading, "Branch")).toBe("…");
    expect(rowValue(loading, "Issue")).toBe("…");

    const failing = fakeGitHub(() => ({ ok: false, stdout: "" }));
    await failing.refreshDirectory("/failed");
    const unavailable = renderSection(failing, "/failed");
    expect(rowValue(unavailable, "Branch")).toBe("Unavailable");
    expect(rowValue(unavailable, "Pull request")).toBe("Unavailable");
    expect(rowValue(unavailable, "Issue")).toBe("Unavailable");
    expect(rowValue(unavailable, "Merge")).toBe("Unavailable");
    expect(rowValue(unavailable, "Checks")).toBe("Unavailable");
    expect(rowValue(unavailable, "Commits")).toBe("Unavailable");
    expect(rowValue(unavailable, "Changes")).toBeUndefined();
  });

  it("marks PR rows unavailable when a known branch's PR query fails", async () => {
    const github = fakeGitHub((program, args) => {
      if (program === "gh" && args[0] === "pr") {
        return { ok: false, stdout: "" };
      }
      return githubResponse(program, args, "feat/1-sidebar");
    });
    await github.refreshDirectory("/repo");
    const section = renderSection(github, "/repo");
    expect(rowValue(section, "Branch")).toBe("feat/1-sidebar");
    expect(rowValue(section, "Pull request")).toBe("Unavailable");
    expect(rowValue(section, "Merge")).toBe("Unavailable");
    expect(rowValue(section, "Checks")).toBe("Unavailable");
    expect(rowValue(section, "Commits")).toBe("Unavailable");
    expect(rowValue(section, "Changes")).toBeUndefined();
    expect(findButton(section, "Open pull request")).toBeUndefined();
  });

  it("shows the Sidebar error toast when OpenExternal rejects", async () => {
    const toasts: {
      readonly title: string;
      readonly description: string;
      readonly variant?: string;
    }[] = [];
    let rejectOpen: ((error: unknown) => void) | undefined;
    const opened: string[] = [];
    const github = fakeGitHub(
      (program, args) => githubResponse(program, args, "feat/1-sidebar"),
      undefined,
      {
        System: {
          OpenExternal: (url) => {
            opened.push(url);
            return new Promise<void>((_, reject) => {
              rejectOpen = reject;
            });
          },
        },
        Toast: {
          Show: (toast) => {
            toasts.push(toast);
          },
        },
      },
    );
    await github.refreshDirectory("/repo");
    const section = renderSection(github, "/repo");
    const openButton = findButton(section, "Open pull request");
    expect(openButton).toBeDefined();
    const onPress = openButton?.props?.onPress;
    expect(typeof onPress).toBe("function");
    (onPress as () => void)();
    expect(opened).toEqual(["https://github.com/owner/repo/pull/5"]);
    expect(toasts).toEqual([]);

    rejectOpen?.(new Error("no browser"));
    await flushMicrotasks();

    expect(toasts).toEqual([
      { title: "Sidebar", description: "Could not open the link.", variant: "error" },
    ]);
  });
});
