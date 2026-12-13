/** @jsxImportSource @opentui/solid */

import { spawn } from "node:child_process";
import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { TextAttributes } from "@opentui/core";
import { createSignal, For, Show } from "solid-js";
import {
  formatError,
  isWithinProject,
  LABEL_BUSY,
  type LaunchPlan,
  type LinkConfig,
  launchPlan,
  projectRootFrom,
  resolveLinks,
} from "./logic";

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
    const child = spawn(plan.command, plan.args, { stdio: "ignore" });

    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(signal ? `launch stopped (${signal})` : "could not open the link"));
    });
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
  } catch (error) {
    context.ui.toast.show({
      variant: "error",
      message: formatError(error),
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
          void openLink(context, key, props.link);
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
        if (directory && projectDirectory && !isWithinProject(directory, projectDirectory)) {
          return null;
        }
        return <View sessionID={input.sessionID} links={links} />;
      },
    });
  },
});
