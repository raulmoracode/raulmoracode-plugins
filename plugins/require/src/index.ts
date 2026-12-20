import { Plugin } from "@opencode/plugin";
import {
  getSkillID,
  isApproved,
  locationScope,
  MUTATING_TOOLS,
  markApproved,
  markSkillLoaded,
  mentionsSkill,
  PROMPT_FIELDS,
  prefixTextFields,
  recordDiagnostic,
  SUBAGENT_TOOLS,
  trackToolResult,
} from "../../../packages/core/src/index";

const ORCHESTRATOR = "raulmoracode-mode";
const PLUGIN_ID = "raulmoracode.require";

function mentionsOrchestrator(text: string): boolean {
  return mentionsSkill(text, ORCHESTRATOR);
}

export default Plugin.define({
  id: "raulmoracode.require",
  async setup(ctx) {
    const scope = locationScope(ctx);
    let orchestratorContent: string | null = null;
    let orchestratorPromise: Promise<string | null> | null = null;
    const injecting = new Set<string>();

    async function loadOrchestrator(): Promise<string | null> {
      if (orchestratorContent !== null) {
        return orchestratorContent;
      }
      if (orchestratorPromise) {
        return orchestratorPromise;
      }

      orchestratorPromise = (async () => {
        try {
          const skills = await ctx.skill.list();
          const entries = Array.isArray(skills?.data) ? skills.data : [];
          const skill = entries.find((entry) => entry.id === ORCHESTRATOR);
          if (!skill?.content) {
            return null;
          }
          orchestratorContent = skill.content;
          return orchestratorContent;
        } catch (error) {
          recordDiagnostic(
            PLUGIN_ID,
            `Could not load the skill catalog for ${ORCHESTRATOR}; failing closed`,
            error,
            scope,
          );
          return null;
        } finally {
          orchestratorPromise = null;
        }
      })();
      return orchestratorPromise;
    }

    await ctx.session.hook("prompt", async (event) => {
      orchestratorContent = null;
      const text = event.prompt.text ?? "";
      const selected = event.prompt.skills ?? [];

      const hasSkill =
        mentionsOrchestrator(text) || selected.some((skill) => skill.id === ORCHESTRATOR);

      if (!hasSkill) {
        event.prompt.text = `@${ORCHESTRATOR}\n\n${text}`;
      }

      const content = await loadOrchestrator();
      if (content) {
        markSkillLoaded(event.sessionID, ORCHESTRATOR);
        markApproved(event.sessionID);
      }
    });

    await ctx.session.hook("context", async (event) => {
      if (isApproved(event.sessionID) || injecting.has(event.sessionID)) {
        return;
      }
      injecting.add(event.sessionID);

      try {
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
      } finally {
        injecting.delete(event.sessionID);
      }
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
      trackToolResult(event);
      if (
        event.tool === "skill" &&
        event.status === "completed" &&
        getSkillID(event.input) === ORCHESTRATOR
      ) {
        markApproved(event.sessionID);
      }
    });
  },
});
