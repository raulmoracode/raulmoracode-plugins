import { Plugin } from "@opencode/plugin";

// Project-local server part so the TUI discovers this wrapper. The sidebar UI
// lives in the repo plugin re-exported by ./tui.tsx.
export default Plugin.define({
  id: "raulmoracode.repository",
  setup() {},
});
