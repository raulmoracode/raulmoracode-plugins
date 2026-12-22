import ui from "@opencode/ui";
import type { UsageMessage } from "../src/logic.ts";
import {
  aggregateUsage,
  contextPercent,
  formatInt,
  formatModelTotals,
  formatMoney,
  isRecord,
  messageTokens,
  safeNumber,
  sessionContextTokens,
  sessionUsageTokens,
  shortModelLabel,
} from "../src/logic.ts";

const MAX_MODEL_ROWS = 10;

interface UsageDeps {
  readonly Models: GuiServices["Models"];
  readonly Server: GuiServices["Server"];
}

interface SessionResourceData {
  readonly cost?: unknown;
  readonly tokens?: unknown;
}

function isAssistantMessage(message: unknown): message is UsageMessage {
  return isRecord(message) && message.type === "assistant";
}

export function createUsage({ Models, Server }: UsageDeps) {
  function usageFor(sessionId: string, session: GuiSession, rawMessages: readonly unknown[]) {
    const encoded = Server.EncodeUri(sessionId);
    const sessionResource = Server.Resource<SessionResourceData>(
      `/api/session/${encoded}`,
      session.version,
      {
        server: session.serverId,
      },
    );
    const sessionData = sessionResource.json?.data;
    const messages = Array.isArray(rawMessages) ? rawMessages.filter(isAssistantMessage) : [];
    const tokens = sessionData?.tokens ?? sessionUsageTokens(session.usage);
    const data = aggregateUsage(messages, {
      cost: sessionData?.cost ?? session.cost,
      tokens,
    });
    const totalTokens = messageTokens(tokens);
    if (totalTokens > 0) {
      return { ...data, totalTokens };
    }
    return data;
  }

  function renderContext(session: GuiSession) {
    const contextTokens = sessionContextTokens(session.usage);
    const providerId = session.usageProviderId ?? session.providerId;
    const modelId = session.usageModelId ?? session.modelId;
    const model = providerId && modelId ? Models.Get(providerId, modelId) : null;
    const contextWindow = safeNumber(model?.contextLimit);
    const percent = contextPercent(contextTokens, contextWindow);
    const tone = percent >= 90 ? "danger" : percent >= 70 ? "warning" : "accent";
    const limit = contextWindow > 0 ? formatInt(contextWindow) : "--";

    return ui.col({ w: "full", gap: 8 }, [
      ui.text("Context usage", { size: 13, weight: "semibold" }),
      ui.row({ w: "full", gap: 10, align: "center" }, [
        ui.progressBar({
          value: percent,
          max: 100,
          tone,
          height: 8,
          grow: 1,
          label: "Context usage",
        }),
        ui.text(`${percent}%`, { size: 12, weight: "semibold", tabular: true }),
      ]),
      ui.row({ w: "full", gap: 12, justify: "between" }, [
        ui.text("Used", { size: 12, color: "text-weak" }),
        ui.text(formatInt(contextTokens), { size: 12, tabular: true }),
      ]),
      ui.row({ w: "full", gap: 12, justify: "between" }, [
        ui.text("Context window", { size: 12, color: "text-weak" }),
        ui.text(limit, { size: 12, tabular: true }),
      ]),
      ui.row({ w: "full", gap: 12, justify: "between" }, [
        ui.text("Session cost", { size: 12, color: "text-weak" }),
        ui.text(formatMoney(session.cost), { size: 12, tabular: true }),
      ]),
    ]);
  }

  function renderSessionTokens(
    sessionId: string,
    session: GuiSession,
    rawMessages: readonly unknown[],
  ) {
    const usage = usageFor(sessionId, session, rawMessages);
    const summary = `${formatInt(usage.totalTokens)}${usage.hasCost ? ` (${formatMoney(usage.totalCost)})` : ""}`;
    const modelRows = usage.perModel.slice(0, MAX_MODEL_ROWS).map((row) =>
      ui.row({ w: "full", gap: 12, justify: "between" }, [
        ui.text(shortModelLabel(row.model), {
          size: 12,
          color: "text-weak",
          truncate: true,
          grow: 1,
        }),
        ui.text(formatModelTotals(row.tokens, row.cost, usage.hasPerModelCost), {
          size: 12,
          color: "text-base",
          tabular: true,
        }),
      ]),
    );
    if (usage.perModel.length > MAX_MODEL_ROWS) {
      modelRows.push(
        ui.text(`+${usage.perModel.length - MAX_MODEL_ROWS} more`, {
          size: 12,
          color: "text-weaker",
        }),
      );
    }

    return ui.col({ w: "full", gap: 8 }, [
      ui.row({ w: "full", gap: 12, justify: "between", align: "center" }, [
        ui.text("Session Tokens", { size: 13, weight: "semibold", grow: 1 }),
        ui.text(summary, { size: 12, weight: "semibold", tabular: true }),
      ]),
      ...(modelRows.length > 0
        ? modelRows
        : [ui.text("No token usage yet.", { size: 12, color: "text-weak" })]),
    ]);
  }

  return { renderContext, renderSessionTokens };
}
