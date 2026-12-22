import { describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  setup: undefined as ((ctx: GuiWindowContext) => void) | undefined,
}));

vi.mock("@opencode/plugin", () => ({
  default: {
    defineWindow: (setup: (ctx: GuiWindowContext) => void) => {
      harness.setup = setup;
      return setup;
    },
  },
}));

vi.mock("@opencode/ui", () => ({
  default: {
    iconButton: (props: unknown) => ({ kind: "iconButton", props }),
  },
}));

await import("../gui/init");

interface MockNode {
  readonly kind: string;
  readonly props?: Record<string, unknown>;
}

interface ProcessCall {
  readonly program: string;
  readonly args: readonly string[];
  readonly cwd?: string | null;
  readonly timeout?: number;
}

interface ProcessResult {
  readonly ok: boolean;
  readonly stdout: string;
  readonly stderr?: string;
}

interface ToastCall {
  readonly title: string;
  readonly description: string;
  readonly variant?: string;
}

interface MemoCall {
  readonly key: string;
  readonly version: string;
}

type RunAsync = (options: ProcessCall) => Promise<ProcessResult>;
type OpenExternal = (url: string) => void | Promise<void>;

function createDeferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (reason?: unknown) => void = () => {};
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

function mount(options: { runAsync: RunAsync; openExternal?: OpenExternal }) {
  const processCalls: ProcessCall[] = [];
  const openedUrls: string[] = [];
  const toasts: ToastCall[] = [];
  const memoCalls: MemoCall[] = [];
  let slot: GuiSlotOptions | undefined;
  let disposeHandler: (() => void) | undefined;
  let version = 0;
  let fires = 0;
  const signal = {
    Fire: () => {
      fires += 1;
      version += 1;
    },
    Version: () => version,
  };

  const ctx = {
    GetService: (name: string) => {
      if (name === "Process") {
        return {
          RunAsync: (call: ProcessCall) => {
            processCalls.push(call);
            return options.runAsync(call);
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
    CreateSignal: () => signal,
    AddSlot: (value: GuiSlotOptions) => {
      slot = value;
    },
    Disposing: {
      Connect: (handler: () => void) => {
        disposeHandler = handler;
      },
    },
  } as unknown as GuiWindowContext;

  if (!harness.setup) {
    throw new Error("gui setup was not registered");
  }
  harness.setup(ctx);
  if (!slot) {
    throw new Error("pull-requests slot was not registered");
  }
  const registeredSlot = slot;

  return {
    slot: registeredSlot,
    processCalls,
    openedUrls,
    toasts,
    memoCalls,
    fires: () => fires,
    dispose: () => {
      if (!disposeHandler) {
        throw new Error("Disposing handler was not registered");
      }
      disposeHandler();
    },
    render: (props: GuiRenderProps = { sessionId: "session-1", directory: "/repo" }) => {
      const before = memoCalls.length;
      const view = {
        Memo: (key: string, keyVersion: string, render: () => GuiNode) => {
          memoCalls.push({ key, version: keyVersion });
          return render();
        },
      } as unknown as GuiView;
      const rendered = registeredSlot.render(view, props) as unknown as MockNode | null;
      return {
        node: rendered,
        button: rendered?.kind === "iconButton" ? rendered.props : undefined,
        memo: memoCalls.length > before ? memoCalls[memoCalls.length - 1] : undefined,
      };
    },
  };
}

function press(button: Record<string, unknown> | undefined) {
  const onPress = button?.onPress;
  if (typeof onPress !== "function") {
    throw new Error("button has no onPress handler");
  }
  (onPress as () => void)();
}

const errorToast: ToastCall = {
  title: "Pull requests",
  description:
    "Pull requests: could not open the pull requests page. Check that the folder has a web remote and that git or gh is available.",
  variant: "error",
};

const noRemoteToast: ToastCall = {
  title: "Pull requests",
  description: "No web remote found for this folder.",
  variant: "default",
};

describe("pull-requests gui", () => {
  it("registers the pull-requests slot and renders a stable memoized button", () => {
    const h = mount({ runAsync: async () => ({ ok: true, stdout: "" }) });

    expect(h.slot).toMatchObject({ id: "pull-requests", at: "session.panel.end", order: 48 });
    expect(h.render({ sessionId: "session-1" }).node).toBeNull();
    expect(h.render({ sessionId: "session-1", directory: null }).node).toBeNull();
    expect(h.render({ sessionId: "session-1", directory: "" }).node).toBeNull();
    expect(h.render({ sessionId: "", directory: "/repo" }).node).toBeNull();

    const first = h.render();
    expect(first.button).toMatchObject({
      icon: "pull-request",
      label: "Open pull requests",
      help: "Open pull requests",
      variant: "ghost",
      size: "small",
      disabled: false,
    });
    expect(first.memo?.key).toBe("pull-requests-button");
    expect(h.render().memo).toEqual(first.memo);

    const other = h.render({ sessionId: "session-1", directory: "/other" });
    expect(other.memo?.key).toBe("pull-requests-button");
    expect(other.memo?.version).not.toBe(first.memo?.version);
  });

  it("opens the pull requests URL resolved from the git remote", async () => {
    const h = mount({
      runAsync: async (call) => {
        if (call.program === "git") {
          return { ok: true, stdout: "git@github.com:acme/project.git\n" };
        }
        throw new Error(`Unexpected program: ${call.program}`);
      },
    });
    press(h.render().button);
    await flushMicrotasks();

    expect(h.processCalls).toHaveLength(1);
    expect(h.processCalls[0]).toMatchObject({
      program: "git",
      args: ["remote", "get-url", "origin"],
      cwd: "/repo",
    });
    expect(h.processCalls[0]?.timeout).toBeGreaterThan(0);
    expect(h.processCalls[0]?.timeout).toBeLessThanOrEqual(8);
    expect(h.openedUrls).toEqual(["https://github.com/acme/project/pulls"]);
    expect(h.toasts).toEqual([]);
  });

  it("falls back to gh repo view when git fails", async () => {
    const h = mount({
      runAsync: async (call) => {
        if (call.program === "git") {
          return { ok: false, stdout: "" };
        }
        if (call.program === "gh") {
          return { ok: true, stdout: JSON.stringify({ url: "https://github.com/acme/project" }) };
        }
        throw new Error(`Unexpected program: ${call.program}`);
      },
    });
    press(h.render().button);
    await flushMicrotasks();

    expect(h.processCalls.map((call) => call.program)).toEqual(["git", "gh"]);
    expect(h.processCalls[1]).toMatchObject({
      args: ["repo", "view", "--json", "url"],
      cwd: "/repo",
    });
    expect(h.openedUrls).toEqual(["https://github.com/acme/project/pulls"]);
    expect(h.toasts).toEqual([]);
  });

  it("shows a default toast when no web remote is found", async () => {
    const h = mount({ runAsync: async () => ({ ok: false, stdout: "" }) });
    press(h.render().button);
    await flushMicrotasks();

    expect(h.processCalls.map((call) => call.program)).toEqual(["git", "gh"]);
    expect(h.openedUrls).toEqual([]);
    expect(h.toasts).toEqual([noRemoteToast]);
  });

  it("shows a generic error toast when the process call rejects", async () => {
    const h = mount({
      runAsync: async () => {
        throw new Error("raw failure /secret");
      },
    });
    press(h.render().button);
    await flushMicrotasks();

    expect(h.processCalls.map((call) => call.program)).toEqual(["git"]);
    expect(h.openedUrls).toEqual([]);
    expect(h.toasts).toEqual([errorToast]);
  });

  it("shows a generic error toast when opening the URL rejects", async () => {
    const h = mount({
      runAsync: async () => ({ ok: true, stdout: "https://github.com/acme/project.git" }),
      openExternal: async () => {
        throw new Error("raw failure /secret");
      },
    });
    press(h.render().button);
    await flushMicrotasks();

    expect(h.openedUrls).toEqual(["https://github.com/acme/project/pulls"]);
    expect(h.toasts).toEqual([errorToast]);
  });

  it("disables the button while resolving and ignores repeated presses", async () => {
    const pending = createDeferred<ProcessResult>();
    const h = mount({ runAsync: () => pending.promise });
    const initial = h.render();
    expect(initial.button?.disabled).toBe(false);

    press(initial.button);
    expect(h.processCalls).toHaveLength(1);
    expect(h.fires()).toBe(1);

    const busy = h.render();
    expect(busy.button).toMatchObject({ disabled: true, help: "Opening…" });
    expect(busy.memo?.key).toBe(initial.memo?.key);
    expect(busy.memo?.version).not.toBe(initial.memo?.version);

    press(busy.button);
    expect(h.processCalls).toHaveLength(1);

    pending.resolve({ ok: true, stdout: "https://github.com/acme/project" });
    await flushMicrotasks();
    expect(h.fires()).toBe(2);
    expect(h.openedUrls).toEqual(["https://github.com/acme/project/pulls"]);

    const settled = h.render();
    expect(settled.button?.disabled).toBe(false);
    expect(settled.button?.help).toBe("Open pull requests");
  });

  it("suppresses late errors and signal updates after disposal", async () => {
    const pending = createDeferred<ProcessResult>();
    const h = mount({ runAsync: () => pending.promise });
    press(h.render().button);
    expect(h.fires()).toBe(1);

    h.dispose();
    pending.reject(new Error("late failure"));
    await flushMicrotasks();

    expect(h.openedUrls).toEqual([]);
    expect(h.toasts).toEqual([]);
    expect(h.fires()).toBe(1);
  });
});
