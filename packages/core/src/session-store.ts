import { coreRuntime } from "./runtime";

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const PRUNE_INTERVAL_MS = 60 * 1000;

export interface SessionState {
  readonly sessionID: string;
  loadedSkills: Set<string>;
  loadedOrder: string[];
  pendingSkills: Map<string, number>;
  pendingOrder: string[];
  approved: boolean;
  flags: Set<string>;
  createdAt: number;
  updatedAt: number;
}

function isExpired(state: SessionState, now: number): boolean {
  return now - state.updatedAt > SESSION_TTL_MS;
}

function prune(now: number): void {
  const runtime = coreRuntime();
  if (now - runtime.lastPrune < PRUNE_INTERVAL_MS) {
    return;
  }
  runtime.lastPrune = now;
  for (const [sessionID, state] of runtime.sessions) {
    if (isExpired(state, now)) {
      runtime.sessions.delete(sessionID);
    }
  }
}

function peekSessionState(sessionID: string): SessionState | undefined {
  const now = Date.now();
  prune(now);
  const runtime = coreRuntime();
  const state = runtime.sessions.get(sessionID);
  if (state && isExpired(state, now)) {
    runtime.sessions.delete(sessionID);
    return undefined;
  }
  return state;
}

function getSessionState(sessionID: string): SessionState {
  const now = Date.now();
  prune(now);
  const runtime = coreRuntime();

  const existing = runtime.sessions.get(sessionID);
  if (existing && !isExpired(existing, now)) {
    existing.updatedAt = now;
    return existing;
  }
  if (existing) {
    runtime.sessions.delete(sessionID);
  }

  const state: SessionState = {
    sessionID,
    loadedSkills: new Set(),
    loadedOrder: [],
    pendingSkills: new Map(),
    pendingOrder: [],
    approved: false,
    flags: new Set(),
    createdAt: now,
    updatedAt: now,
  };
  runtime.sessions.set(sessionID, state);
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

export function getPromptSkillIDs(skills: unknown): string[] {
  if (!Array.isArray(skills)) {
    return [];
  }

  const ids: string[] = [];
  for (const skill of skills) {
    if (typeof skill === "string") {
      if (skill) {
        ids.push(skill);
      }
      continue;
    }
    if (skill && typeof skill === "object") {
      const id = (skill as { id?: unknown }).id;
      if (typeof id === "string" && id) {
        ids.push(id);
      }
    }
  }

  return ids;
}

export function markPromptSkills(sessionID: string, skills: unknown): string[] {
  return getPromptSkillIDs(skills).filter((id) => markSkillLoaded(sessionID, id));
}

export function getLoadedSkills(sessionID: string): readonly string[] {
  return [...(peekSessionState(sessionID)?.loadedOrder ?? [])];
}

export function hasLoadedSkill(sessionID: string, skillID: string): boolean {
  return peekSessionState(sessionID)?.loadedSkills.has(skillID) === true;
}

/**
 * Reserves an in-flight skill admission for a session before any await in the gate.
 * The returned release function is idempotent; callers must release it if admission
 * fails or after the tool call settles.
 */
export function reserveSkill(sessionID: string, skillID: string): () => void {
  const state = getSessionState(sessionID);
  const count = state.pendingSkills.get(skillID) ?? 0;
  if (count === 0) {
    state.pendingOrder.push(skillID);
  }
  state.pendingSkills.set(skillID, count + 1);

  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    const current = state.pendingSkills.get(skillID) ?? 0;
    if (current <= 1) {
      state.pendingSkills.delete(skillID);
      const index = state.pendingOrder.indexOf(skillID);
      if (index >= 0) {
        state.pendingOrder.splice(index, 1);
      }
      return;
    }
    state.pendingSkills.set(skillID, current - 1);
  };
}

export function releasePendingSkill(sessionID: string, skillID: string): void {
  const state = peekSessionState(sessionID);
  if (!state) {
    return;
  }
  const current = state.pendingSkills.get(skillID);
  if (!current) {
    return;
  }
  if (current <= 1) {
    state.pendingSkills.delete(skillID);
    const index = state.pendingOrder.indexOf(skillID);
    if (index >= 0) {
      state.pendingOrder.splice(index, 1);
    }
    return;
  }
  state.pendingSkills.set(skillID, current - 1);
}

export function getPendingSkills(sessionID: string): readonly string[] {
  return [...(peekSessionState(sessionID)?.pendingOrder ?? [])];
}

export function markApproved(sessionID: string): void {
  getSessionState(sessionID).approved = true;
}

export function isApproved(sessionID: string): boolean {
  return peekSessionState(sessionID)?.approved === true;
}

export function setSessionFlag(sessionID: string, flag: string): void {
  getSessionState(sessionID).flags.add(flag);
}

export function hasSessionFlag(sessionID: string, flag: string): boolean {
  return peekSessionState(sessionID)?.flags.has(flag) === true;
}

export function clearSession(sessionID: string): void {
  coreRuntime().sessions.delete(sessionID);
}

export function resetSessionStore(): void {
  const runtime = coreRuntime();
  runtime.sessions.clear();
  runtime.lastPrune = 0;
}
