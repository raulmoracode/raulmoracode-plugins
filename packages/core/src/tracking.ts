import { markPromptSkills, markSkillLoaded } from "./session-store.js";
import { getSkillID } from "./tool-input.js";

export function trackPromptSkills(sessionID: string, skills: unknown): string[] {
  return markPromptSkills(sessionID, skills);
}

export interface ToolResultEvent {
  readonly tool: string;
  readonly sessionID: string;
  readonly status: "completed" | "error";
  readonly input: unknown;
}

export function trackToolResult(event: ToolResultEvent): string | null {
  if (event.tool !== "skill" || event.status !== "completed") {
    return null;
  }

  const skillID = getSkillID(event.input);
  if (!skillID) {
    return null;
  }

  return markSkillLoaded(event.sessionID, skillID) ? skillID : null;
}
