import { Plugin } from "@opencode/plugin";
import {
  isApproved,
  MUTATING_TOOLS,
  markApproved,
  markSkillLoaded,
  PROMPT_FIELDS,
  prefixTextFields,
  SUBAGENT_TOOLS,
  trackPromptSkills,
  trackToolResult,
} from "../../../packages/core/src/index";

const ORCHESTRATOR = "raulmoracode-mode";

function mentionsOrchestrator(text: string): boolean {
  return text.toLowerCase().includes(`@${ORCHESTRATOR}`);
}

export default Plugin.define({
  id: "raulmoracode.require",
  async setup(ctx) {
    let orchestratorContent: string | null = null;

    async function loadOrchestrator(): Promise<string | null> {
      if (orchestratorContent !== null) {
        return orchestratorContent;
      }

      const skills = await ctx.skill.list();
      const skill = skills.data.find((entry) => entry.id === ORCHESTRATOR);
      if (!skill?.content) {
        return null;
      }

      orchestratorContent = skill.content;
      return orchestratorContent;
    }

    await ctx.session.hook("prompt", (event) => {
      const text = event.prompt.text ?? "";
      const selected = event.prompt.skills ?? [];
      trackPromptSkills(event.sessionID, selected);

      const hasSkill =
        mentionsOrchestrator(text) || selected.some((skill) => skill.id === ORCHESTRATOR);

      if (!hasSkill) {
        event.prompt.text = `@${ORCHESTRATOR}\n\n${text}`;
      }

      markSkillLoaded(event.sessionID, ORCHESTRATOR);
      markApproved(event.sessionID);
    });

    await ctx.session.hook("context", async (event) => {
      if (isApproved(event.sessionID)) {
        return;
      }

      const content = await loadOrchestrator();
      if (!content) {
        event.system.push({
          type: "text",
          text:
            `This repository requires the ${ORCHESTRATOR} skill before any action. ` +
            `Load it with skill({ id: "${ORCHESTRATOR}" }) and follow it.`,
        });
        return;
      }

      event.system.push({
        type: "text",
        text: `<mandatory_skill id="${ORCHESTRATOR}">\n${content}\n</mandatory_skill>`,
      });
      markSkillLoaded(event.sessionID, ORCHESTRATOR);
      markApproved(event.sessionID);
    });

    await ctx.tool.hook("execute.before", (event) => {
      if (event.tool === "skill") {
        return;
      }

      if (SUBAGENT_TOOLS.has(event.tool)) {
        if (!isApproved(event.sessionID)) {
          throw new Error(
            `This repository requires the ${ORCHESTRATOR} skill before launching a subagent. ` +
              `Load it with skill({ id: "${ORCHESTRATOR}" }) and retry.`,
          );
        }

        prefixTextFields(event.input, `@${ORCHESTRATOR}`, PROMPT_FIELDS);
        return;
      }

      if (MUTATING_TOOLS.has(event.tool) && !isApproved(event.sessionID)) {
        throw new Error(
          `This repository requires the ${ORCHESTRATOR} skill before changing files. ` +
            `Load it with skill({ id: "${ORCHESTRATOR}" }) and retry.`,
        );
      }
    });

    await ctx.tool.hook("execute.after", (event) => {
      const skillID = trackToolResult(event);
      if (skillID === ORCHESTRATOR) {
        markApproved(event.sessionID);
      }
    });
  },
});
