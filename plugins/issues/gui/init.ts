import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import { formatError, issuesUrl, LABEL, registerRepositoryActionSlot } from "../src/logic.ts";

export default plugin.defineWindow((ctx) => {
  registerRepositoryActionSlot(ctx, ui, {
    id: "issues",
    at: "session.panel.end",
    order: 49,
    icon: "issue",
    label: LABEL,
    title: "Issues",
    buildUrl: issuesUrl,
    formatError,
  });
});
