import { Plugin } from "@opencode/plugin";
import {
  getPluginOptions,
  parseComposition,
  registerPluginOptions,
} from "../../../packages/core/src/index";

const PLUGIN_ID = "raulmoracode.doctor";
const COMPOSITION_HEADING = /##\s+Composition\b/i;

interface DoctorOptions {
  requiredSkills?: string[];
}

interface PathOptions {
  rules?: Array<{ glob: string; skill: string }>;
}

interface PolicyOptions {
  mode?: string;
}

interface DoctorIssue {
  level: "ok" | "warn" | "error";
  message: string;
}

function format(issues: readonly DoctorIssue[]): string {
  return issues.map((issue) => `[${issue.level}] ${issue.message}`).join("\n");
}

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const options = (ctx.options ?? {}) as DoctorOptions;
    const requiredSkills = Array.isArray(options.requiredSkills)
      ? options.requiredSkills
      : ["raulmoracode-mode"];

    registerPluginOptions(PLUGIN_ID, options);

    async function run(): Promise<string> {
      const issues: DoctorIssue[] = [];
      const skills = (await ctx.skill.list()).data;
      const counts = new Map<string, number>();

      for (const skill of skills) {
        counts.set(skill.id, (counts.get(skill.id) ?? 0) + 1);

        if (!skill.content?.trim()) {
          issues.push({ level: "error", message: `Skill ${skill.id} has no content.` });
          continue;
        }

        if (COMPOSITION_HEADING.test(skill.content) && !parseComposition(skill.content)) {
          issues.push({
            level: "error",
            message: `Skill ${skill.id} has a malformed composition block.`,
          });
        }
      }

      for (const [id, count] of counts) {
        if (count > 1) {
          issues.push({ level: "error", message: `Skill ${id} appears ${count} times.` });
        }
      }

      for (const required of requiredSkills) {
        if (!counts.has(required)) {
          issues.push({ level: "error", message: `Required skill ${required} is missing.` });
        }
      }

      const pathOptions = getPluginOptions<PathOptions>("raulmoracode.path");
      const rules = pathOptions?.rules ?? [];
      for (const rule of rules) {
        if (!counts.has(rule.skill)) {
          issues.push({
            level: "error",
            message: `Path rule ${rule.glob} references unknown skill ${rule.skill}.`,
          });
        }
      }

      const policyOptions = getPluginOptions<PolicyOptions>("raulmoracode.policy");
      const plugins = (await ctx.plugin.list()).data;
      const active = plugins.map((plugin) => plugin.id ?? "local").join(", ") || "none";

      issues.push({
        level: "ok",
        message:
          `Skills: ${skills.length}. Plugins: ${active}. ` +
          `Policy mode: ${policyOptions?.mode ?? "default"}. Path rules: ${rules.length}.`,
      });

      if (!issues.some((issue) => issue.level === "error")) {
        issues.push({ level: "ok", message: "No issues found." });
      }

      return format(issues);
    }

    await ctx.command.transform((editor) => {
      editor.add({
        name: "doctor",
        description: "Validate the skill catalog and plugin configuration",
        execute: async ({ sessionID }) => {
          let report: string;
          try {
            report = await run();
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            report = `[error] Doctor failed: ${message}`;
          }
          await ctx.session.synthetic({ sessionID, text: report });
        },
      });
    });
  },
});
