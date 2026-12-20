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
  openerForPlatform,
  parseGhRepoUrl,
  parseRemoteUrl,
  projectRootFrom,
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

function run(command: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { cwd, timeout: COMMAND_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES, windowsHide: true },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(stdout);
      },
    );
  });
}

async function resolveRepositoryUrl(directory: string): Promise<string | null> {
  try {
    const remote = await run("git", ["remote", "get-url", "origin"], directory);
    const url = parseRemoteUrl(remote);
    if (url) {
      return url;
    }
  } catch {
    // No usable origin remote; try the GitHub CLI below.
  }

  try {
    const output = await run("gh", ["repo", "view", "--json", "url"], directory);
    return parseGhRepoUrl(output);
  } catch {
    return null;
  }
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
      finish(new Error("could not open the repository page"));
    }

    function onExit(code: number | null, signal: NodeJS.Signals | null) {
      if (code === 0) {
        finish();
        return;
      }

      finish(
        new Error(signal ? `launch stopped (${signal})` : "could not open the repository page"),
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

async function openRepository(context: Plugin.Context, sessionID: string) {
  const [busy, setBusy] = getBusySignal(sessionID);
  if (busy()) {
    return;
  }

  if (!openerForPlatform(process.platform)) {
    context.ui.toast.show({
      variant: "warning",
      message: "Opening the repository is supported on macOS and Linux.",
    });
    return;
  }

  const directory =
    context.data.session.get(sessionID)?.location?.directory ??
    context.location?.directory ??
    context.data.location.default().directory;

  if (!directory) {
    context.ui.toast.show({
      variant: "error",
      message: "Repository: the session folder could not be resolved.",
    });
    return;
  }

  setBusy(true);

  try {
    const url = await resolveRepositoryUrl(directory);
    if (!url) {
      context.ui.toast.show({
        variant: "warning",
        message: "Repository: no web remote found for this folder.",
      });
      return;
    }

    const plan = launchPlan(url, process.platform);
    if (!plan) {
      return;
    }

    await launch(plan);
  } catch {
    context.ui.toast.show({
      variant: "error",
      message: "Repository: could not open the project repository",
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
      void openRepository(context, props.sessionID);
    }
  };

  // Pull the button up by the sidebar column's one-row gap so it sits directly under the
  // previous block, which is the GitHub profile action in this workspace.
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: OpenTUI box renderables accept mouse handlers.
    // biome-ignore lint/a11y/useKeyWithMouseEvents: the sidebar has no keyboard focus model for this box.
    <box
      border
      borderStyle="rounded"
      borderColor={borderColor()}
      paddingX={1}
      marginTop={-1}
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
  id: "raulmoracode.repository",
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
