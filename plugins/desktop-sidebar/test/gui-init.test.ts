import { afterEach, describe, expect, it, vi } from "vitest";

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
    row: (props: unknown, children: unknown) => ({ kind: "row", props, children }),
    col: (props: unknown, children: unknown) => ({ kind: "col", props, children }),
    frame: (props: unknown, children: unknown) => ({ kind: "frame", props, children }),
    text: (text: string, props: unknown) => ({ kind: "text", text, props }),
    icon: (name: string, props: unknown) => ({ kind: "icon", name, props }),
    divider: (props: unknown) => ({ kind: "divider", props }),
    badge: (props: unknown) => ({ kind: "badge", props }),
    button: (props: unknown) => ({ kind: "button", props }),
    iconButton: (props: unknown) => ({ kind: "iconButton", props }),
    progressBar: (props: unknown) => ({ kind: "progressBar", props }),
  },
}));

await import("../gui/init");

interface MockNode {
  readonly kind: string;
  readonly props?: Record<string, unknown>;
  readonly text?: string;
  readonly children?: readonly MockNode[];
}

interface ToastCall {
  readonly title: string;
  readonly description: string;
  readonly variant?: string;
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

interface ResourceCall {
  readonly path: string;
  readonly version: unknown;
  readonly options: unknown;
}

interface Subscription {
  readonly name: string;
  readonly options: unknown;
  readonly handler: (event: unknown) => void;
  disconnected: boolean;
}

interface FakeTimerHandle {
  readonly id: number;
  readonly seconds: number;
  readonly callback: () => void;
  cancelled: boolean;
  fired: boolean;
}

function createFakeTask() {
  const handles: FakeTimerHandle[] = [];
  let nextId = 1;

  return {
    handles,
    spawn: () => {},
    delay: (seconds: number, callback: () => void) => {
      const handle: FakeTimerHandle = {
        id: nextId++,
        seconds,
        callback,
        cancelled: false,
        fired: false,
      };
      handles.push(handle);
      return handle as unknown as GuiTaskHandle;
    },
    cancel: (raw: GuiTaskHandle) => {
      const handle = raw as unknown as FakeTimerHandle;
      if (!handle.cancelled) {
        handle.cancelled = true;
      }
    },
    active: () => handles.filter((handle) => !handle.cancelled && !handle.fired),
    run: (seconds: number) => {
      const handle = handles.find(
        (item) => !item.cancelled && !item.fired && item.seconds === seconds,
      );
      if (!handle) {
        throw new Error(`No pending timer for ${seconds}s`);
      }
      handle.fired = true;
      handle.callback();
      return handle;
    },
  };
}

function makeSession(overrides: Partial<GuiSession> = {}): GuiSession {
  return {
    id: "session-1",
    directory: "/repo",
    version: 1,
    messagesVersion: 2,
    serverId: "server-1",
    usage: { input: 1000, output: 500 },
    cost: 0.25,
    providerId: "provider-1",
    modelId: "model-1",
    usageProviderId: null,
    usageModelId: null,
    ...overrides,
  };
}

async function flushMicrotasks(turns = 50) {
  for (let index = 0; index < turns; index++) {
    await Promise.resolve();
  }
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

function mount(
  config: {
    options?: Record<string, unknown>;
    runAsync?: (call: ProcessCall) => Promise<ProcessResult>;
  } = {},
) {
  const runAsync = config.runAsync ?? (async () => ({ ok: false, stdout: "" }));
  const toasts: ToastCall[] = [];
  const processCalls: ProcessCall[] = [];
  const resourceCalls: ResourceCall[] = [];
  const encoded: string[] = [];
  const modelsGetCalls: Array<{ readonly providerId: string; readonly modelId: string }> = [];
  const openExternalCalls: string[] = [];
  const openPanelCalls: Array<{ readonly panelId: string; readonly options: unknown }> = [];
  const panelStateCalls: Array<{ readonly panelId: string; readonly sessionId: string }> = [];
  const subscriptions: Subscription[] = [];
  const fakeTask = createFakeTask();
  const state = {
    routed: null as GuiSession | null,
    sessions: new Map<string, GuiSession>(),
    openRegions: new Set<string>(),
    panelState: null as string | null | undefined,
  };
  let panel: GuiPanelOptions | undefined;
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
    options: config.options,
    GetService: (name: string) => {
      if (name === "Sessions") {
        return {
          Routed: () => state.routed,
          Get: (sessionId: string) => state.sessions.get(sessionId) ?? null,
        };
      }
      if (name === "Server") {
        return {
          OnEvent: (eventName: string, options?: unknown) => ({
            Connect: (handler: (event: unknown) => void) => {
              const entry: Subscription = {
                name: eventName,
                options,
                handler,
                disconnected: false,
              };
              subscriptions.push(entry);
              return {
                Disconnect: () => {
                  entry.disconnected = true;
                },
              };
            },
          }),
          EncodeUri: (value: string) => {
            encoded.push(value);
            return encodeURIComponent(value);
          },
          Resource: (path: string, resourceVersion: unknown, options?: unknown) => {
            resourceCalls.push({ path, version: resourceVersion, options });
            const data = path.includes("/message")
              ? []
              : { cost: 1.5, tokens: { input: 1000, output: 500 } };
            return { json: { data } };
          },
        };
      }
      if (name === "Models") {
        return {
          Get: (providerId: string, modelId: string) => {
            modelsGetCalls.push({ providerId, modelId });
            return { contextLimit: 200000 };
          },
        };
      }
      if (name === "Process") {
        return {
          RunAsync: (call: ProcessCall) => {
            processCalls.push(call);
            return runAsync(call);
          },
        };
      }
      if (name === "Layout") {
        return {
          RegionOpen: (sessionId: string) => state.openRegions.has(sessionId),
          PanelState: (panelId: string, sessionId: string) => {
            panelStateCalls.push({ panelId, sessionId });
            return state.panelState;
          },
          OpenPanel: (panelId: string, options: { sessionId: string }) => {
            openPanelCalls.push({ panelId, options });
          },
        };
      }
      if (name === "System") {
        return {
          OpenExternal: (url: string) => {
            openExternalCalls.push(url);
            return undefined;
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
    AddSlot: () => {},
    AddPanel: (value: GuiPanelOptions) => {
      panel = value;
    },
    Disposing: {
      Connect: (handler: () => void) => {
        disposeHandler = handler;
      },
    },
  } as unknown as GuiWindowContext;

  vi.stubGlobal("task", fakeTask);
  if (!harness.setup) {
    throw new Error("gui setup was not registered");
  }
  harness.setup(ctx);
  if (!panel) {
    throw new Error("sidebar panel was not registered");
  }
  const registeredPanel = panel;

  return {
    panel: registeredPanel,
    toasts,
    processCalls,
    resourceCalls,
    encoded,
    modelsGetCalls,
    openExternalCalls,
    openPanelCalls,
    panelStateCalls,
    subscriptions,
    fakeTask,
    fires: () => fires,
    clearProcessCalls: () => {
      processCalls.length = 0;
    },
    setRouted: (session: GuiSession | null) => {
      state.routed = session;
    },
    setSession: (session: GuiSession) => {
      state.sessions.set(session.id, session);
    },
    setRegionOpen: (sessionId: string, open: boolean) => {
      if (open) {
        state.openRegions.add(sessionId);
      } else {
        state.openRegions.delete(sessionId);
      }
    },
    setPanelState: (value: string | null | undefined) => {
      state.panelState = value;
    },
    emit: (name: string, event: unknown) => {
      for (const subscription of [...subscriptions]) {
        if (subscription.name === name && !subscription.disconnected) {
          subscription.handler(event);
        }
      }
    },
    dispose: () => {
      if (!disposeHandler) {
        throw new Error("Disposing handler was not registered");
      }
      disposeHandler();
    },
    render: (props: GuiRenderProps) => {
      const memoCalls: Array<{ readonly key: string; readonly version: string }> = [];
      const view = {
        Memo: (key: string, keyVersion: string, render: () => GuiNode) => {
          memoCalls.push({ key, version: keyVersion });
          return render();
        },
      } as unknown as GuiView;
      const node = registeredPanel.render(view, props) as unknown as MockNode | null;
      return { node, memo: memoCalls[0] };
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("desktop-sidebar gui init", () => {
  it("registers the main sidebar panel metadata", () => {
    const h = mount();
    expect(h.panel).toMatchObject({
      id: "main",
      title: "Sidebar",
      order: 10,
      first: true,
      launcher: false,
    });
  });

  it("shows a warning toast summarizing invalid ignore and showOrchestrator options", () => {
    const h = mount({
      options: {
        ignore: [null, "", "kept", 42],
        showOrchestrator: "yes",
      },
    });

    expect(h.toasts).toEqual([
      {
        title: "Sidebar",
        description:
          "ignore entry #1 is invalid: expected a non-empty string. ignore entry #2 is invalid: expected a non-empty string. ignore entry #4 is invalid: expected a non-empty string. (+1 more)",
        variant: "warning",
      },
    ]);
  });

  it("renders null when the session is not available", () => {
    const h = mount();
    expect(h.render({ sessionId: "missing", directory: "/repo" }).node).toBeNull();

    const routedOnly = makeSession({ id: "session-1" });
    h.setRouted(routedOnly);
    expect(h.render({ sessionId: "session-1", directory: "/repo" }).node).toBeNull();
  });

  it("renders the sidebar sections and requests the session resources", async () => {
    const h = mount();
    const session = makeSession({
      id: "session-1",
      directory: "/repo",
      version: 3,
      messagesVersion: 7,
      serverId: "server-9",
      providerId: "provider-1",
      modelId: "model-1",
    });
    h.setSession(session);
    h.setRouted(session);

    const { node } = h.render({ sessionId: "session-1", directory: "/repo" });
    expect(node).not.toBeNull();
    if (!node) {
      throw new Error("sidebar panel did not render");
    }

    const texts = collectTexts(node);
    expect(texts).toContain("Context usage");
    expect(texts).toContain("Session Tokens");
    expect(texts).toContain("Skills");
    expect(texts).toContain("GitHub");
    expect(texts).toContain("Pull requests");

    expect(h.encoded.length).toBeGreaterThan(0);
    expect(h.encoded.every((value) => value === "session-1")).toBe(true);
    expect(h.resourceCalls).toEqual([
      {
        path: "/api/session/session-1/message?limit=200&order=desc",
        version: 7,
        options: { server: "server-9" },
      },
      {
        path: "/api/session/session-1",
        version: 3,
        options: { server: "server-9" },
      },
    ]);
    expect(h.modelsGetCalls).toEqual([{ providerId: "provider-1", modelId: "model-1" }]);

    await flushMicrotasks();
  });

  it("opens the panel and reloads known directories on a closed to open transition", async () => {
    const h = mount();
    const session = makeSession({ id: "s1", directory: "/repo" });
    h.setSession(session);
    h.setRouted(session);

    h.emit("vcs.branch.updated", { location: { directory: "/other" } });
    await flushMicrotasks();
    expect(h.processCalls.some((call) => call.cwd === "/other")).toBe(true);
    h.clearProcessCalls();

    h.setPanelState("hidden");
    h.setRegionOpen("s1", true);
    h.fakeTask.run(0.25);
    await flushMicrotasks();
    expect(h.openPanelCalls).toEqual([]);
    expect(h.processCalls).toEqual([]);

    h.setRegionOpen("s1", false);
    h.fakeTask.run(0.25);
    await flushMicrotasks();
    expect(h.openPanelCalls).toEqual([]);
    expect(h.processCalls).toEqual([]);

    h.setRegionOpen("s1", true);
    h.fakeTask.run(0.25);
    await flushMicrotasks();

    expect(h.panelStateCalls).toEqual([{ panelId: "main", sessionId: "s1" }]);
    expect(h.openPanelCalls).toEqual([{ panelId: "main", options: { sessionId: "s1" } }]);

    const branchCalls = h.processCalls.filter(
      (call) =>
        call.program === "git" &&
        call.args?.[0] === "branch" &&
        call.args?.[1] === "--show-current",
    );
    expect(branchCalls.map((call) => call.cwd).sort()).toEqual(["/other", "/repo"]);
  });

  it("does not reload on startup when the region is closed", async () => {
    const h = mount();
    const session = makeSession({ id: "s1", directory: "/repo" });
    h.setSession(session);
    h.setRouted(session);
    h.setRegionOpen("s1", false);

    h.fakeTask.run(0.5);
    await flushMicrotasks();

    expect(h.processCalls).toEqual([]);
  });

  it("reloads on startup when the region is open", async () => {
    const h = mount();
    const session = makeSession({ id: "s1", directory: "/repo" });
    h.setSession(session);
    h.setRouted(session);
    h.setRegionOpen("s1", true);

    h.fakeTask.run(0.5);
    await flushMicrotasks();

    const branchCalls = h.processCalls.filter(
      (call) =>
        call.program === "git" &&
        call.args?.[0] === "branch" &&
        call.args?.[1] === "--show-current",
    );
    expect(branchCalls.map((call) => call.cwd)).toEqual(["/repo"]);
  });

  it("schedules sidebar timers and cancels timers and subscriptions on dispose", () => {
    const h = mount();

    const delays = h.fakeTask.handles.map((handle) => handle.seconds).sort((a, b) => a - b);
    expect(delays).toEqual([0.25, 0.5, 10, 30]);
    expect(h.subscriptions.length).toBeGreaterThan(0);
    for (const subscription of h.subscriptions) {
      expect(subscription.options).toEqual({ allServers: true });
    }
    expect(
      h.subscriptions.some((subscription) => subscription.name === "session.skill.activated"),
    ).toBe(true);
    expect(h.subscriptions.some((subscription) => subscription.name === "vcs.branch.updated")).toBe(
      true,
    );
    expect(h.subscriptions.every((subscription) => !subscription.disconnected)).toBe(true);

    h.dispose();

    expect(h.fakeTask.active()).toEqual([]);
    expect(h.fakeTask.handles.every((handle) => handle.cancelled)).toBe(true);
    expect(h.subscriptions.every((subscription) => subscription.disconnected)).toBe(true);
  });
});
