import { Plugin } from "@opencode/plugin";

// The sidebar UI lives in src/index.tsx (the ./tui entrypoint). OpenCode rejects
// a package with no server or GUI entrypoint, so this no-op server definition
// keeps the package loadable and exposes its TUI feature.
export default Plugin.define({
  id: "raulmoracode.repository",
  setup() {},
});
