import { Plugin } from "@opencode/plugin";
import { getSkillID, registerPluginOptions } from "../../../packages/core/src/index";

const PLUGIN_ID = "raulmoracode.usage";
const STORAGE_KEY = "events";
const DAY_MS = 24 * 60 * 60 * 1000;

interface UsageEvent {
  at: number;
  sessionID: string;
  type: "skill" | "error";
  skill?: string;
  source?: "prompt" | "tool";
  tool?: string;
  message?: string;
}

interface UsageOptions {
  enabled?: boolean;
  retentionDays?: number;
  maxEvents?: number;
}

function isUsageEvent(value: unknown): value is UsageEvent {
  if (!value || typeof value !== "object") {
    return false;
  }
  const event = value as Partial<UsageEvent>;
  return (
    typeof event.at === "number" &&
    typeof event.sessionID === "string" &&
    (event.type === "skill" || event.type === "error")
  );
}

function promptSkillIDs(skills: unknown): string[] {
  if (!Array.isArray(skills)) {
    return [];
  }

  return skills.flatMap((skill) => {
    if (typeof skill === "string") {
      return [skill];
    }
    if (skill && typeof skill === "object") {
      const id = (skill as { id?: unknown }).id;
      return typeof id === "string" ? [id] : [];
    }
    return [];
  });
}

function positiveNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const options = (ctx.options ?? {}) as UsageOptions;
    const enabled = options.enabled !== false;
    const retentionDays = positiveNumber(options.retentionDays, 30);
    const maxEvents = positiveNumber(options.maxEvents, 1000);
    const recordedSkills = new Map<string, Set<string>>();
    let events: UsageEvent[] | null = null;
    let writeChain: Promise<void> = Promise.resolve();

    registerPluginOptions(PLUGIN_ID, options);

    async function load(): Promise<UsageEvent[]> {
      if (events) {
        return events;
      }
      const stored = await ctx.storage.get(STORAGE_KEY);
      events = trim(Array.isArray(stored) ? stored.filter(isUsageEvent) : []);
      return events;
    }

    function trim(list: UsageEvent[]): UsageEvent[] {
      const cutoff = Date.now() - retentionDays * DAY_MS;
      return list.filter((event) => event.at >= cutoff).slice(-maxEvents);
    }

    function record(event: UsageEvent): Promise<void> {
      if (!enabled) {
        return Promise.resolve();
      }

      writeChain = writeChain
        .then(async () => {
          const list = await load();
          list.push(event);
          events = trim(list);
          await ctx.storage.set(
            STORAGE_KEY,
            events as unknown as Parameters<typeof ctx.storage.set>[1],
          );
        })
        .catch(() => {
          // Usage is advisory; a storage failure must not fail a tool call.
        });

      return writeChain;
    }

    function recordSkill(
      sessionID: string,
      skill: string,
      source: "prompt" | "tool",
    ): Promise<void> {
      const key = `${sessionID}\0${skill}`;
      let sessionSkills = recordedSkills.get(sessionID);
      if (!sessionSkills) {
        sessionSkills = new Set();
        recordedSkills.set(sessionID, sessionSkills);
      }
      if (sessionSkills.has(key)) {
        return Promise.resolve();
      }
      sessionSkills.add(key);
      return record({ at: Date.now(), sessionID, type: "skill", skill, source });
    }

    async function report(sessionID: string): Promise<void> {
      if (!enabled) {
        await ctx.session.synthetic({ sessionID, text: "Usage logging is disabled." });
        return;
      }

      const list = await load();
      if (list.length === 0) {
        await ctx.session.synthetic({ sessionID, text: "No usage recorded yet." });
        return;
      }

      const counts = new Map<string, { count: number; last: number }>();
      for (const event of list) {
        if (event.type !== "skill" || !event.skill) {
          continue;
        }
        const current = counts.get(event.skill) ?? { count: 0, last: 0 };
        counts.set(event.skill, {
          count: current.count + 1,
          last: Math.max(current.last, event.at),
        });
      }

      const skillLines = [...counts.entries()]
        .sort((left, right) => right[1].count - left[1].count || left[0].localeCompare(right[0]))
        .map(
          ([skill, value]) =>
            `- ${skill}: ${value.count} (last ${new Date(value.last).toISOString()})`,
        );

      const errors = list
        .filter((event) => event.type === "error")
        .slice(-5)
        .map((event) => {
          const tool = event.tool ?? "tool";
          const message = event.message ?? "no message";
          return `- ${new Date(event.at).toISOString()} ${tool}: ${message}`;
        });

      const lines = [
        `Usage: ${list.length} event(s) in the local log.`,
        "Skills:",
        ...(skillLines.length > 0 ? skillLines : ["- none"]),
        "Recent errors:",
        ...(errors.length > 0 ? errors : ["- none"]),
      ];

      await ctx.session.synthetic({ sessionID, text: lines.join("\n") });
    }

    await ctx.session.hook("prompt", async (event) => {
      for (const skill of promptSkillIDs(event.prompt.skills)) {
        await recordSkill(event.sessionID, skill, "prompt");
      }
    });

    await ctx.tool.hook("execute.after", async (event) => {
      if (event.status === "completed" && event.tool === "skill") {
        const skill = getSkillID(event.input);
        if (skill) {
          await recordSkill(event.sessionID, skill, "tool");
        }
        return;
      }

      if (event.status === "error") {
        const message = (event.error as { message?: string }).message ?? "Tool failed";
        await record({
          at: Date.now(),
          sessionID: event.sessionID,
          type: "error",
          tool: event.tool,
          message: message.slice(0, 200),
        });
      }
    });

    await ctx.command.transform((editor) => {
      editor.add({
        name: "usage",
        description: "Show local skill usage and recent tool errors",
        execute: async ({ sessionID }) => {
          try {
            await report(sessionID);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            await ctx.session.synthetic({ sessionID, text: `[error] Usage failed: ${message}` });
          }
        },
      });
    });
  },
});
