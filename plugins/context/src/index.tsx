/** @jsxImportSource @opentui/solid */

import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { TextAttributes } from "@opentui/core";
import { createEffect, createMemo } from "solid-js";
import {
  buildBar,
  contextPercent,
  formatInt,
  formatMoney,
  isWithinProject,
  messageTokenCount,
  outputTokens,
  projectRootFrom,
  safeNumber,
} from "./logic";

interface ModelLike {
  providerID?: string;
  id?: string;
  modelID?: string;
  limit?: { context?: unknown };
}

interface MessageLike {
  type?: string;
  cost?: unknown;
  tokens?: unknown;
  model?: { providerID?: string; id?: string };
}

function View(props: { sessionID: string }) {
  const context = usePlugin();
  const session = createMemo(() => context.data.session.get(props.sessionID));
  const location = createMemo(() => {
    const directory = session()?.location.directory;
    return directory ? { directory } : (context.location ?? context.data.location.default());
  });

  createEffect(() => {
    void context.data.session.message.sync(props.sessionID);
  });
  createEffect(() => {
    void context.data.location.model.sync(location());
  });

  const messages = createMemo(
    () => context.data.session.message.list(props.sessionID) as unknown as MessageLike[],
  );

  const sessionCost = createMemo(() => {
    const fromSession = safeNumber(session()?.cost);
    if (fromSession > 0) {
      return fromSession;
    }

    return messages()
      .filter((message) => message.type === "assistant")
      .reduce((sum, message) => sum + safeNumber(message.cost), 0);
  });

  const usage = createMemo(() => {
    const lastAssistant = messages().findLast(
      (message) => message.type === "assistant" && outputTokens(message.tokens) > 0,
    );

    if (!lastAssistant) {
      return { tokens: 0, contextWindow: 0, percent: 0 };
    }

    const tokens = messageTokenCount(lastAssistant.tokens);
    const providerID = lastAssistant.model?.providerID;
    const modelID = lastAssistant.model?.id;
    const models = (context.data.location.model.list(location()) ?? []) as unknown as ModelLike[];
    const model = models.find(
      (item) => item.providerID === providerID && (item.id === modelID || item.modelID === modelID),
    );
    const contextWindow = safeNumber(model?.limit?.context);

    return {
      tokens,
      contextWindow,
      percent: contextPercent(tokens, contextWindow),
    };
  });

  const detailLine = createMemo(() => {
    const state = usage();
    const limit = state.contextWindow > 0 ? formatInt(state.contextWindow) : "--";
    return `${formatInt(state.tokens)} / ${limit} / ${formatMoney(sessionCost())}`;
  });

  const theme = () => context.theme;

  const progress = createMemo(() => {
    const percent = usage().percent;
    const bar = buildBar(percent);
    const color =
      percent >= 90
        ? theme().text.feedback.error.base
        : percent >= 70
          ? theme().text.feedback.warning.base
          : theme().hue.accent[200];

    return { bar: bar.bar, color, percent: bar.clamped };
  });

  return (
    <box>
      <text fg={theme().text.base} attributes={TextAttributes.BOLD}>
        Context
      </text>
      <box flexDirection="row" gap={1}>
        <text fg={progress().color}>{progress().bar}</text>
        <text fg={progress().color}> {progress().percent}%</text>
      </box>
      <text fg={theme().text.muted}>{detailLine()}</text>
    </box>
  );
}

export default Plugin.define({
  id: "raulmoracode.context",
  setup(context) {
    const projectDirectory =
      projectRootFrom(import.meta.url) ??
      context.location?.directory ??
      context.data.location.default().directory;

    context.ui.slot({
      append: "sidebar.content",
      render: (input) => {
        const directory = context.data.session.get(input.sessionID)?.location.directory;
        if (!isWithinProject(directory, projectDirectory)) {
          return null;
        }
        return <View sessionID={input.sessionID} />;
      },
    });
  },
});
