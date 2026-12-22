import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import { formatError, LABEL, registerRepositoryActionSlot } from "../src/logic.ts";

export default plugin.defineWindow((ctx) => {
  registerRepositoryActionSlot(ctx, ui, {
    id: "repository",
    at: "session.panel.end",
    order: 50,
    icon: "github",
    label: LABEL,
    title: "Repository",
    buildUrl: (repositoryUrl) => repositoryUrl,
    formatError,
  });
});
