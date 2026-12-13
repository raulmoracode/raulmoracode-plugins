// Project-local wrapper: the TUI discovers this directory per project, so the
// sidebar plugin loads even when the shared service default location is another
// directory. The implementation stays in the repo plugin.
export { default } from "../../../plugins/repository/dist/tui.tsx";
