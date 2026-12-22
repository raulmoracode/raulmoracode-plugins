import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  formatError,
  formatOptionDiagnostics,
  inspectLinks,
  linkIcon,
  openExternalSafely,
} from "../src/logic.ts";

export default plugin.defineWindow((ctx) => {
  const System = ctx.GetService("System");
  const Toast = ctx.GetService("Toast");
  let disposed = false;

  ctx.Disposing.Connect(() => {
    disposed = true;
  });

  const inspection = inspectLinks(ctx.options?.links);
  const links = inspection.links;
  if (inspection.diagnostics.length > 0) {
    Toast.Show({
      title: "Links",
      description: formatOptionDiagnostics(inspection.diagnostics),
      variant: "warning",
    });
  }

  async function openLink(url: string) {
    await openExternalSafely(url, System, Toast, {
      title: "Links",
      describeError: formatError,
      isDisposed: () => disposed,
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
              icon: linkIcon(link.url),
              label: link.label,
              help: link.label,
              variant: "ghost",
              size: "small",
              onPress: () => {
                void openLink(link.url);
              },
            }),
          ),
        ]),
      );
    },
  });
});
