import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import { formatError, LABEL, pullRequestsUrl, registerRepositoryActionSlot } from "../src/logic.ts";

export default plugin.defineWindow((ctx) => {
  registerRepositoryActionSlot(ctx, ui, {
    id: "pull-requests",
    at: "session.panel.end",
    order: 48,
    icon: "pull-request",
    label: LABEL,
    title: "Pull requests",
    buildUrl: pullRequestsUrl,
    formatError,
  });
});
