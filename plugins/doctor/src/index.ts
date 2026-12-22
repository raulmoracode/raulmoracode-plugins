import { Plugin } from "@opencode/plugin";
import {
  getDiagnostics,
  getPluginOptions,
  locationScope,
  parseComposition,
  recordDiagnostic,
  registerPluginOptions,
} from "../../../packages/core/src/index";

const PLUGIN_ID = "raulmoracode.doctor";
const COMPOSITION_HEADING = /^##\s+Composition\b/im;

interface DoctorOptions {
  requiredSkills?: string[];
}

interface PathOptions {
  rules?: Array<{ glob: string; skill: string }>;
  invalidRules?: string[];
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
    const scope = locationScope(ctx);
    const rawRequiredSkills = options.requiredSkills;
    const requiredSkills = Array.isArray(rawRequiredSkills)
      ? rawRequiredSkills.filter((skill): skill is string => typeof skill === "string")
      : ["raulmoracode-mode"];
    if (rawRequiredSkills !== undefined && !Array.isArray(rawRequiredSkills)) {
      recordDiagnostic(
        PLUGIN_ID,
        'Discarded invalid option "requiredSkills" (expected an array of strings); using ["raulmoracode-mode"].',
        undefined,
        scope,
      );
    } else if (Array.isArray(rawRequiredSkills)) {
      const ignored = rawRequiredSkills.filter((skill) => typeof skill !== "string").length;
      if (ignored > 0) {
        recordDiagnostic(
          PLUGIN_ID,
          `Discarded ${ignored} non-string "requiredSkills" entr${ignored === 1 ? "y" : "ies"}.`,
          undefined,
          scope,
        );
      }
    }

    registerPluginOptions(PLUGIN_ID, { requiredSkills }, scope);

    async function run(): Promise<string> {
      const issues: DoctorIssue[] = [];
      const listed = (await ctx.skill.list())?.data;
      const skills = Array.isArray(listed) ? listed : [];
      if (!Array.isArray(listed)) {
        issues.push({ level: "error", message: "Skill catalog did not return a list." });
      }
      const counts = new Map<string, number>();

      for (const skill of skills) {
        if (!skill || typeof skill.id !== "string") {
          issues.push({ level: "error", message: "Skill catalog contains an invalid entry." });
          continue;
        }
        counts.set(skill.id, (counts.get(skill.id) ?? 0) + 1);

        if (typeof skill.content !== "string" || !skill.content.trim()) {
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

      const pathOptions = getPluginOptions<PathOptions>("raulmoracode.path", scope);
      const rules = pathOptions?.rules ?? [];
      for (const message of pathOptions?.invalidRules ?? []) {
        issues.push({ level: "error", message });
      }
      for (const rule of rules) {
        if (!counts.has(rule.skill)) {
          issues.push({
            level: "error",
            message: `Path rule ${rule.glob} references unknown skill ${rule.skill}.`,
          });
        }
      }

      const policyOptions = getPluginOptions<PolicyOptions>("raulmoracode.policy", scope);
      const diagnostics = getDiagnostics(scope);
      for (const entry of diagnostics) {
        issues.push({
          level: "warn",
          message: `${entry.pluginID}: ${entry.message}${entry.count > 1 ? ` (${entry.count} times)` : ""}`,
        });
      }
      const plugins = (await ctx.plugin.list()).data;
      const active = plugins.map((plugin) => plugin.id ?? "local").join(", ") || "none";

      issues.push({
        level: "ok",
        message:
          `Skills: ${skills.length}. Plugins: ${active}. ` +
          `Policy mode: ${policyOptions?.mode ?? "default"}. Path rules: ${rules.length}.`,
      });

      if (!issues.some((issue) => issue.level === "error" || issue.level === "warn")) {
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
          try {
            await ctx.session.synthetic({ sessionID, text: report });
          } catch {
            // The command must never throw.
          }
        },
      });
    });
  },
});
