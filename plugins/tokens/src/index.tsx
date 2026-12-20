/** @jsxImportSource @opentui/solid */

import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { createEffect, createMemo, For, Show } from "solid-js";
import {
  aggregateUsage,
  formatInt,
  formatModelTotals,
  formatMoney,
  isWithinProject,
  projectRootFrom,
  shortModelLabel,
  type UsageMessage,
  viewStorageKey,
} from "./logic";

const MAX_MODEL_ROWS = 10;

interface MessageLike extends UsageMessage {
  type?: unknown;
}

function View(props: { sessionID: string }) {
  const context = usePlugin();
  const [view, setView] = context.storage.store(viewStorageKey(props.sessionID), {
    initial: { open: false },
  });
  const open = () => view.open === true;
  const theme = () => context.theme;

  createEffect(() => {
    void context.data.session.message.sync(props.sessionID);
  });

  const messages = createMemo(() =>
    (context.data.session.message.list(props.sessionID) as unknown as MessageLike[]).filter(
      (message) => message.type === "assistant",
    ),
  );

  const session = createMemo(() => context.data.session.get(props.sessionID));

  const data = createMemo(() => aggregateUsage(messages(), session()));

  const show = createMemo(() => data().totalTokens > 0 || data().hasCost);
  const canExpand = createMemo(() => data().perModel.length > 0);
  const toggle = () => {
    if (!canExpand()) {
      return;
    }
    setView((draft) => {
      draft.open = !draft.open;
    }).catch((error) => console.error("Failed to persist tokens sidebar state", error));
  };

  return (
    <Show when={show()}>
      <box>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: the sidebar header is a click target in the TUI */}
        <box
          flexDirection="row"
          gap={1}
          focusable={canExpand()}
          onMouseDown={toggle}
          onKeyDown={(key) => {
            if (key.name === "return" || key.name === "enter" || key.name === "space") {
              key.preventDefault();
              toggle();
            }
          }}
        >
          <Show when={canExpand()}>
            <text selectable={false} fg={theme().text.base}>
              {open() ? "▼" : "▶"}
            </text>
          </Show>
          <text selectable={false} fg={theme().text.base}>
            <b>Session Tokens</b>
          </text>
          <text selectable={false} fg={theme().text.muted}>
            {formatInt(data().totalTokens)}
          </text>
          <Show when={data().hasCost}>
            <text selectable={false} fg={theme().text.muted}>
              {" "}
              ({formatMoney(data().totalCost)})
            </text>
          </Show>
        </box>

        <Show when={canExpand() && open()}>
          <For each={data().perModel.slice(0, MAX_MODEL_ROWS)}>
            {(row) => (
              <box flexDirection="row">
                <text selectable={false} fg={theme().text.muted}>
                  {shortModelLabel(row.model)}
                </text>
                <box flexGrow={1} />
                <text selectable={false} fg={theme().text.muted}>
                  {formatModelTotals(row.tokens, row.cost, data().hasPerModelCost)}
                </text>
              </box>
            )}
          </For>
          <Show when={data().perModel.length > MAX_MODEL_ROWS}>
            <text selectable={false} fg={theme().text.muted}>
              +{data().perModel.length - MAX_MODEL_ROWS} more
            </text>
          </Show>
        </Show>
      </box>
    </Show>
  );
}

export default Plugin.define({
  id: "raulmoracode.tokens",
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
