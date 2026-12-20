/** @jsxImportSource @opentui/solid */

import { spawn } from "node:child_process";
import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { TextAttributes } from "@opentui/core";
import { createSignal, For, Show } from "solid-js";
import {
  isWithinProject,
  LABEL_BUSY,
  type LaunchPlan,
  type LinkConfig,
  launchPlan,
  projectRootFrom,
  resolveLinks,
} from "./logic";

const LAUNCH_TIMEOUT_MS = 8_000;

const busyByLink = new Map<string, ReturnType<typeof createSignal<boolean>>>();

function getBusySignal(key: string) {
  const existing = busyByLink.get(key);
  if (existing) {
    return existing;
  }

  const signal = createSignal(false);
  busyByLink.set(key, signal);
  return signal;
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
      finish(new Error("could not open the link"));
    }

    function onExit(code: number | null, signal: NodeJS.Signals | null) {
      if (code === 0) {
        finish();
        return;
      }

      finish(new Error(signal ? `launch stopped (${signal})` : "could not open the link"));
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

async function openLink(context: Plugin.Context, key: string, link: LinkConfig) {
  const [busy, setBusy] = getBusySignal(key);
  if (busy()) {
    return;
  }

  const plan = launchPlan(link.url, process.platform);
  if (!plan) {
    context.ui.toast.show({
      variant: "warning",
      message: "Opening links is supported on macOS and Linux.",
    });
    return;
  }

  setBusy(true);

  try {
    await launch(plan);
  } catch {
    context.ui.toast.show({
      variant: "error",
      message: "Links: could not open the link",
    });
  } finally {
    setBusy(false);
  }
}

function LinkButton(props: { sessionID: string; link: LinkConfig; index: number }) {
  const context = usePlugin();
  const key = `${props.sessionID}\0${props.index}`;
  const [busy] = getBusySignal(key);
  const [hovered, setHovered] = createSignal(false);
  const theme = () => context.theme;
  const accent = () => theme().hue.accent[200];
  const labelColor = () => (busy() ? theme().text.muted : hovered() ? accent() : theme().text.base);
  const borderColor = () => (busy() ? theme().text.muted : accent());
  const open = () => {
    if (!busy()) {
      void openLink(context, key, props.link);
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
        {props.link.icon} {busy() ? LABEL_BUSY : props.link.label}
      </text>
    </box>
  );
}

function View(props: { sessionID: string; links: readonly LinkConfig[] }) {
  // The claim is one flex child of the host's gap column. Pulling the whole
  // column up by one row cancels that gap; the buttons inside stack with none.
  return (
    <Show when={props.links.length > 0}>
      <box flexDirection="column" marginTop={-1}>
        <For each={props.links}>
          {(link, index) => <LinkButton sessionID={props.sessionID} link={link} index={index()} />}
        </For>
      </box>
    </Show>
  );
}

export default Plugin.define({
  id: "raulmoracode.links",
  setup(context) {
    const options = context.options as { links?: unknown } | undefined;
    const links = resolveLinks(options?.links);
    const projectDirectory = projectRootFrom(import.meta.url);

    context.ui.slot({
      append: "sidebar.content",
      render: (input) => {
        const directory = context.data.session.get(input.sessionID)?.location.directory;
        if (!isWithinProject(directory, projectDirectory)) {
          return null;
        }
        return <View sessionID={input.sessionID} links={links} />;
      },
    });
  },
});
