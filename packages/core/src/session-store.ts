const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const PRUNE_INTERVAL_MS = 60 * 1000;

export interface SessionState {
  readonly sessionID: string;
  loadedSkills: Set<string>;
  loadedOrder: string[];
  approved: boolean;
  flags: Set<string>;
  createdAt: number;
  updatedAt: number;
}

const sessions = new Map<string, SessionState>();
let lastPrune = 0;

function prune(now: number): void {
  if (now - lastPrune < PRUNE_INTERVAL_MS) {
    return;
  }
  lastPrune = now;
  for (const [sessionID, state] of sessions) {
    if (now - state.updatedAt > SESSION_TTL_MS) {
      sessions.delete(sessionID);
    }
  }
}

export function getSessionState(sessionID: string): SessionState {
  const now = Date.now();
  prune(now);

  const existing = sessions.get(sessionID);
  if (existing) {
    existing.updatedAt = now;
    return existing;
  }

  const state: SessionState = {
    sessionID,
    loadedSkills: new Set(),
    loadedOrder: [],
    approved: false,
    flags: new Set(),
    createdAt: now,
    updatedAt: now,
  };
  sessions.set(sessionID, state);
  return state;
}

export function markSkillLoaded(sessionID: string, skillID: string): boolean {
  const state = getSessionState(sessionID);
  if (state.loadedSkills.has(skillID)) {
    return false;
  }
  state.loadedSkills.add(skillID);
  state.loadedOrder.push(skillID);
  return true;
}

export function markPromptSkills(sessionID: string, skills: unknown): string[] {
  if (!Array.isArray(skills)) {
    return [];
  }

  const ids: string[] = [];
  for (const skill of skills) {
    if (typeof skill === "string") {
      ids.push(skill);
      continue;
    }
    if (skill && typeof skill === "object") {
      const id = (skill as { id?: unknown }).id;
      if (typeof id === "string") {
        ids.push(id);
      }
    }
  }

  return ids.filter((id) => markSkillLoaded(sessionID, id));
}

export function getLoadedSkills(sessionID: string): readonly string[] {
  return [...getSessionState(sessionID).loadedOrder];
}

export function hasLoadedSkill(sessionID: string, skillID: string): boolean {
  return getSessionState(sessionID).loadedSkills.has(skillID);
}

export function markApproved(sessionID: string): void {
  getSessionState(sessionID).approved = true;
}

export function isApproved(sessionID: string): boolean {
  return getSessionState(sessionID).approved;
}

export function setSessionFlag(sessionID: string, flag: string): void {
  getSessionState(sessionID).flags.add(flag);
}

export function hasSessionFlag(sessionID: string, flag: string): boolean {
  return getSessionState(sessionID).flags.has(flag);
}

export function clearSession(sessionID: string): void {
  sessions.delete(sessionID);
}

export function resetSessionStore(): void {
  sessions.clear();
  lastPrune = 0;
}
