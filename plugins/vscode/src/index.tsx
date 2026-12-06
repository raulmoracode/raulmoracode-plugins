/** @jsxImportSource @opentui/solid */

import { spawn, spawnSync } from "node:child_process";
import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { TextAttributes } from "@opentui/core";
import { createSignal } from "solid-js";
import {
  formatError,
  ICON,
  isWithinProject,
  LABEL,
  LABEL_BUSY,
  type LaunchPlan,
  launchPlan,
  projectRootFrom,
  resolveTargetPath,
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

function findCodeCLI(): string | undefined {
  const result = spawnSync("which", ["code"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });

  if (result.status !== 0) {
    return undefined;
  }

  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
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
        new Error(signal ? `launch stopped (${signal})` : "could not launch Visual Studio Code"),
      );
    });
  });
}

async function openInVSCode(context: Plugin.Context, sessionID: string) {
  const [busy, setBusy] = getBusySignal(sessionID);
  if (busy()) {
    return;
  }

  setBusy(true);

  try {
    const session = context.data.session.get(sessionID);
    const directory =
      session?.location?.directory ??
      context.location?.directory ??
      context.data.location.default().directory;
    const targetPath = resolveTargetPath(session?.subpath, directory);

    if (!targetPath) {
      throw new Error("the session folder could not be resolved");
    }

    await launch(launchPlan(targetPath, findCodeCLI()));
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

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: OpenTUI box renderables accept mouse handlers.
    // biome-ignore lint/a11y/useKeyWithMouseEvents: the sidebar has no keyboard focus model for this box.
    <box
      border
      borderStyle="rounded"
      borderColor={borderColor()}
      paddingX={1}
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => setHovered(false)}
      onMouseDown={() => {
        if (!busy()) {
          void openInVSCode(context, props.sessionID);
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
  id: "raulmoracode.vscode",
  setup(context) {
    const projectDirectory =
      projectRootFrom(import.meta.url) ??
      context.location?.directory ??
      context.data.location.default().directory;

    context.ui.slot({
      append: "sidebar.content",
      render: (input) => {
        const directory = context.data.session.get(input.sessionID)?.location.directory;
        if (!isWithinProject(directory, projectDirectory)) {
          return null;
        }
        return <View sessionID={input.sessionID} />;
      },
    });
  },
});
