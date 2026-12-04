import { Plugin } from "@opencode/plugin";

// The prompt hook cannot reject a message with a custom error, so this adds the
// orchestrator skill to every prompt. The context hook covers child sessions
// (subagents), which do not always pass through the prompt hook. The tool hook
// gates subagent launches and file changes.
const ORCHESTRATOR = "raulmoracode-mode";
const MUTATING_TOOLS = new Set(["write", "edit", "apply_patch"]);
const SUBAGENT_TOOLS = new Set(["subagent", "task"]);
const PROMPT_FIELDS = ["prompt", "task", "message"];

function mentionsOrchestrator(text: string): boolean {
  return text.toLowerCase().includes(`@${ORCHESTRATOR}`);
}

function withOrchestrator(input: unknown): void {
  if (!input || typeof input !== "object") {
    return;
  }

  const record = input as Record<string, unknown>;
  for (const field of PROMPT_FIELDS) {
    const value = record[field];
    if (typeof value === "string" && !mentionsOrchestrator(value)) {
      record[field] = `@${ORCHESTRATOR}\n\n${value}`;
    }
  }
}

export default Plugin.define({
  id: "raulmoracode.require-orchestrator",
  async setup(ctx) {
    const approved = new Set<string>();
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
      const hasSkill =
        mentionsOrchestrator(text) || selected.some((skill) => skill.id === ORCHESTRATOR);

      if (!hasSkill) {
        event.prompt.text = `@${ORCHESTRATOR}\n\n${text}`;
      }

      approved.add(event.sessionID);
    });

    await ctx.session.hook("context", async (event) => {
      if (approved.has(event.sessionID)) {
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
      approved.add(event.sessionID);
    });

    await ctx.tool.hook("execute.before", (event) => {
      if (event.tool === "skill") {
        const input = event.input as { id?: unknown };
        if (input?.id === ORCHESTRATOR) {
          approved.add(event.sessionID);
        }
        return;
      }

      if (SUBAGENT_TOOLS.has(event.tool)) {
        if (!approved.has(event.sessionID)) {
          throw new Error(
            `This repository requires the ${ORCHESTRATOR} skill before launching a subagent. ` +
              `Load it with skill({ id: "${ORCHESTRATOR}" }) and retry.`,
          );
        }

        withOrchestrator(event.input);
        return;
      }

      if (MUTATING_TOOLS.has(event.tool) && !approved.has(event.sessionID)) {
        throw new Error(
          `This repository requires the ${ORCHESTRATOR} skill before changing files. ` +
            `Load it with skill({ id: "${ORCHESTRATOR}" }) and retry.`,
        );
      }
    });
  },
});
