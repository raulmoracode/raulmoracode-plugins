import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import { formatError, inspectLinks } from "../src/logic.ts";

const ICONS_BY_URL: Readonly<Record<string, string>> = {
  "https://raulmoracode.github.io/raulmoracode-skills/catalogue.html": "book",
  "https://opencode.ai/console": "opencode",
  "https://github.com/raulmoracode": "person",
};

function iconFor(url: string): string {
  return ICONS_BY_URL[url] ?? "arrow-up-right";
}

export default plugin.defineWindow((ctx) => {
  const System = ctx.GetService("System");
  const Toast = ctx.GetService("Toast");
  const inspection = inspectLinks(ctx.options?.links);
  const links = inspection.links;
  if (inspection.diagnostics.length > 0) {
    const shown = inspection.diagnostics.slice(0, 3).join(" ");
    const extra =
      inspection.diagnostics.length > 3 ? ` (+${inspection.diagnostics.length - 3} more)` : "";
    Toast.Show({
      title: "Links",
      description: `${shown}${extra}`,
      variant: "default",
    });
  }

  ctx.AddSlot({
    id: "links",
    at: "session.panel.end",
    order: 40,
    render: (view) => {
      if (links.length === 0) {
        return null;
      }

      return view.Memo("links-buttons", links.map((link) => link.url).join("|"), () =>
        ui.row({ gap: 8, align: "center" }, [
          ...links.map((link) =>
            ui.iconButton({
              key: link.url,
              icon: iconFor(link.url),
              label: link.label,
              help: link.label,
              variant: "ghost",
              size: "small",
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
