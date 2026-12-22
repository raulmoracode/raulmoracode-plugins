import { describe, expect, it } from "vitest";
import {
  ACTION_BUSY_LABEL,
  buttonHelp,
  createLaunchAction,
  createRepositoryAction,
  createTimeoutBudget,
  launchWithFallback,
  openExternalSafely,
  parseGhRepoUrl,
  parseRemoteUrl,
  registerLaunchActionSlot,
  registerRepositoryActionSlot,
  repositoryPageUrl,
  resolveRepositoryUrl,
  resolveTargetPath,
} from "../src/desktop";

interface ToastCall {
  readonly title: string;
  readonly description: string;
  readonly variant?: string;
}

interface MockNode {
  readonly kind: string;
  readonly props?: Record<string, unknown>;
}

interface HarnessOptions {
  readonly run?: (options: GuiProcessOptions) => Promise<GuiProcessResult>;
  readonly openExternal?: (url: string) => void | Promise<void>;
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(turns = 10) {
  for (let index = 0; index < turns; index++) {
    await Promise.resolve();
  }
}

function createView(memos: Array<{ key: string; version: string }> = []): GuiView {
  return {
    Memo: (key: string, version: string, render: () => GuiNode) => {
      memos.push({ key, version });
      return render();
    },
  } as unknown as GuiView;
}

function createHarness(options: HarnessOptions = {}) {
  const toasts: ToastCall[] = [];
  const openedUrls: string[] = [];
  const runCalls: GuiProcessOptions[] = [];
  let version = 0;
  let disposeHandler: (() => void) | undefined;
  let slot: GuiSlotOptions | undefined;

  const ctx = {
    options: {},
    GetService: (name: string) => {
      if (name === "Process") {
        return {
          RunAsync: (processOptions: GuiProcessOptions) => {
            runCalls.push(processOptions);
            if (options.run) {
              return options.run(processOptions);
            }
            return Promise.resolve({ ok: false, stdout: "" });
          },
        };
      }
      if (name === "System") {
        return {
          OpenExternal: (url: string) => {
            openedUrls.push(url);
            return options.openExternal ? options.openExternal(url) : undefined;
          },
        };
      }
      if (name === "Toast") {
        return {
          Show: (toast: ToastCall) => {
            toasts.push(toast);
          },
        };
      }
      throw new Error(`Unexpected service: ${name}`);
    },
    CreateSignal: () => ({
      Fire: () => {
        version += 1;
      },
      Version: () => version,
    }),
    AddSlot: (slotOptions: GuiSlotOptions) => {
      slot = slotOptions;
    },
    Disposing: {
      Connect: (handler: () => void) => {
        disposeHandler = handler;
        return { Disconnect: () => {} };
      },
    },
  } as unknown as GuiWindowContext;

  const ui = {
    iconButton: (props: GuiProps) => ({ kind: "iconButton", props }),
  } as unknown as GuiUi;

  return {
    ctx,
    ui,
    toasts,
    openedUrls,
    runCalls,
    get slot() {
      return slot;
    },
    version: () => version,
    dispose: () => {
      disposeHandler?.();
    },
  };
}

describe("createTimeoutBudget", () => {
  it("returns the remaining seconds from one shared deadline", () => {
    let now = 0;
    const budget = createTimeoutBudget(10, () => now);
    expect(budget.remaining()).toBe(10);

    now = 4000;
    expect(budget.remaining()).toBe(6);

    now = 10000;
    expect(budget.remaining()).toBeNull();

    now = 15000;
    expect(budget.remaining()).toBeNull();
  });
});

describe("parseRemoteUrl", () => {
  it("normalizes common remote forms to an https repository URL", () => {
    expect(parseRemoteUrl("git@github.com:owner/repo.git")).toBe("https://github.com/owner/repo");
    expect(parseRemoteUrl("ssh://git@github.com/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("https://user:token@github.com/owner/repo.GIT")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("ssh://git@github.com:22/owner/repo.git")).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseRemoteUrl("https://gitlab.example.com:8443/group/sub/repo")).toBe(
      "https://gitlab.example.com:8443/group/sub/repo",
    );
    expect(parseRemoteUrl("github.com:owner/repo")).toBe("https://github.com/owner/repo");
  });

  it("rejects invalid, local and traversal remotes", () => {
    expect(parseRemoteUrl("C:/repo/project")).toBeNull();
    expect(parseRemoteUrl("file:///repo")).toBeNull();
    expect(parseRemoteUrl("https://github.com/owner")).toBeNull();
    expect(parseRemoteUrl("https://github.com/../repo")).toBeNull();
    expect(parseRemoteUrl("")).toBeNull();
    expect(parseRemoteUrl(undefined)).toBeNull();
  });

  it("rejects unsupported URL schemes before SCP parsing", () => {
    expect(parseRemoteUrl("file:///Users/me/repo")).toBeNull();
    expect(parseRemoteUrl("file://host/owner/repo")).toBeNull();
    expect(parseRemoteUrl("ftp://example.com/owner/repo")).toBeNull();
    expect(parseRemoteUrl("file:/repo/project")).toBeNull();
    expect(parseRemoteUrl("git@github.com:owner/repo.git")).toBe("https://github.com/owner/repo");
  });
});

describe("repositoryPageUrl", () => {
  it("appends a page segment to valid http/https repository URLs", () => {
    expect(repositoryPageUrl("https://github.com/owner/repo", "issues")).toBe(
      "https://github.com/owner/repo/issues",
    );
    expect(repositoryPageUrl("https://github.com/owner/repo/", "issues")).toBe(
      "https://github.com/owner/repo/issues",
    );
    expect(repositoryPageUrl("https://gitlab.example.com/group/sub/repo", "pulls")).toBe(
      "https://gitlab.example.com/group/sub/repo/-/merge_requests",
    );
    expect(repositoryPageUrl("http://gitlab.example.com:8443/group/repo//", "pulls")).toBe(
      "http://gitlab.example.com:8443/group/repo/-/merge_requests",
    );
    expect(repositoryPageUrl("https://gitlab.com/group/repo", "issues")).toBe(
      "https://gitlab.com/group/repo/-/issues",
    );
    expect(repositoryPageUrl("https://code.gitlab.example.com/group/repo", "issues")).toBe(
      "https://code.gitlab.example.com/group/repo/-/issues",
    );
    expect(repositoryPageUrl("https://mygitlab.example.com/owner/repo", "issues")).toBe(
      "https://mygitlab.example.com/owner/repo/issues",
    );
  });

  it("rejects malformed repository URLs", () => {
    expect(repositoryPageUrl(undefined, "issues")).toBeNull();
    expect(repositoryPageUrl("", "issues")).toBeNull();
    expect(repositoryPageUrl("owner/repo", "issues")).toBeNull();
    expect(repositoryPageUrl("file:///repo", "issues")).toBeNull();
    expect(repositoryPageUrl("javascript:alert(1)", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/repo?tab=1", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/repo#top", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/../repo", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/./repo", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/repo ", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/ repo", "issues")).toBeNull();
    expect(repositoryPageUrl("https://user:token@github.com/owner/repo", "issues")).toBeNull();
    expect(repositoryPageUrl("https://github.com/owner/repo", "../issues")).toBeNull();
  });
});

describe("parseGhRepoUrl", () => {
  it("reads the url field from gh repo view JSON", () => {
    expect(parseGhRepoUrl('{"url":"https://github.com/owner/repo"}')).toBe(
      "https://github.com/owner/repo",
    );
    expect(parseGhRepoUrl("not json")).toBeNull();
    expect(parseGhRepoUrl('{"url":42}')).toBeNull();
  });
});

describe("resolveRepositoryUrl", () => {
  it("shares one timeout budget across git and the gh fallback", async () => {
    let now = 0;
    const timeouts: Array<{ program: string; timeout: number }> = [];
    const url = await resolveRepositoryUrl(
      "/repo",
      async (program, _args, _cwd, timeoutSeconds) => {
        timeouts.push({ program, timeout: timeoutSeconds });
        if (program === "git") {
          now += 6000;
          return { ok: false, stdout: "" };
        }
        return { ok: true, stdout: '{"url":"https://github.com/owner/repo"}' };
      },
      8,
      () => now,
    );

    expect(url).toBe("https://github.com/owner/repo");
    expect(timeouts).toEqual([
      { program: "git", timeout: 8 },
      { program: "gh", timeout: 2 },
    ]);
  });

  it("skips the gh fallback when the shared budget is exhausted", async () => {
    let now = 0;
    const calls: string[] = [];
    const url = await resolveRepositoryUrl(
      "/repo",
      async (program, _args, _cwd, timeoutSeconds) => {
        calls.push(`${program}:${timeoutSeconds}`);
        now += 8000;
        return { ok: false, stdout: "" };
      },
      8,
      () => now,
    );

    expect(url).toBeNull();
    expect(calls).toEqual(["git:8"]);
  });
});

describe("buttonHelp", () => {
  it("uses the action label until the action is busy", () => {
    expect(ACTION_BUSY_LABEL).toBe("Opening…");
    expect(buttonHelp("Open issues", false)).toBe("Open issues");
    expect(buttonHelp("Open issues", true)).toBe("Opening…");
  });
});

describe("resolveTargetPath", () => {
  it("trims absolute POSIX paths", () => {
    expect(resolveTargetPath("/Users/me/project")).toBe("/Users/me/project");
    expect(resolveTargetPath("  /Users/me/project  ")).toBe("/Users/me/project");
  });

  it("rejects relative, non-POSIX, empty and non-string directories", () => {
    expect(resolveTargetPath("relative/folder")).toBeUndefined();
    expect(resolveTargetPath("C:\\Users\\me\\project")).toBeUndefined();
    expect(resolveTargetPath("C:/Users/me/project")).toBeUndefined();
    expect(resolveTargetPath("\\\\server\\share\\project")).toBeUndefined();
    expect(resolveTargetPath("")).toBeUndefined();
    expect(resolveTargetPath("   ")).toBeUndefined();
    expect(resolveTargetPath(undefined)).toBeUndefined();
    expect(resolveTargetPath(42)).toBeUndefined();
  });
});

describe("launchWithFallback", () => {
  const steps = [
    { program: "code", args: ["/repo"] },
    { program: "open", args: ["-a", "Visual Studio Code", "/repo"] },
  ];

  it("stops at the first successful step", async () => {
    const calls: string[] = [];
    const launched = await launchWithFallback(
      steps,
      async (step) => {
        calls.push(step.program);
        return { ok: true };
      },
      10,
    );

    expect(launched).toBe(true);
    expect(calls).toEqual(["code"]);
  });

  it("falls back after a non-ok result and shares one timeout budget", async () => {
    let now = 0;
    const calls: Array<{ program: string; timeout: number }> = [];
    const launched = await launchWithFallback(
      steps,
      async (step, timeoutSeconds) => {
        calls.push({ program: step.program, timeout: timeoutSeconds });
        if (step.program === "code") {
          now += 7000;
        }
        return { ok: false };
      },
      10,
      () => now,
    );

    expect(launched).toBe(false);
    expect(calls).toEqual([
      { program: "code", timeout: 10 },
      { program: "open", timeout: 3 },
    ]);
  });

  it("skips the remaining steps when the shared budget is exhausted", async () => {
    let now = 0;
    const calls: string[] = [];
    const launched = await launchWithFallback(
      steps,
      async (step, timeoutSeconds) => {
        calls.push(`${step.program}:${timeoutSeconds}`);
        now += 10000;
        return { ok: false };
      },
      10,
      () => now,
    );

    expect(launched).toBe(false);
    expect(calls).toEqual(["code:10"]);
  });

  it("propagates a rejection without trying the fallback", async () => {
    const calls: string[] = [];
    await expect(
      launchWithFallback(
        steps,
        async (step) => {
          calls.push(step.program);
          throw new Error("code failed");
        },
        10,
      ),
    ).rejects.toThrow("code failed");

    expect(calls).toEqual(["code"]);
  });

  it("reports failure when there are no steps", async () => {
    expect(await launchWithFallback([], async () => ({ ok: true }), 10)).toBe(false);
  });
});

describe("openExternalSafely", () => {
  const options = { title: "Links", describeError: () => "Could not open." };

  it("opens the URL without a toast on success", async () => {
    const opened: string[] = [];
    const toasts: ToastCall[] = [];
    await openExternalSafely(
      "https://example.com",
      {
        OpenExternal: (url) => {
          opened.push(url);
        },
      },
      {
        Show: (toast) => {
          toasts.push(toast);
        },
      },
      options,
    );

    expect(opened).toEqual(["https://example.com"]);
    expect(toasts).toEqual([]);
  });

  it("shows an error toast when OpenExternal rejects", async () => {
    const error = new Error("failed");
    const toasts: ToastCall[] = [];
    let described: unknown;
    await openExternalSafely(
      "https://example.com",
      { OpenExternal: () => Promise.reject(error) },
      {
        Show: (toast) => {
          toasts.push(toast);
        },
      },
      {
        title: "Links",
        describeError: (value) => {
          described = value;
          return "Could not open.";
        },
      },
    );

    expect(described).toBe(error);
    expect(toasts).toEqual([{ title: "Links", description: "Could not open.", variant: "error" }]);
  });

  it("shows an error toast when OpenExternal throws synchronously", async () => {
    const toasts: ToastCall[] = [];
    await openExternalSafely(
      "https://example.com",
      {
        OpenExternal: () => {
          throw new Error("failed");
        },
      },
      {
        Show: (toast) => {
          toasts.push(toast);
        },
      },
      options,
    );

    expect(toasts).toEqual([{ title: "Links", description: "Could not open.", variant: "error" }]);
  });

  it("suppresses the error toast after disposal", async () => {
    const toasts: ToastCall[] = [];
    await openExternalSafely(
      "https://example.com",
      {
        OpenExternal: () => {
          throw new Error("failed");
        },
      },
      {
        Show: (toast) => {
          toasts.push(toast);
        },
      },
      { ...options, isDisposed: () => true },
    );

    expect(toasts).toEqual([]);
  });
});

describe("createRepositoryAction", () => {
  const config = {
    id: "issues",
    at: "session.panel.end",
    order: 49,
    icon: "issue",
    label: "Open issues",
    title: "Issues",
    buildUrl: (repositoryUrl: string | null) => (repositoryUrl ? `${repositoryUrl}/issues` : null),
    formatError: (error?: unknown) =>
      `failed:${error instanceof Error ? error.message : "unknown"}`,
  };

  it("resolves the repository URL and opens the built page", async () => {
    const harness = createHarness({
      run: async () => ({ ok: true, stdout: "git@github.com:owner/repo.git\n" }),
    });
    const action = createRepositoryAction(harness.ctx, config);
    await action.open("session-1:/repo", "/repo");

    expect(harness.runCalls).toHaveLength(1);
    expect(harness.runCalls[0]).toMatchObject({
      program: "git",
      args: ["remote", "get-url", "origin"],
      cwd: "/repo",
    });
    expect(harness.runCalls[0]?.timeout).toBeGreaterThan(0);
    expect(harness.runCalls[0]?.timeout).toBeLessThanOrEqual(8);
    expect(harness.openedUrls).toEqual(["https://github.com/owner/repo/issues"]);
    expect(harness.toasts).toEqual([]);
    expect(action.isBusy("session-1:/repo")).toBe(false);
    expect(action.version()).toBe(2);
  });

  it("guards per target key and releases the guard after completion", async () => {
    const pending = deferred<GuiProcessResult>();
    const harness = createHarness({ run: () => pending.promise });
    const action = createRepositoryAction(harness.ctx, config);

    const first = action.open("session-1:/repo", "/repo");
    expect(action.isBusy("session-1:/repo")).toBe(true);
    expect(action.isBusy("session-2:/repo")).toBe(false);
    expect(harness.version()).toBe(1);
    await action.open("session-1:/repo", "/repo");
    expect(harness.runCalls).toHaveLength(1);

    pending.resolve({ ok: true, stdout: "https://github.com/owner/repo" });
    await first;
    expect(action.isBusy("session-1:/repo")).toBe(false);
    expect(action.version()).toBe(2);
    expect(harness.openedUrls).toEqual(["https://github.com/owner/repo/issues"]);
  });

  it("shows the default toast when no web remote is found", async () => {
    const harness = createHarness({ run: async () => ({ ok: false, stdout: "" }) });
    const action = createRepositoryAction(harness.ctx, config);
    await action.open("session-1:/repo", "/repo");

    expect(harness.openedUrls).toEqual([]);
    expect(harness.toasts).toEqual([
      {
        title: "Issues",
        description: "No web remote found for this folder.",
        variant: "default",
      },
    ]);
    expect(action.isBusy("session-1:/repo")).toBe(false);
  });

  it("shows the error toast when repository resolution rejects", async () => {
    const harness = createHarness({
      run: async () => {
        throw new Error("git failed");
      },
    });
    const action = createRepositoryAction(harness.ctx, config);
    await action.open("session-1:/repo", "/repo");

    expect(harness.openedUrls).toEqual([]);
    expect(harness.toasts).toEqual([
      { title: "Issues", description: "failed:git failed", variant: "error" },
    ]);
    expect(action.isBusy("session-1:/repo")).toBe(false);
  });

  it("shows the error toast when opening the page fails", async () => {
    const harness = createHarness({
      run: async () => ({ ok: true, stdout: "git@github.com:owner/repo.git" }),
      openExternal: () => Promise.reject(new Error("browser failed")),
    });
    const action = createRepositoryAction(harness.ctx, config);
    await action.open("session-1:/repo", "/repo");

    expect(harness.toasts).toEqual([
      { title: "Issues", description: "failed:browser failed", variant: "error" },
    ]);
    expect(action.isBusy("session-1:/repo")).toBe(false);
  });

  it("stops updating, opening and toasting after disposal and releases the guard", async () => {
    const pending = deferred<GuiProcessResult>();
    const harness = createHarness({ run: () => pending.promise });
    const action = createRepositoryAction(harness.ctx, config);

    const first = action.open("session-1:/repo", "/repo");
    harness.dispose();
    pending.resolve({ ok: true, stdout: "git@github.com:owner/repo.git" });
    await first;

    expect(harness.openedUrls).toEqual([]);
    expect(harness.toasts).toEqual([]);
    expect(action.isBusy("session-1:/repo")).toBe(false);
    expect(action.version()).toBe(1);
    await action.open("session-1:/repo", "/repo");
    expect(harness.runCalls).toHaveLength(1);
  });

  it("suppresses error toasts after disposal", async () => {
    const pending = deferred<GuiProcessResult>();
    const harness = createHarness({ run: () => pending.promise });
    const action = createRepositoryAction(harness.ctx, config);

    const first = action.open("session-1:/repo", "/repo");
    harness.dispose();
    pending.reject(new Error("git failed"));
    await first;

    expect(harness.toasts).toEqual([]);
    expect(action.isBusy("session-1:/repo")).toBe(false);
  });

  it("registers the action slot with the shared button render", async () => {
    const harness = createHarness({
      run: async () => ({ ok: true, stdout: "git@github.com:owner/repo.git" }),
    });
    const action = registerRepositoryActionSlot(harness.ctx, harness.ui, config);
    const slot = harness.slot;
    if (!slot) {
      throw new Error("slot was not registered");
    }

    expect(slot.id).toBe("issues");
    expect(slot.at).toBe("session.panel.end");
    expect(slot.order).toBe(49);
    expect(slot.render(createView(), { sessionId: "session-1" })).toBeNull();

    const memos: Array<{ key: string; version: string }> = [];
    const node = slot.render(createView(memos), {
      sessionId: "session-1",
      directory: "/repo",
    }) as unknown as MockNode | null;
    expect(memos).toEqual([{ key: "issues-button", version: "session-1:/repo:0:0" }]);
    expect(node?.props).toMatchObject({
      icon: "issue",
      label: "Open issues",
      help: "Open issues",
      variant: "ghost",
      size: "small",
      disabled: false,
    });

    const onPress = node?.props?.onPress;
    expect(typeof onPress).toBe("function");
    (onPress as () => void)();
    await flushMicrotasks();
    expect(harness.openedUrls).toEqual(["https://github.com/owner/repo/issues"]);
    expect(action.version()).toBe(2);
  });

  it("renders busy help and disables the slot button while in flight", async () => {
    const pending = deferred<GuiProcessResult>();
    const harness = createHarness({ run: () => pending.promise });
    const action = registerRepositoryActionSlot(harness.ctx, harness.ui, config);
    const slot = harness.slot;
    if (!slot) {
      throw new Error("slot was not registered");
    }

    const initial = slot.render(createView(), {
      sessionId: "session-1",
      directory: "/repo",
    }) as unknown as MockNode;
    expect(initial.props?.disabled).toBe(false);

    const pendingOpen = action.open("session-1:/repo", "/repo");
    const memos: Array<{ key: string; version: string }> = [];
    const busy = slot.render(createView(memos), {
      sessionId: "session-1",
      directory: "/repo",
    }) as unknown as MockNode;
    expect(memos).toEqual([{ key: "issues-button", version: "session-1:/repo:1:1" }]);
    expect(busy.props).toMatchObject({ help: "Opening…", disabled: true });

    pending.resolve({ ok: true, stdout: "git@github.com:owner/repo.git" });
    await pendingOpen;
    const after = slot.render(createView(), {
      sessionId: "session-1",
      directory: "/repo",
    }) as unknown as MockNode;
    expect(after.props?.disabled).toBe(false);
  });
});

describe("createLaunchAction", () => {
  const config = {
    id: "terminal",
    at: "session.panel.end",
    order: 20,
    icon: "terminal",
    label: "Open in Terminal",
    title: "Terminal",
    timeoutSeconds: 10,
    launchFailureMessage: "could not launch iTerm2 or Terminal",
    launchSteps: (targetPath: string) => [
      { program: "osascript", args: ["-e", "script", targetPath] },
      { program: "open", args: ["-a", "Terminal", targetPath] },
    ],
    formatError: (error?: unknown) =>
      `failed:${error instanceof Error ? error.message : "unknown"}`,
  };

  it("launches the target path and falls back after a non-ok result", async () => {
    const harness = createHarness({
      run: async (options) => ({
        ok: options.program === "open",
        stdout: "",
      }),
    });
    const action = createLaunchAction(harness.ctx, config);
    await action.open("session-1:/repo", "/repo");

    expect(harness.runCalls.map((call) => call.program)).toEqual(["osascript", "open"]);
    expect(harness.runCalls[0]).toMatchObject({
      program: "osascript",
      args: ["-e", "script", "/repo"],
    });
    expect(harness.runCalls[1]).toMatchObject({
      program: "open",
      args: ["-a", "Terminal", "/repo"],
    });
    expect(harness.toasts).toEqual([]);
    expect(action.isBusy("session-1:/repo")).toBe(false);
  });

  it("guards repeated launches for the same target key", async () => {
    const pending = deferred<GuiProcessResult>();
    const harness = createHarness({ run: () => pending.promise });
    const action = createLaunchAction(harness.ctx, config);

    const first = action.open("session-1:/repo", "/repo");
    expect(action.isBusy("session-1:/repo")).toBe(true);
    await action.open("session-1:/repo", "/repo");
    expect(harness.runCalls).toHaveLength(1);

    pending.resolve({ ok: true, stdout: "" });
    await first;
    expect(action.isBusy("session-1:/repo")).toBe(false);
    expect(action.version()).toBe(2);
  });

  it("shows the error toast when every launch step fails", async () => {
    const harness = createHarness({ run: async () => ({ ok: false, stdout: "" }) });
    const action = createLaunchAction(harness.ctx, config);
    await action.open("session-1:/repo", "/repo");

    expect(harness.toasts).toEqual([
      {
        title: "Terminal",
        description: "failed:could not launch iTerm2 or Terminal",
        variant: "error",
      },
    ]);
    expect(action.isBusy("session-1:/repo")).toBe(false);
  });

  it("shows the error toast when the session folder is not a POSIX path", async () => {
    const harness = createHarness();
    const action = createLaunchAction(harness.ctx, config);
    await action.open("session-1:relative", "relative");

    expect(harness.runCalls).toEqual([]);
    expect(harness.toasts).toEqual([
      {
        title: "Terminal",
        description: "failed:the session folder could not be resolved",
        variant: "error",
      },
    ]);
  });

  it("suppresses error toasts after disposal and releases the guard", async () => {
    const pending = deferred<GuiProcessResult>();
    const harness = createHarness({ run: () => pending.promise });
    const action = createLaunchAction(harness.ctx, config);

    const first = action.open("session-1:/repo", "/repo");
    expect(action.isBusy("session-1:/repo")).toBe(true);
    harness.dispose();
    pending.reject(new Error("osascript failed"));
    await first;

    expect(harness.toasts).toEqual([]);
    expect(action.isBusy("session-1:/repo")).toBe(false);
    expect(action.version()).toBe(1);
  });

  it("registers the launch slot with the shared button render", async () => {
    const harness = createHarness({
      run: async () => ({ ok: true, stdout: "" }),
    });
    const action = registerLaunchActionSlot(harness.ctx, harness.ui, config);
    const slot = harness.slot;
    if (!slot) {
      throw new Error("slot was not registered");
    }

    expect(slot.id).toBe("terminal");
    expect(slot.at).toBe("session.panel.end");
    expect(slot.order).toBe(20);
    expect(slot.render(createView(), { sessionId: "session-1" })).toBeNull();

    const memos: Array<{ key: string; version: string }> = [];
    const node = slot.render(createView(memos), {
      sessionId: "session-1",
      directory: "/repo",
    }) as unknown as MockNode | null;
    expect(memos).toEqual([{ key: "terminal-button", version: "session-1:/repo:0:0" }]);
    expect(node?.props).toMatchObject({
      icon: "terminal",
      label: "Open in Terminal",
      help: "Open in Terminal",
      variant: "ghost",
      size: "small",
      disabled: false,
    });

    const onPress = node?.props?.onPress;
    expect(typeof onPress).toBe("function");
    (onPress as () => void)();
    await flushMicrotasks();
    expect(harness.runCalls).toHaveLength(1);
    expect(harness.runCalls[0]?.program).toBe("osascript");
    expect(action.version()).toBe(2);
  });
});
