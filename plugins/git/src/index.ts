import { Plugin } from "@opencode/plugin";
import {
  getShellCommand,
  hasLoadedSkill,
  hasSessionFlag,
  locationScope,
  parseGitCommands,
  recordDiagnostic,
  registerPluginOptions,
  setSessionFlag,
  trackPromptSkills,
  trackToolResult,
} from "../../../packages/core/src/index";

const PLUGIN_ID = "raulmoracode.git";
const GIT_WORKFLOW = "git-workflow";
const GIT_SAFE = "git-safe";

interface GitOptions {
  requireForReadOnly?: boolean;
  requireSafeGitForDestructive?: boolean;
  remind?: boolean;
}

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const options = (ctx.options ?? {}) as GitOptions;
    const scope = locationScope(ctx);
    const requireForReadOnly = options.requireForReadOnly === true;
    if (
      options.requireForReadOnly !== undefined &&
      typeof options.requireForReadOnly !== "boolean"
    ) {
      recordDiagnostic(
        PLUGIN_ID,
        'Discarded invalid option "requireForReadOnly" (expected a boolean); using false.',
        undefined,
        scope,
      );
    }
    const requireSafeGitForDestructive = options.requireSafeGitForDestructive !== false;
    if (
      options.requireSafeGitForDestructive !== undefined &&
      typeof options.requireSafeGitForDestructive !== "boolean"
    ) {
      recordDiagnostic(
        PLUGIN_ID,
        'Discarded invalid option "requireSafeGitForDestructive" (expected a boolean); using true.',
        undefined,
        scope,
      );
    }
    const remindEnabled = options.remind !== false;
    if (options.remind !== undefined && typeof options.remind !== "boolean") {
      recordDiagnostic(
        PLUGIN_ID,
        'Discarded invalid option "remind" (expected a boolean); using true.',
        undefined,
        scope,
      );
    }

    registerPluginOptions(PLUGIN_ID, options, scope);

    async function remind(sessionID: string): Promise<void> {
      if (!remindEnabled || hasSessionFlag(sessionID, "git.reminded")) {
        return;
      }

      try {
        await ctx.session.instructions.entry.put({
          sessionID,
          key: "plugin.git.policy",
          value:
            "For any git or GitHub change, load the git-workflow skill first. " +
            "For destructive git operations, load git-safe as well. " +
            "The git plugin enforces this on shell commands.",
        });
        setSessionFlag(sessionID, "git.reminded");
      } catch (error) {
        // The reminder is advisory; retry on the next prompt/context event.
        recordDiagnostic(
          PLUGIN_ID,
          "Could not store the git reminder instruction; will retry",
          error,
          scope,
        );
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
        const label = `${info.kind} ${info.subcommand}`.trim();
        const needsWorkflow = info.readOnly ? requireForReadOnly : true;

        if (needsWorkflow && !hasLoadedSkill(event.sessionID, GIT_WORKFLOW)) {
          throw new Error(
            `Git command "${label}" ${info.readOnly ? "is read-only" : "changes repository state"}. ` +
              `Load git-workflow with skill({ id: "${GIT_WORKFLOW}" }) and retry.`,
          );
        }

        if (
          info.destructive &&
          requireSafeGitForDestructive &&
          !hasLoadedSkill(event.sessionID, GIT_SAFE)
        ) {
          throw new Error(
            `Destructive git command "${label}" also requires git-safe. ` +
              `Load it with skill({ id: "${GIT_SAFE}" }) and retry.`,
          );
        }
      }
    });

    await ctx.tool.hook("execute.after", (event) => {
      trackToolResult(event);
    });
  },
});
