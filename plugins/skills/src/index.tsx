/** @jsxImportSource @opentui/solid */

import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { TextAttributes } from "@opentui/core";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import {
  addSkill,
  emptyState,
  hiddenSkills,
  isRecord,
  isWithinProject,
  parseIgnore,
  parseSkill,
  projectRootFrom,
  type SkillRef,
  type SkillsState,
  seedFromMessages,
  visibleSkills,
} from "./logic";

interface SessionStore {
  readonly state: () => SkillsState;
  readonly set: (next: SkillsState) => void;
  readonly peek: () => SkillsState;
}

const sessions = new Map<string, SessionStore>();

function sessionStore(sessionID: string): SessionStore {
  const existing = sessions.get(sessionID);
  if (existing) {
    return existing;
  }

  let current = emptyState();
  const [state, setState] = createSignal<SkillsState>(current);
  const store: SessionStore = {
    state,
    set(next) {
      current = next;
      setState(next);
    },
    peek() {
      return current;
    },
  };

  sessions.set(sessionID, store);
  return store;
}

function updateSession(sessionID: string, reduce: (state: SkillsState) => SkillsState): void {
  const store = sessionStore(sessionID);
  const before = store.peek();
  const next = reduce(before);
  if (next !== before) {
    store.set(next);
  }
}

function readActivation(data: unknown): { sessionID: string; skill: SkillRef } | undefined {
  if (!isRecord(data) || typeof data.sessionID !== "string") {
    return undefined;
  }

  const skill = parseSkill(data);
  if (!skill) {
    return undefined;
  }

  return { sessionID: data.sessionID, skill };
}

function View(props: { sessionID: string; ignore: readonly string[] }) {
  const context = usePlugin();
  const store = createMemo(() => sessionStore(props.sessionID));
  const running = () => context.data.session.status(props.sessionID) === "running";
  const visible = createMemo(() => visibleSkills(store().state(), props.ignore, running()));
  const theme = () => context.theme;

  createEffect(() => {
    void context.data.session.message.sync(props.sessionID);
  });

  createEffect(() => {
    const sessionID = props.sessionID;
    const messages: unknown = context.data.session.message.list(sessionID);
    const target = sessionStore(sessionID);
    const next = seedFromMessages(target.peek(), messages);
    if (next !== target.peek()) {
      target.set(next);
    }
  });

  return (
    <Show when={visible().length > 0}>
      <box>
        <text fg={theme().text.base} attributes={TextAttributes.BOLD}>
          Skills
        </text>
        <For each={visible()}>{(skill) => <text fg={theme().text.muted}>{skill.name}</text>}</For>
      </box>
    </Show>
  );
}

export default Plugin.define({
  id: "raulmoracode.skills",
  setup(context) {
    const options: unknown = context.options;
    const optionRecord = isRecord(options) ? options : {};
    const ignore = hiddenSkills(
      parseIgnore(optionRecord.ignore),
      optionRecord.showOrchestrator === true,
    );
    const projectDirectory = projectRootFrom(import.meta.url);

    const offActivated = context.data.on("session.skill.activated", (event) => {
      const activation = readActivation(event.data);
      if (!activation) {
        return;
      }
      updateSession(activation.sessionID, (state) => addSkill(state, activation.skill));
    });

    const offStarted = context.data.on("session.execution.started", (event) => {
      const data: unknown = event.data;
      if (!isRecord(data) || typeof data.sessionID !== "string") {
        return;
      }
      updateSession(data.sessionID, () => emptyState());
    });

    const offSucceeded = context.data.on("session.execution.succeeded", (event) => {
      const data: unknown = event.data;
      if (!isRecord(data) || typeof data.sessionID !== "string") {
        return;
      }
      void context.data.session.message.sync(data.sessionID).catch(() => {});
    });

    context.ui.slot({
      append: "sidebar.content",
      render: (input) => {
        const directory = context.data.session.get(input.sessionID)?.location.directory;
        if (!isWithinProject(directory, projectDirectory)) {
          return null;
        }
        return <View sessionID={input.sessionID} ignore={ignore} />;
      },
    });

    return () => {
      offActivated();
      offStarted();
      offSucceeded();
      sessions.clear();
    };
  },
});
