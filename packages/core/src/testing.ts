import type { Plugin } from "@opencode/plugin";

export type MockHook = (event: unknown) => unknown;

export interface MockSkill {
  id: string;
  name?: string;
  description?: string;
  content: string;
}

export interface MockCommandInvocation {
  sessionID: string;
  prompt?: unknown;
  delivery?: "steer" | "queue";
}

export interface MockCommand {
  name: string;
  description?: string;
  execute: (input: MockCommandInvocation) => Promise<void> | void;
}

export interface MockContextOptions {
  skills?: MockSkill[];
  options?: Record<string, unknown>;
  directory?: string;
  parentID?: string;
  sessionParents?: Record<string, string | undefined>;
  storage?: Map<string, unknown>;
  plugins?: Array<{ id: string }>;
}

export interface MockHooks {
  prompt: MockHook[];
  context: MockHook[];
  before: MockHook[];
  after: MockHook[];
}

export interface MockContext {
  ctx: Plugin.Context;
  hooks: MockHooks;
  commands: Map<string, MockCommand>;
  messages: string[];
  instructions: Map<string, string>;
  storage: Map<string, unknown>;
}

export function createMockContext(options: MockContextOptions = {}): MockContext {
  const directory = options.directory ?? "/repo";
  const skills = options.skills ?? [];
  const pluginOptions = options.options ?? {};
  const storage = options.storage ?? new Map<string, unknown>();
  const plugins = options.plugins ?? [];
  const hooks: MockHooks = { prompt: [], context: [], before: [], after: [] };
  const commands = new Map<string, MockCommand>();
  const messages: string[] = [];
  const instructions = new Map<string, string>();

  const registration = { dispose: async () => {} };

  const ctx = {
    app: { version: "test" },
    location: {
      directory,
      project: { id: "project", directory, canonical: directory },
    },
    options: pluginOptions,
    skill: {
      list: async () => ({
        location: { directory },
        data: skills,
      }),
    },
    session: {
      hook: async (name: "prompt" | "context", callback: MockHook) => {
        hooks[name].push(callback);
        return registration;
      },
      get: async ({ sessionID }: { sessionID: string }) => ({
        id: sessionID,
        parentID: options.sessionParents ? options.sessionParents[sessionID] : options.parentID,
        projectID: "project",
        cost: 0,
        tokens: {},
        time: { created: 0, updated: 0 },
        location: { directory },
      }),
      synthetic: async ({ text }: { text: string }) => {
        messages.push(text);
      },
      instructions: {
        entry: {
          put: async ({ key, value }: { key: string; value: string }) => {
            instructions.set(key, value);
          },
          list: async () => [...instructions].map(([key, value]) => ({ key, value })),
          remove: async ({ key }: { key: string }) => {
            instructions.delete(key);
          },
        },
      },
    },
    tool: {
      hook: async (name: "execute.before" | "execute.after", callback: MockHook) => {
        hooks[name === "execute.before" ? "before" : "after"].push(callback);
        return registration;
      },
    },
    command: {
      transform: async (callback: (editor: { add: (command: MockCommand) => void }) => void) => {
        callback({ add: (command) => commands.set(command.name, command) });
        return registration;
      },
    },
    storage: {
      get: async (key: string) => storage.get(key),
      set: async (key: string, value: unknown) => {
        storage.set(key, value);
      },
      remove: async (key: string) => {
        storage.delete(key);
      },
      scan: async () => ({ entries: [] }),
    },
    plugin: {
      list: async () => ({ data: plugins }),
    },
  } as unknown as Plugin.Context;

  return { ctx, hooks, commands, messages, instructions, storage };
}

export async function runPromptHook(mock: MockContext, event: unknown): Promise<void> {
  for (const hook of mock.hooks.prompt) {
    await hook(event);
  }
}

export async function runContextHook(mock: MockContext, event: unknown): Promise<void> {
  for (const hook of mock.hooks.context) {
    await hook(event);
  }
}

export async function runToolBefore(mock: MockContext, event: unknown): Promise<void> {
  for (const hook of mock.hooks.before) {
    await hook(event);
  }
}

export async function runToolAfter(mock: MockContext, event: unknown): Promise<void> {
  for (const hook of mock.hooks.after) {
    await hook(event);
  }
}
