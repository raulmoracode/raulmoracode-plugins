import { Plugin } from "@opencode/plugin";
import {
  getPromptSkillIDs,
  getSkillID,
  locationScope,
  recordDiagnostic,
  redactSecrets,
  registerPluginOptions,
} from "../../../packages/core/src/index";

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

type LoadResult = { ok: true; events: UsageEvent[] } | { ok: false };

function isUsageEvent(value: unknown): value is UsageEvent {
  if (!value || typeof value !== "object") {
    return false;
  }
  const event = value as Record<string, unknown>;
  if (
    typeof event.at !== "number" ||
    !Number.isFinite(event.at) ||
    Number.isNaN(new Date(event.at).getTime())
  ) {
    return false;
  }
  if (typeof event.sessionID !== "string" || !event.sessionID) {
    return false;
  }
  if (event.type !== "skill" && event.type !== "error") {
    return false;
  }
  if (event.skill !== undefined && typeof event.skill !== "string") {
    return false;
  }
  if (event.type === "skill" && (typeof event.skill !== "string" || !event.skill)) {
    return false;
  }
  if (event.tool !== undefined && typeof event.tool !== "string") {
    return false;
  }
  if (event.message !== undefined && typeof event.message !== "string") {
    return false;
  }
  if (event.source !== undefined && event.source !== "prompt" && event.source !== "tool") {
    return false;
  }
  return true;
}

function isValidPositiveInteger(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function positiveInteger(value: unknown, fallback: number): number {
  return isValidPositiveInteger(value) ? (value as number) : fallback;
}

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const options = (ctx.options ?? {}) as UsageOptions;
    const scope = locationScope(ctx);
    const enabled = options.enabled !== false;
    if (options.enabled !== undefined && typeof options.enabled !== "boolean") {
      recordDiagnostic(
        PLUGIN_ID,
        'Discarded invalid option "enabled" (expected a boolean); using true.',
        undefined,
        scope,
      );
    }
    const retentionDays = positiveInteger(options.retentionDays, 30);
    if (options.retentionDays !== undefined && !isValidPositiveInteger(options.retentionDays)) {
      recordDiagnostic(
        PLUGIN_ID,
        'Discarded invalid option "retentionDays" (expected a positive integer); using 30.',
        undefined,
        scope,
      );
    }
    const maxEvents = positiveInteger(options.maxEvents, 1000);
    if (options.maxEvents !== undefined && !isValidPositiveInteger(options.maxEvents)) {
      recordDiagnostic(
        PLUGIN_ID,
        'Discarded invalid option "maxEvents" (expected a positive integer); using 1000.',
        undefined,
        scope,
      );
    }
    const recordedSkills = new Map<string, number>();
    const inFlightSkills = new Map<string, Promise<boolean>>();
    let events: UsageEvent[] | null = null;
    let loadPromise: Promise<LoadResult> | null = null;
    let writeChain: Promise<void> = Promise.resolve();

    registerPluginOptions(
      PLUGIN_ID,
      {
        ...options,
        enabled,
        retentionDays,
        maxEvents,
      },
      scope,
    );

    function trim(list: UsageEvent[]): UsageEvent[] {
      const cutoff = Date.now() - retentionDays * DAY_MS;
      return list.filter((event) => event.at >= cutoff).slice(-maxEvents);
    }

    async function load(): Promise<LoadResult> {
      if (events) {
        return { ok: true, events };
      }
      if (!loadPromise) {
        loadPromise = (async (): Promise<LoadResult> => {
          try {
            const stored = await ctx.storage.get(STORAGE_KEY);
            const loaded = Array.isArray(stored) ? stored.filter(isUsageEvent) : [];
            const trimmed = trim(loaded);
            events = trimmed;
            return { ok: true, events: trimmed };
          } catch (error) {
            recordDiagnostic(PLUGIN_ID, "Usage storage read failed", error, scope);
            return { ok: false };
          } finally {
            loadPromise = null;
          }
        })();
      }
      return loadPromise;
    }

    function pruneRecordedSkills(now: number): void {
      const cutoff = now - retentionDays * DAY_MS;
      for (const [key, at] of recordedSkills) {
        if (at < cutoff) {
          recordedSkills.delete(key);
        }
      }
    }

    function record(event: UsageEvent): Promise<boolean> {
      if (!enabled) {
        return Promise.resolve(false);
      }

      let saved = false;
      const previous = writeChain;
      const next = previous
        .then(async () => {
          const loaded = await load();
          if (!loaded.ok) {
            return;
          }
          const updated = trim([...loaded.events, event]);
          await ctx.storage.set(
            STORAGE_KEY,
            updated as unknown as Parameters<typeof ctx.storage.set>[1],
          );
          events = updated;
          saved = true;
        })
        .catch((error) => {
          // Usage is advisory; a storage failure must not fail a tool call.
          recordDiagnostic(
            PLUGIN_ID,
            "Usage storage write failed; event was not recorded",
            error,
            scope,
          );
          saved = false;
        });
      writeChain = next;
      return next.then(() => saved);
    }

    async function recordSkill(
      sessionID: string,
      skill: string,
      source: "prompt" | "tool",
    ): Promise<void> {
      if (!enabled) {
        return;
      }
      const key = `${sessionID}\0${skill}`;
      for (;;) {
        pruneRecordedSkills(Date.now());
        if (recordedSkills.has(key)) {
          return;
        }
        const pending = inFlightSkills.get(key);
        if (pending) {
          if (await pending) {
            return;
          }
          continue;
        }

        const attempt = (async () => {
          const saved = await record({
            at: Date.now(),
            sessionID,
            type: "skill",
            skill,
            source,
          });
          if (saved) {
            recordedSkills.set(key, Date.now());
          }
          return saved;
        })();
        inFlightSkills.set(key, attempt);
        try {
          await attempt;
          return;
        } finally {
          if (inFlightSkills.get(key) === attempt) {
            inFlightSkills.delete(key);
          }
        }
      }
    }

    async function report(sessionID: string): Promise<void> {
      if (!enabled) {
        await ctx.session.synthetic({ sessionID, text: "Usage logging is disabled." });
        return;
      }

      await writeChain;
      const loaded = await load();
      if (!loaded.ok) {
        await ctx.session.synthetic({ sessionID, text: "Usage log could not be read." });
        return;
      }
      const list = trim(loaded.events);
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

      const errorCounts = new Map<string, number>();
      for (const event of list) {
        if (event.type !== "error") {
          continue;
        }
        const tool = event.tool ?? "tool";
        errorCounts.set(tool, (errorCounts.get(tool) ?? 0) + 1);
      }
      const toolLines = [...errorCounts.entries()]
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
        .map(([tool, count]) => `- ${tool}: ${count}`);

      const lines = [
        `Usage: ${list.length} event(s) in the local log.`,
        "Skills:",
        ...(skillLines.length > 0 ? skillLines : ["- none"]),
        "Errors by tool:",
        ...(toolLines.length > 0 ? toolLines : ["- none"]),
        "Recent errors:",
        ...(errors.length > 0 ? errors : ["- none"]),
      ];

      await ctx.session.synthetic({ sessionID, text: lines.join("\n") });
    }

    await ctx.session.hook("prompt", async (event) => {
      try {
        const prompt = (event as { prompt?: { skills?: unknown } } | null | undefined)?.prompt;
        const sessionID = (event as { sessionID?: unknown } | null | undefined)?.sessionID;
        if (!prompt || typeof prompt !== "object" || typeof sessionID !== "string" || !sessionID) {
          return;
        }
        for (const skill of getPromptSkillIDs(prompt.skills)) {
          await recordSkill(sessionID, skill, "prompt");
        }
      } catch (error) {
        recordDiagnostic(
          PLUGIN_ID,
          "Usage prompt hook failed; event was not recorded",
          error,
          scope,
        );
      }
    });

    await ctx.tool.hook("execute.after", async (event) => {
      try {
        const toolEvent = event as
          | {
              sessionID?: unknown;
              status?: unknown;
              tool?: unknown;
              input?: unknown;
              error?: unknown;
            }
          | null
          | undefined;
        const sessionID = toolEvent?.sessionID;
        if (
          !toolEvent ||
          typeof toolEvent !== "object" ||
          typeof sessionID !== "string" ||
          !sessionID
        ) {
          return;
        }

        if (toolEvent.status === "completed" && toolEvent.tool === "skill") {
          const skill = getSkillID(toolEvent.input);
          if (skill) {
            await recordSkill(sessionID, skill, "tool");
          }
          return;
        }

        if (toolEvent.status === "error") {
          const rawMessage = (toolEvent.error as { message?: unknown } | undefined)?.message;
          const message =
            typeof rawMessage === "string" && rawMessage.trim() ? rawMessage : "Tool failed";
          await record({
            at: Date.now(),
            sessionID,
            type: "error",
            tool: typeof toolEvent.tool === "string" ? toolEvent.tool : undefined,
            message: redactSecrets(message),
          });
        }
      } catch (error) {
        recordDiagnostic(PLUGIN_ID, "Usage tool hook failed; event was not recorded", error, scope);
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
            recordDiagnostic(PLUGIN_ID, "Usage command failed to build its report", error, scope);
            try {
              await ctx.session.synthetic({ sessionID, text: "[error] Usage failed." });
            } catch {
              // The command must never throw.
            }
          }
        },
      });
    });
  },
});
