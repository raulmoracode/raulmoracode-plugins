/** @jsxImportSource @opentui/solid */

import { execFile, spawn } from "node:child_process";
import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { TextAttributes } from "@opentui/core";
import { createSignal } from "solid-js";
import {
  ICON,
  isWithinProject,
  LABEL,
  LABEL_BUSY,
  type LaunchPlan,
  launchPlan,
  projectRootFrom,
  resolveTargetPath,
} from "./logic";

const COMMAND_TIMEOUT_MS = 8_000;
const LAUNCH_TIMEOUT_MS = 8_000;
const MAX_OUTPUT_BYTES = 64 * 1024;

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

function findCodeCLI(): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(
      "which",
      ["code"],
      { encoding: "utf8", timeout: COMMAND_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES },
      (error, stdout) => {
        if (error) {
          resolve(undefined);
          return;
        }

        resolve(
          stdout
            .split(/\r?\n/)
            .map((line) => line.trim())
            .find(Boolean),
        );
      },
    );
  });
}

function launch(plan: LaunchPlan): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let child: ReturnType<typeof spawn>;

    function finish(error?: Error) {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      child.removeListener("error", onError);
      child.removeListener("exit", onExit);
      if (error) {
        reject(error);
        return;
      }
      resolve();
    }

    function onError() {
      finish(new Error("could not launch Visual Studio Code"));
    }

    function onExit(code: number | null, signal: NodeJS.Signals | null) {
      if (code === 0) {
        finish();
        return;
      }

      finish(
        new Error(signal ? `launch stopped (${signal})` : "could not launch Visual Studio Code"),
      );
    }

    child = spawn(plan.command, plan.args, { stdio: "ignore" });
    child.once("error", onError);
    child.once("exit", onExit);
    timer = setTimeout(() => {
      child.kill();
      finish(new Error("launch timed out"));
    }, LAUNCH_TIMEOUT_MS);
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
      context.ui.toast.show({
        variant: "error",
        message: "VS Code: could not open the session folder",
      });
      return;
    }

    const codeCLI = await findCodeCLI();
    await launch(launchPlan(targetPath, codeCLI));
  } catch {
    context.ui.toast.show({
      variant: "error",
      message: "VS Code: could not open the session folder",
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
  const open = () => {
    if (!busy()) {
      void openInVSCode(context, props.sessionID);
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: OpenTUI box renderables accept mouse handlers.
    // biome-ignore lint/a11y/useKeyWithMouseEvents: the sidebar has no keyboard focus model for this box.
    <box
      border
      borderStyle="rounded"
      borderColor={borderColor()}
      paddingX={1}
      focusable={true}
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => setHovered(false)}
      onMouseDown={open}
      onKeyDown={(key) => {
        if (key.name === "return" || key.name === "enter" || key.name === "space") {
          key.preventDefault();
          open();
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
    const projectDirectory = projectRootFrom(import.meta.url);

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
