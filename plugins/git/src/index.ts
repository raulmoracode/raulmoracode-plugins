import { Plugin } from "@opencode/plugin";
import type { GitCommandInfo } from "../../../packages/core/src/index";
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
const SAFE_SUBCOMMAND = /^[A-Za-z0-9][A-Za-z0-9_-]*(?: [A-Za-z0-9][A-Za-z0-9_/-]*)*$/;

function commandLabel(info: GitCommandInfo): string {
  const subcommand = info.subcommand.trim();
  if (!subcommand) {
    return info.kind;
  }
  return SAFE_SUBCOMMAND.test(subcommand)
    ? `${info.kind} ${subcommand}`
    : `${info.kind} <redacted>`;
}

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

    registerPluginOptions(
      PLUGIN_ID,
      {
        requireForReadOnly,
        requireSafeGitForDestructive,
        remind: remindEnabled,
      },
      scope,
    );

    const remindInFlight = new Set<string>();

    async function remind(sessionID: string): Promise<void> {
      if (
        !remindEnabled ||
        hasSessionFlag(sessionID, "git.reminded") ||
        remindInFlight.has(sessionID)
      ) {
        return;
      }

      remindInFlight.add(sessionID);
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
      } finally {
        remindInFlight.delete(sessionID);
      }
    }

    await ctx.session.hook("prompt", async (event) => {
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
      await remind(sessionID);
    });

    await ctx.session.hook("context", async (event) => {
      const sessionEvent = event as { sessionID?: unknown } | null | undefined;
      const sessionID = sessionEvent?.sessionID;
      if (
        !sessionEvent ||
        typeof sessionEvent !== "object" ||
        typeof sessionID !== "string" ||
        !sessionID
      ) {
        return;
      }
      await remind(sessionID);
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
        const label = commandLabel(info);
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
