/** @jsxImportSource @opentui/solid */

import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { TextAttributes } from "@opentui/core";
import { createEffect, createMemo } from "solid-js";
import {
  buildBar,
  contextTone,
  formatInt,
  formatMoney,
  isWithinProject,
  projectRootFrom,
  selectContextUsage,
  selectSessionCost,
} from "./logic";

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

  const messages = createMemo(() => context.data.session.message.list(props.sessionID));

  const sessionCost = createMemo(() => selectSessionCost(session(), messages()));

  const usage = createMemo(() =>
    selectContextUsage(messages(), context.data.location.model.list(location()) ?? []),
  );

  const detailLine = createMemo(() => {
    const state = usage();
    const limit = state.contextWindow > 0 ? formatInt(state.contextWindow) : "--";
    return `${formatInt(state.tokens)} / ${limit} / ${formatMoney(sessionCost())}`;
  });

  const theme = () => context.theme;

  const progress = createMemo(() => {
    const percent = usage().percent;
    const bar = buildBar(percent);
    const tone = contextTone(percent);
    const color =
      tone === "error"
        ? theme().text.feedback.error.base
        : tone === "warning"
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
    const projectDirectory = projectRootFrom(import.meta.url);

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
