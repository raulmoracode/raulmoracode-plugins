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
  const absolute = resolveToolPath(input, baseDirectory);
  if (!absolute) {
    return null;
  }
  return relative(baseDirectory, absolute).replace(/\\/g, "/");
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
  const needle = prefix.toLowerCase();
  let changed = false;

  for (const field of fields) {
    const value = record[field];
    if (typeof value === "string" && !value.toLowerCase().includes(needle)) {
      record[field] = `${prefix}\n\n${value}`;
      changed = true;
    }
  }

  return changed;
}
