import { Plugin } from "@opencode/plugin";
import {
  getLoadedSkills,
  getSkillID,
  isOrchestrator,
  registerPluginOptions,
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

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const options = (ctx.options ?? {}) as PolicyOptions;
    const mode = options.mode === "block" ? "block" : "warn";
    const defaultSupportLimit =
      typeof options.defaultSupportLimit === "number" ? options.defaultSupportLimit : 2;
    const enforceDepth = options.enforceDepth !== false;
    const catalog = new SkillCatalog(ctx);

    registerPluginOptions(PLUGIN_ID, options);

    async function supportLimit(): Promise<number> {
      const composition = await catalog.composition(ORCHESTRATOR);
      return composition?.supportLimit?.max ?? defaultSupportLimit;
    }

    async function maxDepth(): Promise<number> {
      if (typeof options.maxDepth === "number" && options.maxDepth >= 1) {
        return Math.floor(options.maxDepth);
      }

      const composition = await catalog.composition(ORCHESTRATOR);
      return composition?.maxDepth ?? 1;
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
          return depth;
        }

        if (!parentID) {
          return depth;
        }

        depth += 1;
        current = parentID;
      }
    }

    async function hasOtherOrchestrator(
      current: readonly string[],
      skillID: string,
    ): Promise<boolean> {
      for (const loaded of current) {
        if (loaded === skillID) {
          continue;
        }
        if (isOrchestrator(await catalog.composition(loaded))) {
          return true;
        }
      }
      return false;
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

    await ctx.session.hook("prompt", (event) => {
      trackPromptSkills(event.sessionID, event.prompt.skills ?? []);
    });

    await ctx.tool.hook("execute.before", async (event) => {
      if (event.tool === "skill") {
        const skillID = getSkillID(event.input);
        if (!skillID) {
          return;
        }

        const current = getLoadedSkills(event.sessionID);
        if (current.includes(skillID)) {
          return;
        }

        const composition = await catalog.composition(skillID);
        if (isOrchestrator(composition) && (await hasOtherOrchestrator(current, skillID))) {
          throw new Error(
            "This session already has an orchestrator skill. " +
              "Do not load a second orchestrator; continue with the current one.",
          );
        }

        const primary = current.find((skill) => skill !== ORCHESTRATOR);
        if (!primary) {
          return;
        }

        const supports = current.filter((skill) => skill !== ORCHESTRATOR && skill !== primary);
        const limit = await supportLimit();
        if (supports.length + 1 <= limit) {
          return;
        }

        const message =
          `Policy: ${primary} is the primary skill and this session already has ` +
          `${supports.length} support skill(s). The orchestrator allows at most ${limit}. ` +
          "Prefer finishing this task or starting a new session instead of loading more skills.";

        if (mode === "block") {
          throw new Error(message);
        }

        await warn(event.sessionID, message);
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
      trackToolResult(event);
    });
  },
});
