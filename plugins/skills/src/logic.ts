export const MAX_SKILLS = 20;

export interface SkillRef {
  readonly id?: string;
  readonly name: string;
}

export interface SkillsState {
  readonly skills: readonly SkillRef[];
  /** Latest user message the list was built from. */
  readonly turnID?: string;
}

export function emptyState(): SkillsState {
  return { skills: [] };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
  let userCount = 0;
  for (let index = 0; index <= userIndex; index++) {
    const message = list[index];
    if (isRecord(message) && message.type === "user") {
      userCount += 1;
    }
  }
  const turnID =
    isRecord(user) && typeof user.id === "string" ? user.id : `user-count:${userCount}`;

  if (next.turnID === undefined) {
    next = { ...next, turnID };
  } else if (next.turnID !== turnID) {
    next = { ...emptyState(), turnID };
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
  running = true,
): readonly SkillRef[] {
  if (!running) {
    return [];
  }

  const ignored = new Set(ignore);
  return state.skills.filter((skill) => !ignored.has(skill.name)).slice(0, MAX_SKILLS);
}

export function parseIgnore(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const names = new Set<string>();
  for (const item of value) {
    const name = readString(item);
    if (name) {
      names.add(name);
    }
  }

  return [...names];
}

const ORCHESTRATOR_SKILL = "raulmoracode-mode";

/**
 * Skill names the sidebar hides. The orchestrator is hidden by default because
 * the prompt always loads it; `showOrchestrator` opts back in.
 */
export function hiddenSkills(configured: readonly string[], showOrchestrator: boolean): string[] {
  const names = new Set(configured);
  if (!showOrchestrator) {
    names.add(ORCHESTRATOR_SKILL);
  }
  return [...names];
}

function readString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * True when `directory` is the project root or a directory inside it.
 * The TUI keeps a plugin registered for the whole process, so every sidebar
 * contribution has to decide whether the current session belongs to its project.
 */
export function isWithinProject(directory: unknown, projectDirectory: unknown): boolean {
  const path = normalizeProjectPath(directory);
  const root = normalizeProjectPath(projectDirectory);
  return path !== null && root !== null && (path === root || path.startsWith(`${root}/`));
}

function normalizeProjectPath(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim().replace(/\\/g, "/");
  if (!trimmed) {
    return null;
  }

  let prefix = "";
  let rest = trimmed;
  const drive = /^([A-Za-z]):(?:\/|$)/.exec(trimmed);
  if (drive) {
    prefix = `${drive[1].toLowerCase()}:/`;
    rest = trimmed.slice(drive[0].length);
  } else if (trimmed.startsWith("/")) {
    prefix = "/";
    rest = trimmed.replace(/^\/+/, "");
  } else {
    return null;
  }

  const stack: string[] = [];
  for (const segment of rest.split("/")) {
    if (!segment || segment === ".") {
      continue;
    }
    if (segment === "..") {
      if (stack.length > 0) {
        stack.pop();
      }
      continue;
    }
    stack.push(segment);
  }

  return `${prefix}${stack.join("/")}`;
}

/**
 * Resolves the project root from a TUI module URL. The TUI file lives at
 * `<project>/plugins/<name>/dist/tui.tsx` (or `src/index.tsx`); three levels
 * up is the project. Packages under node_modules fall back to the loading location.
 */
export function projectRootFrom(moduleUrl: unknown): string | null {
  if (typeof moduleUrl !== "string") {
    return null;
  }

  try {
    const url = new URL("../../..", moduleUrl);
    if (url.protocol !== "file:") {
      return null;
    }
    const decoded = decodeURIComponent(url.pathname).replace(/^\/([A-Za-z]:\/)/, "$1");
    const path = decoded.replace(/\/+$/, "");
    return path.length > 0 && !/(^|[/\\])node_modules([/\\]|$)/.test(path) ? path : null;
  } catch {
    return null;
  }
}
