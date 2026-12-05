import { Plugin } from "@opencode/plugin/tui";

// Project-local TUI plugin: hide the prompt footer in this project only.
export default Plugin.define({
  id: "local.hide-prompt-footer",
  setup(context) {
    context.ui.slot({
      replace: "prompt.footer",
      render: () => null,
    });
  },
});
