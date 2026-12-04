import { Plugin } from "@opencode/plugin";
import {
  getShellCommand,
  hasLoadedSkill,
  hasSessionFlag,
  parseGitCommands,
  registerPluginOptions,
  setSessionFlag,
  trackPromptSkills,
  trackToolResult,
} from "../../../packages/core/src/index";

const PLUGIN_ID = "raulmoracode.git";
const GIT_WORKFLOW = "git-workflow";
const SAFE_GIT = "safe-git";

interface GitOptions {
  requireForReadOnly?: boolean;
  requireSafeGitForDestructive?: boolean;
  remind?: boolean;
}

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const options = (ctx.options ?? {}) as GitOptions;
    const requireForReadOnly = options.requireForReadOnly === true;
    const requireSafeGitForDestructive = options.requireSafeGitForDestructive !== false;
    const remindEnabled = options.remind !== false;

    registerPluginOptions(PLUGIN_ID, options);

    async function remind(sessionID: string): Promise<void> {
      if (!remindEnabled || hasSessionFlag(sessionID, "git.reminded")) {
        return;
      }

      setSessionFlag(sessionID, "git.reminded");
      try {
        await ctx.session.instructions.entry.put({
          sessionID,
          key: "plugin.git.policy",
          value:
            "For any git or GitHub change, load the git-workflow skill first. " +
            "For destructive git operations, load safe-git as well. " +
            "The git plugin enforces this on shell commands.",
        });
      } catch {
        // The reminder is advisory; the tool gate still enforces the skill.
      }
    }

    await ctx.session.hook("prompt", async (event) => {
      trackPromptSkills(event.sessionID, event.prompt.skills ?? []);
      await remind(event.sessionID);
    });

    await ctx.session.hook("context", async (event) => {
      await remind(event.sessionID);
    });

    await ctx.tool.hook("execute.before", (event) => {
      if (event.tool !== "shell") {
        return;
      }

      const command = getShellCommand(event.input);
      if (!command) {
        return;
      }

      for (const info of parseGitCommands(command)) {
        const needsWorkflow = info.readOnly ? requireForReadOnly : true;

        if (needsWorkflow && !hasLoadedSkill(event.sessionID, GIT_WORKFLOW)) {
          throw new Error(
            `Git command "${info.raw}" ${info.readOnly ? "is read-only" : "changes repository state"}. ` +
              `Load git-workflow with skill({ id: "${GIT_WORKFLOW}" }) and retry.`,
          );
        }

        if (
          info.destructive &&
          requireSafeGitForDestructive &&
          !hasLoadedSkill(event.sessionID, SAFE_GIT)
        ) {
          throw new Error(
            `Destructive git command "${info.raw}" also requires safe-git. ` +
              `Load it with skill({ id: "${SAFE_GIT}" }) and retry.`,
          );
        }
      }
    });

    await ctx.tool.hook("execute.after", (event) => {
      trackToolResult(event);
    });
  },
});
