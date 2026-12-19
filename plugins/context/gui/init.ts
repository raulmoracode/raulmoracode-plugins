import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  contextPercent,
  formatInt,
  formatMoney,
  safeNumber,
  sessionContextTokens,
} from "../src/logic.ts";

export default plugin.defineWindow((ctx) => {
  const Sessions = ctx.GetService("Sessions");
  const Models = ctx.GetService("Models");

  ctx.AddPanel({
    id: "main",
    title: "Context usage",
    description: "Context usage, window and session cost",
    order: 10,
    render: (view, props) => {
      const session = Sessions.Get(props.sessionId);
      if (!session) {
        return null;
      }

      return view.Memo("context-panel", `${props.sessionId}:${session.version}`, () => {
        const tokens = sessionContextTokens(session.usage);
        const providerId = session.usageProviderId ?? session.providerId;
        const modelId = session.usageModelId ?? session.modelId;
        const model = providerId && modelId ? Models.Get(providerId, modelId) : null;
        const contextWindow = safeNumber(model?.contextLimit);
        const percent = contextPercent(tokens, contextWindow);
        const tone = percent >= 90 ? "danger" : percent >= 70 ? "warning" : "accent";
        const limit = contextWindow > 0 ? formatInt(contextWindow) : "--";

        return ui.col({ w: "full", gap: 12, pad: 16 }, [
          ui.text("Context usage", { size: 15, weight: "semibold" }),
          ui.row({ w: "full", gap: 10, align: "center" }, [
            ui.progressBar({
              value: percent,
              max: 100,
              tone,
              height: 8,
              grow: 1,
              label: "Context usage",
            }),
            ui.text(`${percent}%`, { size: 13, weight: "semibold", tabular: true }),
          ]),
          ui.col({ w: "full", gap: 4 }, [
            ui.row({ w: "full", gap: 12, justify: "between" }, [
              ui.text("Used", { size: 13, color: "text-weak" }),
              ui.text(formatInt(tokens), { size: 13, color: "text-base", tabular: true }),
            ]),
            ui.row({ w: "full", gap: 12, justify: "between" }, [
              ui.text("Context window", { size: 13, color: "text-weak" }),
              ui.text(limit, { size: 13, color: "text-base", tabular: true }),
            ]),
            ui.row({ w: "full", gap: 12, justify: "between" }, [
              ui.text("Session cost", { size: 13, color: "text-weak" }),
              ui.text(formatMoney(session.cost), { size: 13, color: "text-base", tabular: true }),
            ]),
          ]),
        ]);
      });
    },
  });
});
