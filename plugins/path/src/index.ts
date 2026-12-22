import { Plugin } from "@opencode/plugin";
import {
  hasLoadedSkill,
  locationScope,
  MUTATING_TOOLS,
  matchGlob,
  recordDiagnostic,
  registerPluginOptions,
  relativeToolPaths,
  SkillCatalog,
  trackPromptSkills,
  trackToolResult,
} from "../../../packages/core/src/index";

const PLUGIN_ID = "raulmoracode.path";

interface PathRule {
  glob: string;
  skill: string;
}

interface PathOptions {
  mode?: "warn" | "block";
  rules?: PathRule[];
}

interface NormalizedRules {
  rules: PathRule[];
  invalidRules: string[];
}

function normalizeRules(value: unknown): NormalizedRules {
  if (value === undefined) {
    return { rules: [], invalidRules: [] };
  }
  if (!Array.isArray(value)) {
    return { rules: [], invalidRules: ["Path rules must be an array."] };
  }

  const rules: PathRule[] = [];
  const invalidRules: string[] = [];

  value.forEach((entry, index) => {
    if (!entry || typeof entry !== "object") {
      invalidRules.push(`Path rule #${index + 1} is invalid: expected an object.`);
      return;
    }
    const rule = entry as { glob?: unknown; skill?: unknown };
    if (
      typeof rule.glob !== "string" ||
      !rule.glob.trim() ||
      typeof rule.skill !== "string" ||
      !rule.skill.trim()
    ) {
      invalidRules.push(
        `Path rule #${index + 1} is invalid: expected non-empty string glob and skill.`,
      );
      return;
    }
    rules.push({ glob: rule.glob.trim(), skill: rule.skill.trim() });
  });

  return { rules, invalidRules };
}

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const options = (ctx.options ?? {}) as PathOptions;
    const scope = locationScope(ctx);
    const mode = options.mode === "block" ? "block" : "warn";
    if (options.mode !== undefined && options.mode !== "warn" && options.mode !== "block") {
      recordDiagnostic(
        PLUGIN_ID,
        'Discarded invalid option "mode" (expected "warn" or "block"); using "warn".',
        undefined,
        scope,
      );
    }
    const { rules, invalidRules } = normalizeRules(options.rules);
    const catalog = new SkillCatalog(ctx, PLUGIN_ID);

    registerPluginOptions(PLUGIN_ID, { mode, rules, invalidRules }, scope);

    async function warn(sessionID: string, message: string): Promise<void> {
      try {
        await ctx.session.instructions.entry.put({
          sessionID,
          key: "plugin.path.warning",
          value: message,
        });
      } catch (error) {
        // A warning must never block a write by itself.
        recordDiagnostic(PLUGIN_ID, "Could not store path warning instruction", error, scope);
      }
    }

    await ctx.session.hook("prompt", (event) => {
      catalog.invalidate();
      const promptEvent = event as { sessionID?: unknown; prompt?: unknown } | null | undefined;
      const sessionID = promptEvent?.sessionID;
      if (
        !promptEvent ||
        typeof promptEvent !== "object" ||
        typeof sessionID !== "string" ||
        !sessionID
      ) {
        return;
      }
      const prompt = promptEvent.prompt;
      if (!prompt || typeof prompt !== "object") {
        return;
      }
      trackPromptSkills(sessionID, (prompt as { skills?: unknown }).skills ?? []);
    });

    await ctx.tool.hook("execute.before", async (event) => {
      if (!MUTATING_TOOLS.has(event.tool)) {
        return;
      }

      const filePaths = relativeToolPaths(event.input, ctx.location.directory);
      if (filePaths.length === 0) {
        return;
      }

      const matchedRules: PathRule[] = [];
      const seenRules = new Set<PathRule>();
      for (const filePath of filePaths) {
        const rule = rules.find((entry) => matchGlob(filePath, entry.glob));
        if (rule && !seenRules.has(rule)) {
          seenRules.add(rule);
          matchedRules.push(rule);
        }
      }
      if (matchedRules.length === 0) {
        return;
      }

      const warnings: string[] = [];
      for (const rule of matchedRules) {
        if (hasLoadedSkill(event.sessionID, rule.skill)) {
          continue;
        }

        const knownSkill = await catalog.get(rule.skill);
        const message = knownSkill
          ? `This file matches ${rule.glob} and requires the ${rule.skill} skill. ` +
            `Load it with skill({ id: "${rule.skill}" }) and retry.`
          : `Path rule ${rule.glob} references unknown skill ${rule.skill}. ` +
            "Update .opencode/opencode.json or the path plugin options.";

        if (mode === "block" && knownSkill) {
          if (warnings.length > 0) {
            await warn(event.sessionID, warnings.join("\n"));
          }
          throw new Error(message);
        }

        warnings.push(message);
      }

      if (warnings.length > 0) {
        await warn(event.sessionID, warnings.join("\n"));
      }
    });

    await ctx.tool.hook("execute.after", (event) => {
      trackToolResult(event);
    });
  },
});
