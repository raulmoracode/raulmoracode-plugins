import { Plugin } from "@opencode/plugin";
import {
  getPromptSkillIDs,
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

export default Plugin.define({
  id: "raulmoracode.require",
  async setup(ctx) {
    const scope = locationScope(ctx);
    let orchestratorContent: string | null = null;
    let orchestratorPromise: Promise<string | null> | null = null;
    let generation = 0;
    const injecting = new Set<string>();

    function invalidateOrchestrator(): void {
      generation += 1;
      orchestratorContent = null;
      orchestratorPromise = null;
    }

    async function loadOrchestrator(): Promise<string | null> {
      if (orchestratorContent !== null) {
        return orchestratorContent;
      }
      if (orchestratorPromise) {
        return orchestratorPromise;
      }

      const epoch = generation;
      const pending = (async () => {
        try {
          const skills = await ctx.skill.list();
          const data = skills?.data;
          if (!Array.isArray(data)) {
            recordDiagnostic(
              PLUGIN_ID,
              `Could not load the skill catalog for ${ORCHESTRATOR}; failing closed`,
              new Error("catalog data is not an array"),
              scope,
            );
            return null;
          }
          const skill = data.find(
            (entry) =>
              entry !== null &&
              typeof entry === "object" &&
              (entry as { id?: unknown }).id === ORCHESTRATOR,
          );
          if (!skill) {
            return null;
          }
          const content = (skill as { content?: unknown }).content;
          if (typeof content !== "string" || content.trim().length === 0) {
            recordDiagnostic(
              PLUGIN_ID,
              `Could not load the skill catalog for ${ORCHESTRATOR}; failing closed`,
              new Error("orchestrator skill has empty or invalid content"),
              scope,
            );
            return null;
          }
          if (epoch === generation) {
            orchestratorContent = content;
          }
          return content;
        } catch (error) {
          recordDiagnostic(
            PLUGIN_ID,
            `Could not load the skill catalog for ${ORCHESTRATOR}; failing closed`,
            error,
            scope,
          );
          return null;
        }
      })();
      if (epoch === generation) {
        orchestratorPromise = pending;
      }
      try {
        return await pending;
      } finally {
        if (orchestratorPromise === pending) {
          orchestratorPromise = null;
        }
      }
    }

    await ctx.session.hook("prompt", async (event) => {
      invalidateOrchestrator();
      const prompt = (event as { prompt?: { text?: unknown; skills?: unknown } } | null | undefined)
        ?.prompt;
      if (!prompt || typeof prompt !== "object") {
        return;
      }
      const text = typeof prompt.text === "string" ? prompt.text : "";

      const hasSkill =
        mentionsSkill(text, ORCHESTRATOR) ||
        getPromptSkillIDs(prompt.skills).includes(ORCHESTRATOR);

      if (!hasSkill) {
        prompt.text = `@${ORCHESTRATOR}\n\n${text}`;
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
