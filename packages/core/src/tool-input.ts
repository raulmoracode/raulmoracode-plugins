import { isAbsolute, normalize, relative, resolve } from "node:path";

export const MUTATING_TOOLS = new Set(["write", "edit", "apply_patch"]);
export const SUBAGENT_TOOLS = new Set(["subagent", "task"]);
export const PROMPT_FIELDS = ["prompt", "task", "message"] as const;

function stringField(input: unknown, fields: readonly string[]): string | null {
  if (!input || typeof input !== "object") {
    return null;
  }
  const record = input as Record<string, unknown>;
  for (const field of fields) {
    const value = record[field];
    if (typeof value === "string" && value.length > 0) {
      return value;
    }
  }
  return null;
}

export function getSkillID(input: unknown): string | null {
  return stringField(input, ["id", "skill"]);
}

export function getShellCommand(input: unknown): string | null {
  return stringField(input, ["command", "cmd"]);
}

export function getFilePath(input: unknown): string | null {
  return stringField(input, ["filePath", "file_path", "path", "file"]);
}

export function resolveToolPath(input: unknown, baseDirectory: string): string | null {
  const raw = getFilePath(input);
  if (!raw) {
    return null;
  }
  return isAbsolute(raw) ? normalize(raw) : resolve(baseDirectory, raw);
}

export function relativeToolPath(input: unknown, baseDirectory: string): string | null {
  const raw = getFilePath(input);
  if (!raw) {
    return null;
  }
  return toRelativePath(raw, baseDirectory);
}

function toRelativePath(raw: string, baseDirectory: string): string {
  const absolute = isAbsolute(raw) ? normalize(raw) : resolve(baseDirectory, raw);
  return relative(baseDirectory, absolute).replace(/\\/g, "/");
}

export function relativeToolPaths(input: unknown, baseDirectory: string): string[] {
  const single = getFilePath(input);
  if (single) {
    return [toRelativePath(single, baseDirectory)];
  }
  if (!input || typeof input !== "object") {
    return [];
  }
  const record = input as Record<string, unknown>;
  for (const field of ["patch", "diff", "input", "content", "text"]) {
    const value = record[field];
    if (typeof value !== "string") {
      continue;
    }
    const paths = patchFilePaths(value);
    if (paths.length > 0) {
      return paths.map((path) => toRelativePath(path, baseDirectory));
    }
  }
  return [];
}

function patchFilePaths(patch: string): string[] {
  const paths: string[] = [];
  for (const match of patch.matchAll(/^\*\*\* (?:(?:Update|Add|Delete) File|Move to): (.+)$/gm)) {
    const path = match[1]?.trim();
    if (path) {
      paths.push(path);
    }
  }
  return [...new Set(paths)];
}

export function prefixTextFields(
  input: unknown,
  prefix: string,
  fields: readonly string[],
): boolean {
  if (!input || typeof input !== "object") {
    return false;
  }

  const record = input as Record<string, unknown>;
  let changed = false;

  for (const field of fields) {
    const value = record[field];
    if (typeof value !== "string") {
      continue;
    }
    const alreadyMentioned = prefix.startsWith("@")
      ? mentionsSkill(value, prefix.slice(1))
      : value.toLowerCase().includes(prefix.toLowerCase());
    if (!alreadyMentioned) {
      record[field] = `${prefix}\n\n${value}`;
      changed = true;
    }
  }

  return changed;
}

export function mentionsSkill(text: string, skillID: string): boolean {
  if (!skillID) {
    return false;
  }
  const escaped = skillID.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\s)@${escaped}(?![A-Za-z0-9_-])`, "i").test(text);
}
