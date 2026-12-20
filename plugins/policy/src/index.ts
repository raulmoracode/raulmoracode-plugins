import { Plugin } from "@opencode/plugin";
import {
  getLoadedSkills,
  getPendingSkills,
  getPromptSkillIDs,
  getSkillID,
  hasLoadedSkill,
  isOrchestrator,
  locationScope,
  registerPluginOptions,
  releasePendingSkill,
  reserveSkill,
  SkillCatalog,
  SUBAGENT_TOOLS,
  trackPromptSkills,
  trackToolResult,
} from "../../../packages/core/src/index";

const ORCHESTRATOR = "raulmoracode-mode";
const PLUGIN_ID = "raulmoracode.policy";

interface PolicyOptions {
  mode?: "warn" | "block";
  defaultSupportLimit?: number;
  maxDepth?: number;
  enforceDepth?: boolean;
}

function nonNegativeInteger(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : fallback;
}

function optionalNonNegativeInteger(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function budgetMessage(primary: string, existingSupports: number, limit: number): string {
  return (
    `Policy: ${primary} is the primary skill and this session already has ` +
    `${existingSupports} support skill(s). The orchestrator allows at most ${limit}. ` +
    "Prefer finishing this task or starting a new session instead of loading more skills."
  );
}

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const options = (ctx.options ?? {}) as PolicyOptions;
    const mode = options.mode === "block" ? "block" : "warn";
    const defaultSupportLimit = nonNegativeInteger(options.defaultSupportLimit, 2);
    const configuredMaxDepth = optionalNonNegativeInteger(options.maxDepth);
    const enforceDepth = options.enforceDepth !== false;
    const catalog = new SkillCatalog(ctx);

    const scope = locationScope(ctx);
    registerPluginOptions(
      PLUGIN_ID,
      {
        ...options,
        mode,
        defaultSupportLimit,
        enforceDepth,
        ...(configuredMaxDepth === null ? {} : { maxDepth: configuredMaxDepth }),
      },
      scope,
    );

    async function supportLimit(): Promise<number> {
      const composition = await catalog.composition(ORCHESTRATOR);
      return composition?.supportLimit?.max ?? defaultSupportLimit;
    }

    async function maxDepth(): Promise<number> {
      if (configuredMaxDepth !== null) {
        return configuredMaxDepth;
      }

      const composition = await catalog.composition(ORCHESTRATOR);
      return composition?.maxDepth ?? 1;
    }

    async function orchestratorIDs(ids: readonly string[]): Promise<Set<string>> {
      const orchestrators = new Set<string>();
      for (const id of new Set(ids)) {
        if (id === ORCHESTRATOR || isOrchestrator(await catalog.composition(id))) {
          orchestrators.add(id);
        }
      }
      return orchestrators;
    }

    async function sessionDepth(sessionID: string): Promise<number> {
      let depth = 0;
      let current = sessionID;
      const seen = new Set<string>();

      while (true) {
        if (seen.has(current)) {
          return depth;
        }
        seen.add(current);

        let parentID: string | undefined;
        try {
          const session = await ctx.session.get({ sessionID: current });
          parentID = session.parentID;
        } catch {
          // Session lookup is advisory: if the parent chain cannot be read, fail open.
          return depth;
        }

        if (!parentID) {
          return depth;
        }

        depth += 1;
        current = parentID;
      }
    }

    async function warn(sessionID: string, message: string): Promise<void> {
      try {
        await ctx.session.instructions.entry.put({
          sessionID,
          key: "plugin.policy.warning",
          value: message,
        });
      } catch {
        // Instructions are advisory; never fail a tool call because a warning could not be stored.
      }
    }

    await ctx.session.hook("prompt", async (event) => {
      catalog.invalidate();
      const selectedIDs = [...new Set(getPromptSkillIDs(event.prompt.skills))];
      const current = getLoadedSkills(event.sessionID);
      const currentSet = new Set(current);
      const known = new Set([...current, ...getPendingSkills(event.sessionID)]);
      const additions = selectedIDs.filter((id) => !currentSet.has(id));

      if (additions.length === 0) {
        trackPromptSkills(event.sessionID, event.prompt.skills ?? []);
        return;
      }

      const releases: Array<() => void> = [];
      for (const id of additions) {
        if (!known.has(id)) {
          releases.push(reserveSkill(event.sessionID, id));
          known.add(id);
        }
      }

      try {
        const planned: string[] = [];
        const seen = new Set<string>();
        for (const id of [...current, ...getPendingSkills(event.sessionID)]) {
          if (!seen.has(id)) {
            seen.add(id);
            planned.push(id);
          }
        }

        const orchestrators = await orchestratorIDs(planned);
        const plannedOrchestrators = planned.filter((id) => orchestrators.has(id));
        if (plannedOrchestrators.length > 1) {
          throw new Error(
            "This session already has an orchestrator skill. " +
              "Do not load a second orchestrator; continue with the current one.",
          );
        }

        const nonOrchestrators = planned.filter((id) => !orchestrators.has(id));
        if (nonOrchestrators.length > 1) {
          const supports = nonOrchestrators.slice(1);
          const limit = await supportLimit();
          if (supports.length > limit) {
            const newIDSet = new Set(additions);
            const newSupports = nonOrchestrators.slice(1).filter((id) => newIDSet.has(id)).length;
            const existingSupports = Math.max(0, supports.length - newSupports);
            const message = budgetMessage(nonOrchestrators[0], existingSupports, limit);
            if (mode === "block") {
              throw new Error(message);
            }
            await warn(event.sessionID, message);
          }
        }

        trackPromptSkills(event.sessionID, event.prompt.skills ?? []);
      } finally {
        for (const release of releases) {
          release();
        }
      }
    });

    await ctx.tool.hook("execute.before", async (event) => {
      if (event.tool === "skill") {
        const skillID = getSkillID(event.input);
        if (!skillID || hasLoadedSkill(event.sessionID, skillID)) {
          return;
        }

        // Reserve synchronously before any await so parallel skill calls cannot both
        // admit against the same stale loaded-skill snapshot.
        const release = reserveSkill(event.sessionID, skillID);
        let admitted = false;

        try {
          const current = getLoadedSkills(event.sessionID);
          const pending = getPendingSkills(event.sessionID);
          const planned: string[] = [];
          const seen = new Set<string>();
          for (const id of [...current, ...pending]) {
            if (!seen.has(id)) {
              seen.add(id);
              planned.push(id);
            }
          }

          const orchestrators = await orchestratorIDs(planned);
          if (orchestrators.has(skillID)) {
            const other = planned.find((id) => id !== skillID && orchestrators.has(id));
            if (other) {
              throw new Error(
                "This session already has an orchestrator skill. " +
                  "Do not load a second orchestrator; continue with the current one.",
              );
            }
          }

          const nonOrchestrators = planned.filter((id) => !orchestrators.has(id));
          if (nonOrchestrators.length > 1) {
            const primary = nonOrchestrators[0];
            const supports = nonOrchestrators.slice(1);
            const limit = await supportLimit();
            if (supports.length > limit) {
              const existingSupports = supports.filter((id) => id !== skillID).length;
              const message = budgetMessage(primary, existingSupports, limit);
              if (mode === "block") {
                throw new Error(message);
              }
              await warn(event.sessionID, message);
            }
          }

          admitted = true;
        } finally {
          if (!admitted) {
            release();
          }
        }
        return;
      }

      if (SUBAGENT_TOOLS.has(event.tool) && enforceDepth) {
        const limit = await maxDepth();
        const depth = await sessionDepth(event.sessionID);

        if (depth + 1 > limit) {
          throw new Error(
            `This session is at depth ${depth}; max-depth is ${limit}. ` +
              "Do not launch another subagent from this session.",
          );
        }
      }
    });

    await ctx.tool.hook("execute.after", (event) => {
      const skillID = event.tool === "skill" ? getSkillID(event.input) : null;
      trackToolResult(event);
      if (skillID) {
        releasePendingSkill(event.sessionID, skillID);
      }
    });
  },
});
