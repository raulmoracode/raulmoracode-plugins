import { isRecord, readString } from "./shared";

export const MAX_SKILLS = 20;

export interface SkillRef {
  readonly id?: string;
  readonly name: string;
}

export interface SkillsState {
  readonly skills: readonly SkillRef[];
  readonly turnID?: string;
}

export function emptyState(): SkillsState {
  return { skills: [] };
}

export function parseSkill(value: unknown): SkillRef | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const name = readString(value.name) ?? readString(value.skill);
  if (!name) {
    return undefined;
  }
  const id = readString(value.skill) ?? readString(value.id);
  return id ? { id, name } : { name };
}

export function parseActivation(
  data: unknown,
): { readonly sessionID: string; readonly skill: SkillRef } | undefined {
  if (!isRecord(data) || typeof data.sessionID !== "string") {
    return undefined;
  }
  const skill = parseSkill(data);
  if (!skill) {
    return undefined;
  }
  return { sessionID: data.sessionID, skill };
}

export type SessionActivity = "active" | "inactive";

export interface SessionStatusEvent {
  readonly sessionID: string;
  readonly activity: SessionActivity;
  readonly executionStarted: boolean;
}

export function parseSessionStatus(
  eventName: string,
  data: unknown,
): SessionStatusEvent | undefined {
  if (!isRecord(data)) {
    return undefined;
  }
  const sessionID = readString(data.sessionID);
  if (!sessionID) {
    return undefined;
  }
  switch (eventName) {
    case "session.status": {
      if (!isRecord(data.status)) {
        return undefined;
      }
      const type = readString(data.status.type);
      if (type === "idle") {
        return { sessionID, activity: "inactive", executionStarted: false };
      }
      if (type === "busy" || type === "retry") {
        return { sessionID, activity: "active", executionStarted: false };
      }
      return undefined;
    }
    case "session.idle":
      return { sessionID, activity: "inactive", executionStarted: false };
    case "session.execution.started":
      return { sessionID, activity: "active", executionStarted: true };
    case "session.execution.succeeded":
    case "session.execution.failed":
    case "session.execution.interrupted":
      return { sessionID, activity: "inactive", executionStarted: false };
    default:
      return undefined;
  }
}

export function addSkill(state: SkillsState, value: unknown): SkillsState {
  const skill = parseSkill(value);
  if (!skill) {
    return state;
  }
  const index = state.skills.findIndex((entry) => entry.name === skill.name);
  if (index >= 0) {
    const existing = state.skills[index];
    if (existing && !existing.id && skill.id) {
      const skills = state.skills.slice();
      skills[index] = { ...existing, id: skill.id };
      return { ...state, skills };
    }
    return state;
  }
  if (state.skills.length >= MAX_SKILLS) {
    return state;
  }
  return { ...state, skills: [...state.skills, skill] };
}

function skillFromToolPart(part: unknown): SkillRef | undefined {
  if (!isRecord(part) || part.type !== "tool" || part.name !== "skill") {
    return undefined;
  }
  const state = part.state;
  if (!isRecord(state) || state.status !== "completed") {
    return undefined;
  }
  const input = state.input;
  if (!isRecord(input)) {
    return undefined;
  }
  const id = readString(input.id) ?? readString(input.skill);
  return id ? { id, name: id } : undefined;
}

export function seedFromMessages(state: SkillsState, messages: unknown): SkillsState {
  const list = Array.isArray(messages) ? messages : [];
  let userIndex = -1;
  for (let index = list.length - 1; index >= 0; index--) {
    const message = list[index];
    if (isRecord(message) && message.type === "user") {
      userIndex = index;
      break;
    }
  }

  if (userIndex < 0) {
    return state;
  }

  let next = state;
  const user = list[userIndex];
  const turnID = isRecord(user) && typeof user.id === "string" ? user.id : undefined;
  if (turnID !== undefined) {
    if (next.turnID === undefined) {
      next = { ...next, turnID };
    } else if (next.turnID !== turnID) {
      next = { ...emptyState(), turnID };
    }
  }
  if (isRecord(user) && Array.isArray(user.skills)) {
    for (const skill of user.skills) {
      next = addSkill(next, skill);
    }
  }
  for (let index = userIndex + 1; index < list.length; index++) {
    const message = list[index];
    if (!isRecord(message)) {
      continue;
    }
    if (message.type === "skill") {
      next = addSkill(next, message);
      continue;
    }
    if (message.type !== "assistant" || !Array.isArray(message.content)) {
      continue;
    }
    for (const part of message.content) {
      const skill = skillFromToolPart(part);
      if (skill) {
        next = addSkill(next, skill);
      }
    }
  }
  return next;
}

export function visibleSkills(
  state: SkillsState,
  ignore: readonly string[] = [],
): readonly SkillRef[] {
  const ignored = new Set(ignore);
  return state.skills.filter((skill) => !ignored.has(skill.name)).slice(0, MAX_SKILLS);
}

export interface IgnoreInspection {
  readonly ignore: string[];
  readonly diagnostics: string[];
}

export function inspectIgnore(value: unknown): IgnoreInspection {
  if (value === undefined) {
    return { ignore: [], diagnostics: [] };
  }
  if (!Array.isArray(value)) {
    return {
      ignore: [],
      diagnostics: ["ignore option must be an array of non-empty strings; ignoring it."],
    };
  }

  const names = new Set<string>();
  const diagnostics: string[] = [];
  value.forEach((item, index) => {
    const name = readString(item);
    if (name) {
      names.add(name);
    } else {
      diagnostics.push(`ignore entry #${index + 1} is invalid: expected a non-empty string.`);
    }
  });
  return { ignore: [...names], diagnostics };
}

export interface ShowOrchestratorInspection {
  readonly showOrchestrator: boolean;
  readonly diagnostics: string[];
}

export function inspectShowOrchestrator(value: unknown): ShowOrchestratorInspection {
  if (value === undefined) {
    return { showOrchestrator: false, diagnostics: [] };
  }
  if (typeof value !== "boolean") {
    return {
      showOrchestrator: false,
      diagnostics: ["showOrchestrator option must be a boolean; using false."],
    };
  }
  return { showOrchestrator: value, diagnostics: [] };
}

const ORCHESTRATOR_SKILL = "raulmoracode-mode";

export function hiddenSkills(configured: readonly string[], showOrchestrator: boolean): string[] {
  const names = new Set(configured);
  if (!showOrchestrator) {
    names.add(ORCHESTRATOR_SKILL);
  }
  return [...names];
}
