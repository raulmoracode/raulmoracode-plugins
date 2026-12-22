// Ambient contract for the OpenCode Desktop GUI runtime. The runtime is not
// bundled with this repository; these declarations cover the boundary that
// plugins/*/gui entries use.

interface GuiNode {
  readonly __guiNode?: never;
}

type GuiProps = Record<string, unknown> & {
  readonly key?: string;
  readonly gap?: number;
  readonly align?: string;
  readonly justify?: string;
  readonly wrap?: boolean;
  readonly grow?: number;
  readonly shrink?: boolean;
  readonly w?: string | number;
  readonly h?: string | number;
  readonly px?: number;
  readonly py?: number;
  readonly pad?: number;
  readonly mt?: number;
  readonly minW?: number;
  readonly radius?: number;
  readonly border?: string;
  readonly fill?: string;
  readonly color?: string;
  readonly hover?: string;
  readonly press?: string;
  readonly disabled?: boolean;
  readonly focusable?: boolean;
  readonly cursor?: string;
  readonly role?: string;
  readonly label?: string;
  readonly text?: string;
  readonly title?: string;
  readonly description?: string;
  readonly icon?: string;
  readonly help?: string;
  readonly variant?: string;
  readonly size?: string | number;
  readonly weight?: string;
  readonly mono?: boolean;
  readonly tabular?: boolean;
  readonly truncate?: boolean;
  readonly selectable?: boolean;
  readonly textAlign?: string;
  readonly scrollY?: boolean;
  readonly onPress?: () => void;
  readonly value?: number;
  readonly max?: number;
  readonly tone?: string;
  readonly height?: number;
};

interface GuiUi {
  row(props?: GuiProps, children?: readonly GuiNode[]): GuiNode;
  col(props?: GuiProps, children?: readonly GuiNode[]): GuiNode;
  divider(props?: GuiProps): GuiNode;
  text(text: string, props?: GuiProps): GuiNode;
  icon(name: string, props?: GuiProps): GuiNode;
  badge(props?: GuiProps): GuiNode;
  button(props?: GuiProps): GuiNode;
  iconButton(props?: GuiProps): GuiNode;
  frame(props?: GuiProps, children?: readonly GuiNode[]): GuiNode;
  progressBar(props?: GuiProps): GuiNode;
}

declare module "@opencode/ui" {
  const ui: GuiUi;
  export default ui;
}

interface GuiServerEventLocation {
  readonly directory?: unknown;
}

interface GuiServerEventData {
  readonly sessionID?: unknown;
  readonly location?: GuiServerEventLocation;
  readonly [key: string]: unknown;
}

interface GuiServerEvent {
  readonly location?: GuiServerEventLocation;
  readonly directory?: unknown;
  readonly data?: GuiServerEventData;
}

interface GuiSignalConnection {
  Disconnect(): void;
}

interface GuiEventSignal<Event = unknown> {
  Connect(handler: (event: Event) => void): GuiSignalConnection;
}

interface GuiChangeSignal {
  Fire(): void;
  Version(): number;
}

interface GuiDisposingSignal extends GuiEventSignal<void> {}

interface GuiSession {
  readonly id: string;
  readonly directory?: string | null;
  readonly version: number;
  readonly messagesVersion: number;
  readonly serverId: string;
  readonly usage?: unknown;
  readonly cost: number;
  readonly providerId?: string;
  readonly modelId?: string;
  readonly usageProviderId?: string | null;
  readonly usageModelId?: string | null;
}

interface GuiProcessOptions {
  readonly program: string;
  readonly args?: readonly string[];
  readonly cwd?: string | null;
  readonly timeout?: number;
}

interface GuiProcessResult {
  readonly ok: boolean;
  readonly stdout: string;
  readonly stderr?: string;
  readonly error?: string;
}

interface GuiModel {
  readonly contextLimit?: unknown;
}

interface GuiServerResource<Data = unknown> {
  readonly json?: { readonly data?: Data };
}

interface GuiServices {
  Sessions: {
    Routed(): GuiSession | null;
    Get(sessionId: string): GuiSession | null;
  };
  Server: {
    OnEvent<Event = GuiServerEvent>(
      name: string,
      options?: { readonly allServers?: boolean },
    ): GuiEventSignal<Event>;
    EncodeUri(value: string): string;
    Resource<Data = unknown>(
      path: string,
      version: unknown,
      options?: { readonly server?: string },
    ): GuiServerResource<Data>;
  };
  Models: {
    Get(providerId: string, modelId: string): GuiModel | null;
  };
  Process: {
    RunAsync(options: GuiProcessOptions): Promise<GuiProcessResult>;
  };
  Layout: {
    RegionOpen(sessionId: string): boolean;
    PanelState(panelId: string, sessionId: string): string | null | undefined;
    OpenPanel(panelId: string, options: { readonly sessionId: string }): void;
  };
  System: {
    OpenExternal(url: string): void | Promise<void>;
  };
  Toast: {
    Show(options: { title: string; description: string; variant?: string }): void;
  };
}

interface GuiView {
  Memo(key: string, version: string, render: () => GuiNode): GuiNode;
}

interface GuiRenderProps {
  readonly sessionId: string;
  readonly directory?: string | null;
}

interface GuiPanelOptions {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly order?: number;
  readonly first?: boolean;
  readonly launcher?: boolean;
  readonly render: (view: GuiView, props: GuiRenderProps) => GuiNode | null;
}

interface GuiSlotOptions {
  readonly id: string;
  readonly at: string;
  readonly order: number;
  readonly render: (view: GuiView, props: GuiRenderProps) => GuiNode | null;
}

interface GuiWindowContext {
  readonly options?: Readonly<Record<string, unknown>>;
  readonly Disposing: GuiDisposingSignal;
  CreateSignal(): GuiChangeSignal;
  GetService<Name extends keyof GuiServices>(name: Name): GuiServices[Name];
  AddPanel(options: GuiPanelOptions): void;
  AddSlot(options: GuiSlotOptions): void;
}

declare module "@opencode/plugin" {
  interface WindowPlugin {
    defineWindow(setup: (ctx: GuiWindowContext) => void): unknown;
  }
  const plugin: WindowPlugin;
  export default plugin;
}

interface GuiTaskHandle {
  readonly __guiTaskHandle?: never;
}

interface GuiTask {
  spawn<Args extends unknown[]>(fn: (...args: Args) => unknown, ...args: Args): void;
  delay(seconds: number, callback: () => void): GuiTaskHandle;
  cancel(handle: GuiTaskHandle): void;
}

declare const task: GuiTask;
