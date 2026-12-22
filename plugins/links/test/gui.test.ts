import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LINKS, formatError } from "../src/logic";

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
    iconButton: (props: unknown) => ({ kind: "iconButton", props }),
  },
}));

await import("../gui/init");

interface MockNode {
  readonly kind: string;
  readonly props?: Record<string, unknown>;
  readonly children?: readonly MockNode[];
}

interface ToastCall {
  readonly title: string;
  readonly description: string;
  readonly variant?: string;
}

async function flushMicrotasks(turns = 5) {
  for (let index = 0; index < turns; index++) {
    await Promise.resolve();
  }
}

function mount(
  options: Record<string, unknown>,
  openExternal: (url: string) => void | Promise<void>,
) {
  const toasts: ToastCall[] = [];
  let slot: GuiSlotOptions | undefined;
  const pressedUrls: string[] = [];
  let disposeHandler: (() => void) | undefined;
  const ctx = {
    options,
    GetService: (name: string) => {
      if (name === "System") {
        return {
          OpenExternal: (url: string) => {
            pressedUrls.push(url);
            return openExternal(url);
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
  return {
    toasts,
    slot,
    pressedUrls,
    dispose: () => {
      if (!disposeHandler) {
        throw new Error("Disposing handler was not registered");
      }
      disposeHandler();
    },
  };
}

function collectButtons(node: MockNode, buttons: MockNode[] = []): MockNode[] {
  if (node.kind === "iconButton") {
    buttons.push(node);
  }
  for (const child of node.children ?? []) {
    collectButtons(child, buttons);
  }
  return buttons;
}

function renderButtons(slot: GuiSlotOptions): MockNode[] {
  const view = {
    Memo: (_key: string, _version: string, render: () => GuiNode) => render(),
  } as unknown as GuiView;
  const rendered = slot.render(view, { sessionId: "session-1" }) as unknown as MockNode | null;
  return rendered ? collectButtons(rendered) : [];
}

describe("links gui", () => {
  it("shows a warning toast summarizing invalid options", () => {
    const { toasts, slot } = mount(
      {
        links: [
          null,
          { label: "", url: "https://example.com/no-label" },
          { label: "Bad URL", url: "javascript:alert(1)" },
          { label: "Docs", url: "https://example.com/docs" },
          { label: "Docs again", url: "https://example.com/docs" },
        ],
      },
      () => {},
    );

    expect(slot).toBeDefined();
    expect(toasts).toEqual([
      {
        title: "Links",
        description:
          "links entry #1 is invalid: expected an object. links entry #2 is invalid: label must be 1-60 characters. links entry #3 is invalid: url must be an absolute http(s) URL without credentials. (+1 more)",
        variant: "warning",
      },
    ]);
  });

  it("shows the error toast when OpenExternal rejects", async () => {
    let rejectOpen: ((error: unknown) => void) | undefined;
    const { toasts, slot, pressedUrls } = mount(
      {},
      () =>
        new Promise<void>((_, reject) => {
          rejectOpen = reject;
        }),
    );
    expect(slot).toBeDefined();
    if (!slot) {
      throw new Error("links slot was not registered");
    }
    const buttons = renderButtons(slot);
    expect(buttons).toHaveLength(DEFAULT_LINKS.length);
    const onPress = buttons[0]?.props?.onPress;
    expect(typeof onPress).toBe("function");
    (onPress as () => void)();
    expect(pressedUrls).toEqual([DEFAULT_LINKS[0].url]);
    expect(toasts).toEqual([]);

    rejectOpen?.(new Error("raw failure /secret"));
    await flushMicrotasks();

    expect(toasts).toEqual([
      {
        title: "Links",
        description: formatError(new Error("raw failure /secret")),
        variant: "error",
      },
    ]);
  });

  it("does not show an error toast when OpenExternal rejects after disposal", async () => {
    let rejectOpen: ((error: unknown) => void) | undefined;
    const { toasts, slot, dispose } = mount(
      {},
      () =>
        new Promise<void>((_, reject) => {
          rejectOpen = reject;
        }),
    );
    expect(slot).toBeDefined();
    if (!slot) {
      throw new Error("links slot was not registered");
    }
    const buttons = renderButtons(slot);
    const onPress = buttons[0]?.props?.onPress;
    expect(typeof onPress).toBe("function");
    (onPress as () => void)();

    dispose();
    rejectOpen?.(new Error("raw failure /secret"));
    await flushMicrotasks();

    expect(toasts).toEqual([]);
  });

  it("shows the error toast when OpenExternal throws synchronously", async () => {
    const error = new Error("raw failure /secret");
    const { toasts, slot } = mount({}, () => {
      throw error;
    });
    expect(slot).toBeDefined();
    if (!slot) {
      throw new Error("links slot was not registered");
    }
    const buttons = renderButtons(slot);
    const onPress = buttons[0]?.props?.onPress;
    expect(typeof onPress).toBe("function");
    (onPress as () => void)();
    await flushMicrotasks();

    expect(toasts).toEqual([
      {
        title: "Links",
        description: formatError(error),
        variant: "error",
      },
    ]);
  });

  it("renders no buttons when links is an explicit empty array", () => {
    const { toasts, slot } = mount({ links: [] }, () => {});
    expect(slot).toBeDefined();
    if (!slot) {
      throw new Error("links slot was not registered");
    }

    expect(renderButtons(slot)).toEqual([]);
    expect(toasts).toEqual([]);
  });
});
