import { Plugin } from "@opencode/plugin";
import {
  hasLoadedSkill,
  MUTATING_TOOLS,
  matchGlob,
  registerPluginOptions,
  relativeToolPath,
  SkillCatalog,
  trackPromptSkills,
  trackToolResult,
} from "../../../packages/core/src/index";

const PLUGIN_ID = "raulmoracode.path";

export interface PathRule {
  glob: string;
  skill: string;
}

interface PathOptions {
  mode?: "warn" | "block";
  rules?: PathRule[];
}

function normalizeRules(value: unknown): PathRule[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") {
      return [];
    }
    const rule = entry as { glob?: unknown; skill?: unknown };
    if (typeof rule.glob !== "string" || typeof rule.skill !== "string") {
      return [];
    }
    return [{ glob: rule.glob, skill: rule.skill }];
  });
}

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const options = (ctx.options ?? {}) as PathOptions;
    const mode = options.mode === "block" ? "block" : "warn";
    const rules = normalizeRules(options.rules);
    const catalog = new SkillCatalog(ctx);

    registerPluginOptions(PLUGIN_ID, { mode, rules });

    async function warn(sessionID: string, message: string): Promise<void> {
      try {
        await ctx.session.instructions.entry.put({
          sessionID,
          key: "plugin.path.warning",
          value: message,
        });
      } catch {
        // A warning must never block a write by itself.
      }
    }

    await ctx.session.hook("prompt", (event) => {
      trackPromptSkills(event.sessionID, event.prompt.skills ?? []);
    });

    await ctx.tool.hook("execute.before", async (event) => {
      if (!MUTATING_TOOLS.has(event.tool)) {
        return;
      }

      const filePath = relativeToolPath(event.input, ctx.location.directory);
      if (!filePath) {
        return;
      }

      const rule = rules.find((entry) => matchGlob(filePath, entry.glob));
      if (!rule) {
        return;
      }

      if (hasLoadedSkill(event.sessionID, rule.skill)) {
        return;
      }

      const knownSkill = await catalog.get(rule.skill);
      const message = knownSkill
        ? `This file matches ${rule.glob} and requires the ${rule.skill} skill. ` +
          `Load it with skill({ id: "${rule.skill}" }) and retry.`
        : `Path rule ${rule.glob} references unknown skill ${rule.skill}. ` +
          "Update .opencode/opencode.json or the path plugin options.";

      if (mode === "block" && knownSkill) {
        throw new Error(message);
      }

      await warn(event.sessionID, message);
    });

    await ctx.tool.hook("execute.after", (event) => {
      trackToolResult(event);
    });
  },
});
