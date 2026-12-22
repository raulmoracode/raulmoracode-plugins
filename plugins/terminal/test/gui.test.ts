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

function mount(options: { runAsync: RunAsync }) {
  const processCalls: ProcessCall[] = [];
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
    throw new Error("terminal slot was not registered");
  }
  const registeredSlot = slot;

  return {
    slot: registeredSlot,
    processCalls,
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
  title: "Terminal",
  description:
    "Terminal: could not open the session folder. Check that iTerm2 or Terminal is available.",
  variant: "error",
};

describe("terminal gui", () => {
  it("registers the terminal slot and renders a stable memoized button", () => {
    const h = mount({ runAsync: async () => ({ ok: true, stdout: "" }) });

    expect(h.slot).toMatchObject({ id: "terminal", at: "session.panel.end", order: 20 });
    expect(h.render({ sessionId: "session-1" }).node).toBeNull();
    expect(h.render({ sessionId: "session-1", directory: null }).node).toBeNull();
    expect(h.render({ sessionId: "session-1", directory: "" }).node).toBeNull();
    expect(h.render({ sessionId: "", directory: "/repo" }).node).toBeNull();

    const first = h.render();
    expect(first.button).toMatchObject({
      icon: "terminal",
      label: "Open in Terminal",
      help: "Open in Terminal",
      variant: "ghost",
      size: "small",
      disabled: false,
    });
    expect(first.memo?.key).toBe("terminal-button");
    expect(h.render().memo).toEqual(first.memo);

    const other = h.render({ sessionId: "session-1", directory: "/other" });
    expect(other.memo?.key).toBe("terminal-button");
    expect(other.memo?.version).not.toBe(first.memo?.version);
  });

  it("launches iTerm2 with the branch-aware AppleScript on press", async () => {
    const h = mount({ runAsync: async () => ({ ok: true, stdout: "" }) });
    press(h.render().button);
    await flushMicrotasks();

    expect(h.processCalls).toHaveLength(1);
    const call = h.processCalls[0];
    expect(call?.program).toBe("osascript");
    expect(call?.args?.[0]).toBe("-e");
    expect(call?.args?.[1]).toContain("user.RAULMORACODE_BRANCH");
    expect(call?.args?.[2]).toBe("/repo");
    expect(call?.cwd).toBeUndefined();
    expect(call?.timeout).toBeGreaterThan(0);
    expect(call?.timeout).toBeLessThanOrEqual(10);
    expect(h.toasts).toEqual([]);
  });

  it("falls back to macOS Terminal when osascript returns non-ok", async () => {
    const h = mount({
      runAsync: async (call) => ({ ok: call.program === "open", stdout: "" }),
    });
    press(h.render().button);
    await flushMicrotasks();

    expect(h.processCalls.map((call) => call.program)).toEqual(["osascript", "open"]);
    expect(h.processCalls[1]?.args).toEqual(["-a", "Terminal", "/repo"]);
    expect(h.toasts).toEqual([]);
  });

  it("does not fall back and shows a generic error toast when osascript rejects", async () => {
    const h = mount({
      runAsync: async () => {
        throw new Error("raw failure /secret");
      },
    });
    press(h.render().button);
    await flushMicrotasks();

    expect(h.processCalls.map((call) => call.program)).toEqual(["osascript"]);
    expect(h.toasts).toEqual([errorToast]);
  });

  it("shows a generic error toast when both launch attempts fail", async () => {
    const h = mount({ runAsync: async () => ({ ok: false, stdout: "" }) });
    press(h.render().button);
    await flushMicrotasks();

    expect(h.processCalls.map((call) => call.program)).toEqual(["osascript", "open"]);
    expect(h.toasts).toEqual([errorToast]);
  });

  it("disables the button while launching and ignores repeated presses", async () => {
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

    pending.resolve({ ok: true, stdout: "" });
    await flushMicrotasks();
    expect(h.fires()).toBe(2);

    const settled = h.render();
    expect(settled.button?.disabled).toBe(false);
    expect(settled.button?.help).toBe("Open in Terminal");
  });

  it("suppresses late errors and signal updates after disposal", async () => {
    const pending = createDeferred<ProcessResult>();
    const h = mount({ runAsync: () => pending.promise });
    press(h.render().button);
    expect(h.fires()).toBe(1);

    h.dispose();
    pending.reject(new Error("late failure"));
    await flushMicrotasks();

    expect(h.toasts).toEqual([]);
    expect(h.fires()).toBe(1);
  });
});
