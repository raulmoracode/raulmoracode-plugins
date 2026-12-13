/** @jsxImportSource @opentui/solid */

import { spawn } from "node:child_process";
import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { TextAttributes } from "@opentui/core";
import { createSignal } from "solid-js";
import {
  CATALOGUE_URL,
  formatError,
  ICON,
  isWithinProject,
  LABEL,
  LABEL_BUSY,
  type LaunchPlan,
  launchPlan,
  projectRootFrom,
} from "./logic";

const busyBySession = new Map<string, ReturnType<typeof createSignal<boolean>>>();

function getBusySignal(sessionID: string) {
  const existing = busyBySession.get(sessionID);
  if (existing) {
    return existing;
  }

  const signal = createSignal(false);
  busyBySession.set(sessionID, signal);
  return signal;
}

function launch(plan: LaunchPlan): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(plan.command, plan.args, { stdio: "ignore" });

    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(
        new Error(signal ? `launch stopped (${signal})` : "could not open the skills catalogue"),
      );
    });
  });
}

async function openCatalogue(context: Plugin.Context, sessionID: string) {
  const [busy, setBusy] = getBusySignal(sessionID);
  if (busy()) {
    return;
  }

  const plan = launchPlan(CATALOGUE_URL, process.platform);
  if (!plan) {
    context.ui.toast.show({
      variant: "warning",
      message: "Opening the catalogue is supported on macOS and Linux.",
    });
    return;
  }

  setBusy(true);

  try {
    await launch(plan);
  } catch (error) {
    context.ui.toast.show({
      variant: "error",
      message: formatError(error),
    });
  } finally {
    setBusy(false);
  }
}

function View(props: { sessionID: string }) {
  const context = usePlugin();
  const [busy] = getBusySignal(props.sessionID);
  const [hovered, setHovered] = createSignal(false);
  const theme = () => context.theme;
  const accent = () => theme().hue.accent[200];
  const labelColor = () => (busy() ? theme().text.muted : hovered() ? accent() : theme().text.base);
  const borderColor = () => (busy() ? theme().text.muted : accent());

  // Pull the button up by the sidebar column's one-row gap so it sits directly under the
  // previous block, which is the VS Code action in this workspace.
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: OpenTUI box renderables accept mouse handlers.
    // biome-ignore lint/a11y/useKeyWithMouseEvents: the sidebar has no keyboard focus model for this box.
    <box
      border
      borderStyle="rounded"
      borderColor={borderColor()}
      paddingX={1}
      marginTop={-1}
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => setHovered(false)}
      onMouseDown={() => {
        if (!busy()) {
          void openCatalogue(context, props.sessionID);
        }
      }}
    >
      <text selectable={false} fg={labelColor()} attributes={TextAttributes.BOLD}>
        {ICON} {busy() ? LABEL_BUSY : LABEL}
      </text>
    </box>
  );
}

export default Plugin.define({
  id: "raulmoracode.catalogue",
  setup(context) {
    const projectDirectory = projectRootFrom(import.meta.url);

    context.ui.slot({
      append: "sidebar.content",
      render: (input) => {
        const directory = context.data.session.get(input.sessionID)?.location.directory;
        if (directory && projectDirectory && !isWithinProject(directory, projectDirectory)) {
          return null;
        }
        return <View sessionID={input.sessionID} />;
      },
    });
  },
});
