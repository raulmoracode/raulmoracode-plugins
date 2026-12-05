import { Plugin } from "@opencode/plugin";

// The footer UI lives in tui.tsx (the ./tui entrypoint). OpenCode loads this
// no-op server part so the package is discovered and its TUI part can load.
export default Plugin.define({
  id: "local.hide-prompt-footer",
  setup() {},
});
