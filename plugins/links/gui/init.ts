import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import { formatError, resolveLinks } from "../src/logic.ts";

export default plugin.defineWindow((ctx) => {
  const System = ctx.GetService("System");
  const Toast = ctx.GetService("Toast");
  const links = resolveLinks(ctx.options?.links);

  ctx.AddPanel({
    id: "main",
    title: "Links",
    description: "Open a configured external link",
    order: 40,
    render: (view) => {
      if (links.length === 0) {
        return null;
      }

      return view.Memo("links-panel", links.map((link) => link.url).join("|"), () =>
        ui.col({ w: "full", gap: 8, pad: 16 }, [
          ui.text("Links", { size: 15, weight: "semibold" }),
          ...links.map((link) =>
            ui.button({
              text: link.label,
              icon: "arrow-up-right",
              variant: "outline",
              size: "normal",
              w: "full",
              help: link.url,
              onPress: () => {
                try {
                  System.OpenExternal(link.url);
                } catch (error) {
                  Toast.Show({
                    title: "Links",
                    description: formatError(error),
                    variant: "error",
                  });
                }
              },
            }),
          ),
        ]),
      );
    },
  });
});
