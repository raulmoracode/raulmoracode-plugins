import { describe, expect, it, vi } from "vitest";

vi.mock("@opencode/ui", () => ({
  default: {
    col: (props: unknown, children: unknown) => ({ kind: "col", props, children }),
    text: (text: string, props: unknown) => ({ kind: "text", text, props }),
  },
}));

const { createSkills } = await import("../gui/skills");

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

type EventHandler = (event: unknown) => void;

function subscribe<Event>(
  signal: GuiEventSignal<Event>,
  handler: (event: Event) => void,
): GuiSignalConnection {
  return signal.Connect(handler);
}

function activation(sessionID: string, skill: string) {
  return { data: { sessionID, name: skill, skill } };
}

function statusEvent(sessionID: string, type: string) {
  return { data: { sessionID, status: { type } } };
}

function createHarness() {
  const handlers = new Map<string, EventHandler[]>();
  const subscriptions: { readonly name: string; readonly options: unknown }[] = [];
  let notifications = 0;
  let disposed = false;
  const Server = {
    OnEvent: (name: string, options?: unknown) => {
      subscriptions.push({ name, options });
      return {
        Connect(handler: EventHandler) {
          const list = handlers.get(name) ?? [];
          list.push(handler);
          handlers.set(name, list);
          return { Disconnect() {} };
        },
      };
    },
  } as unknown as GuiServices["Server"];
  const skills = createSkills({
    Server,
    subscribe,
    isDisposed: () => disposed,
    notify: () => {
      notifications += 1;
    },
    ignore: [],
  });

  function emit(name: string, event: unknown) {
    for (const handler of handlers.get(name) ?? []) {
      handler(event);
    }
  }

  function render(sessionId: string, messages: readonly unknown[], version: number): MockNode {
    return skills.renderSection(sessionId, messages, version) as unknown as MockNode;
  }

  return {
    skills,
    emit,
    render,
    subscriptions,
    notifications: () => notifications,
    dispose() {
      disposed = true;
    },
  };
}

describe("skills sidebar controller", () => {
  it("shows activated skills while active and ignores activations while inactive", () => {
    const harness = createHarness();
    expect(collectTexts(harness.render("s1", [], 1))).toContain("No skills in use.");

    harness.emit("session.skill.activated", activation("s1", "Alpha"));
    expect(collectTexts(harness.render("s1", [], 1))).not.toContain("Alpha");

    harness.emit("session.status", statusEvent("s1", "retry"));
    expect(collectTexts(harness.render("s1", [], 1))).toContain("No skills active in this turn.");
    harness.emit("session.skill.activated", activation("s1", "Alpha"));
    const activeTexts = collectTexts(harness.render("s1", [], 1));
    expect(activeTexts).toContain("Alpha");
    expect(activeTexts).not.toContain("No skills in use.");
    expect(activeTexts).not.toContain("No skills active in this turn.");

    harness.emit("session.skill.activated", activation("s2", "Beta"));
    expect(collectTexts(harness.render("s2", [], 1))).not.toContain("Beta");

    for (const subscription of harness.subscriptions) {
      expect(subscription.options).toEqual({ allServers: true });
    }
    const names = harness.subscriptions.map((subscription) => subscription.name).sort();
    expect(names).toEqual([
      "session.execution.failed",
      "session.execution.interrupted",
      "session.execution.started",
      "session.execution.succeeded",
      "session.idle",
      "session.skill.activated",
      "session.status",
    ]);
  });

  it("clears skills and shows the idle text when a session becomes inactive", () => {
    const inactiveEvents: readonly {
      readonly name: string;
      readonly event: (sessionID: string) => unknown;
    }[] = [
      {
        name: "session.status",
        event: (sessionID) => statusEvent(sessionID, "idle"),
      },
      {
        name: "session.idle",
        event: (sessionID) => ({ data: { sessionID } }),
      },
      {
        name: "session.execution.succeeded",
        event: (sessionID) => ({ data: { sessionID } }),
      },
      {
        name: "session.execution.failed",
        event: (sessionID) => ({ data: { sessionID } }),
      },
      {
        name: "session.execution.interrupted",
        event: (sessionID) => ({ data: { sessionID } }),
      },
    ];

    inactiveEvents.forEach(({ name, event }, index) => {
      const harness = createHarness();
      const sessionID = `s${index}`;
      harness.emit("session.status", statusEvent(sessionID, "busy"));
      harness.emit("session.skill.activated", activation(sessionID, "Alpha"));
      expect(collectTexts(harness.render(sessionID, [], 1))).toContain("Alpha");

      const before = harness.notifications();
      harness.emit(name, event(sessionID));
      expect(harness.notifications()).toBeGreaterThan(before);

      const texts = collectTexts(harness.render(sessionID, [], 1));
      expect(texts).toContain("No skills in use.");
      expect(texts).not.toContain("Alpha");
    });
  });

  it("ignores malformed lifecycle and activation events", () => {
    const harness = createHarness();
    harness.emit("session.status", statusEvent("s1", "busy"));
    harness.emit("session.skill.activated", activation("s1", "Alpha"));
    const before = harness.notifications();

    const malformed = [
      undefined,
      null,
      {},
      { data: null },
      { data: {} },
      { data: { sessionID: 42 } },
      { data: { sessionID: "" } },
      { data: { sessionID: "  " } },
    ];
    const names = [
      "session.status",
      "session.idle",
      "session.execution.started",
      "session.execution.succeeded",
      "session.execution.failed",
      "session.execution.interrupted",
      "session.skill.activated",
    ];
    for (const name of names) {
      for (const event of malformed) {
        expect(() => harness.emit(name, event)).not.toThrow();
      }
    }

    const malformedStatus = [
      { data: { sessionID: "s1" } },
      { data: { sessionID: "s1", status: null } },
      { data: { sessionID: "s1", status: {} } },
      { data: { sessionID: "s1", status: { type: "unknown" } } },
      { data: { sessionID: "s1", status: "idle" } },
    ];
    for (const event of malformedStatus) {
      expect(() => harness.emit("session.status", event)).not.toThrow();
    }
    for (const event of [
      { data: { sessionID: "s1" } },
      { data: { sessionID: "s1", name: "  " } },
    ]) {
      expect(() => harness.emit("session.skill.activated", event)).not.toThrow();
    }

    expect(harness.notifications()).toBe(before);
    expect(collectTexts(harness.render("s1", [], 1))).toContain("Alpha");
  });

  it("blocks stale message seeding until messagesVersion changes after a new execution starts", () => {
    const harness = createHarness();
    const oldMessages = [{ id: "u1", type: "user", skills: [{ id: "old", name: "OldSkill" }] }];
    const newMessages = [{ id: "u2", type: "user", skills: [{ id: "new", name: "NewSkill" }] }];

    harness.emit("session.status", statusEvent("s1", "busy"));
    expect(collectTexts(harness.render("s1", oldMessages, 5))).toContain("OldSkill");

    harness.emit("session.execution.started", { data: { sessionID: "s1" } });
    const blocked = collectTexts(harness.render("s1", oldMessages, 5));
    expect(blocked).toContain("No skills active in this turn.");
    expect(blocked).not.toContain("OldSkill");

    const seeded = collectTexts(harness.render("s1", newMessages, 6));
    expect(seeded).toContain("NewSkill");
    expect(seeded).not.toContain("OldSkill");
  });

  it("blocks stale seeding when execution start is the first event for a session", () => {
    const harness = createHarness();
    const oldMessages = [{ id: "u1", type: "user", skills: [{ id: "old", name: "OldSkill" }] }];
    const newMessages = [{ id: "u2", type: "user", skills: [{ id: "new", name: "NewSkill" }] }];

    harness.emit("session.execution.started", { data: { sessionID: "s1" } });
    const blockedFirst = collectTexts(harness.render("s1", oldMessages, 5));
    expect(blockedFirst).toContain("No skills active in this turn.");
    expect(blockedFirst).not.toContain("OldSkill");

    const blockedAgain = collectTexts(harness.render("s1", oldMessages, 5));
    expect(blockedAgain).toContain("No skills active in this turn.");
    expect(blockedAgain).not.toContain("OldSkill");

    const seeded = collectTexts(harness.render("s1", newMessages, 6));
    expect(seeded).toContain("NewSkill");
    expect(seeded).not.toContain("OldSkill");
  });

  it("sweeps inactive session state and disposes safely", () => {
    const harness = createHarness();
    harness.emit("session.status", statusEvent("s1", "busy"));
    harness.emit("session.skill.activated", activation("s1", "Alpha"));
    harness.render("s1", [], 1);
    expect(harness.skills.sweep()).toBe(false);

    harness.emit("session.idle", { data: { sessionID: "s1" } });
    expect(harness.skills.sweep()).toBe(true);
    expect(harness.skills.sweep()).toBe(false);
    expect(collectTexts(harness.render("s1", [], 1))).toContain("No skills in use.");

    harness.emit("session.status", statusEvent("s2", "busy"));
    harness.emit("session.execution.succeeded", { data: { sessionID: "s2" } });
    harness.dispose();
    expect(harness.skills.sweep()).toBe(false);
    const before = harness.notifications();
    harness.emit("session.status", statusEvent("s3", "busy"));
    expect(harness.notifications()).toBe(before);
  });
});
