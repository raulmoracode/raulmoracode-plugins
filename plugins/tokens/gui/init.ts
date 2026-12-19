import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  aggregateUsage,
  formatInt,
  formatModelTotals,
  formatMoney,
  messageTokens,
  sessionUsageTokens,
  shortModelLabel,
} from "../src/logic.ts";

const MAX_MODEL_ROWS = 10;

export default plugin.defineWindow((ctx) => {
  const Sessions = ctx.GetService("Sessions");
  const Server = ctx.GetService("Server");

  function usageFor(sessionId, session) {
    const encoded = Server.EncodeUri(sessionId);
    const sessionResource = Server.Resource(`/api/session/${encoded}`, session.version, {
      server: session.serverId,
    });
    const messageResource = Server.Resource(
      `/api/session/${encoded}/message?limit=200`,
      session.messagesVersion,
      { server: session.serverId },
    );
    const sessionData = sessionResource.json?.data;
    const messages = Array.isArray(messageResource.json?.data)
      ? messageResource.json.data.filter((message) => message?.type === "assistant")
      : [];
    const data = aggregateUsage(messages, {
      cost: sessionData?.cost ?? session.cost,
      tokens: sessionData?.tokens ?? sessionUsageTokens(session.usage),
    });
    const totalTokens = messageTokens(sessionData?.tokens);
    if (totalTokens > 0) {
      return { ...data, totalTokens };
    }
    return data;
  }

  ctx.AddPanel({
    id: "main",
    title: "Tokens",
    description: "Session token totals and per-model breakdown",
    order: 20,
    render: (view, props) => {
      const session = Sessions.Get(props.sessionId);
      if (!session) {
        return null;
      }

      return view.Memo(
        "tokens-panel",
        `${props.sessionId}:${session.version}:${session.messagesVersion}`,
        () => {
          const data = usageFor(props.sessionId, session);
          const summary = `${formatInt(data.totalTokens)}${data.hasCost ? ` (${formatMoney(data.totalCost)})` : ""}`;
          const rows = data.perModel.slice(0, MAX_MODEL_ROWS).map((row) =>
            ui.row({ w: "full", gap: 12, justify: "between" }, [
              ui.text(shortModelLabel(row.model), {
                size: 13,
                color: "text-weak",
                truncate: true,
                grow: 1,
              }),
              ui.text(formatModelTotals(row.tokens, row.cost, data.hasPerModelCost), {
                size: 13,
                color: "text-base",
                tabular: true,
              }),
            ]),
          );

          if (data.perModel.length > MAX_MODEL_ROWS) {
            rows.push(
              ui.text(`+${data.perModel.length - MAX_MODEL_ROWS} more`, {
                size: 12,
                color: "text-weaker",
              }),
            );
          }

          return ui.col({ w: "full", gap: 12, pad: 16 }, [
            ui.row({ w: "full", gap: 12, justify: "between", align: "center" }, [
              ui.text("Session Tokens", { size: 15, weight: "semibold", grow: 1 }),
              ui.text(summary, { size: 13, weight: "semibold", tabular: true }),
            ]),
            ...(rows.length > 0
              ? rows
              : [ui.text("No token usage yet.", { size: 13, color: "text-weak" })]),
          ]);
        },
      );
    },
  });
});
