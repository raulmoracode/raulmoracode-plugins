import type { Composition, SupportLimit } from "./types";

const COMPOSITION_HEADING = /^##\s+Composition\b[^\n]*$/im;
const NEXT_HEADING = /^##\s+/m;
const FENCED_YAML = /```ya?ml\s*\n([\s\S]*?)```/i;
const KEY_VALUE = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/;
const LIST_ITEM = /^-\s+(.+)$/;

function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if (
      (first === '"' && last === '"') ||
      (first === "'" && last === "'") ||
      (first === "`" && last === "`")
    ) {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

function parseBoolean(value: string): boolean | null {
  const normalized = unquote(value).toLowerCase();
  if (normalized === "yes" || normalized === "true") {
    return true;
  }
  if (normalized === "no" || normalized === "false") {
    return false;
  }
  return null;
}

function parseNumber(value: string): number | null {
  const normalized = unquote(value);
  if (!/^\d+$/.test(normalized)) {
    return null;
  }
  return Number.parseInt(normalized, 10);
}

function parseSupportLimit(value: string): SupportLimit | null {
  const normalized = unquote(value);
  const range = normalized.match(/^(\d+)\s*-\s*(\d+)$/);
  if (range) {
    const min = Number.parseInt(range[1], 10);
    const max = Number.parseInt(range[2], 10);
    return min <= max ? { min, max } : null;
  }
  const single = normalized.match(/^(\d+)$/);
  if (single) {
    return { min: 0, max: Number.parseInt(single[1], 10) };
  }
  return null;
}

function parseInlineList(value: string): string[] | null {
  const normalized = value.trim();
  if (!normalized) {
    return [];
  }
  if (normalized === "[]") {
    return [];
  }
  if (normalized.startsWith("[") !== normalized.endsWith("]")) {
    return null;
  }
  if (normalized.startsWith("[") && normalized.endsWith("]")) {
    return normalized
      .slice(1, -1)
      .split(",")
      .map((item) => unquote(item))
      .filter(Boolean);
  }
  return [unquote(normalized)];
}

export function parseComposition(content: string | undefined | null): Composition | null {
  if (!content) {
    return null;
  }

  const heading = COMPOSITION_HEADING.exec(content);
  if (!heading) {
    return null;
  }

  const afterHeading = content.slice(heading.index + heading[0].length);
  const nextHeading = NEXT_HEADING.exec(afterHeading);
  const section = nextHeading ? afterHeading.slice(0, nextHeading.index) : afterHeading;
  const yaml = FENCED_YAML.exec(section);
  if (!yaml) {
    return null;
  }
  if (section.slice(0, yaml.index).trim().length > 0) {
    return null;
  }

  let role: string | null = null;
  let directInvocation: boolean | null = null;
  let supportLimit: SupportLimit | null = null;
  let maxDepth: number | null = null;
  let supports: string[] = [];
  let currentKey: string | null = null;
  let recognized = 0;

  for (const rawLine of yaml[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const listItem = LIST_ITEM.exec(line);
    if (listItem) {
      if (currentKey !== "supports") {
        return null;
      }
      supports.push(unquote(listItem[1]));
      continue;
    }

    const keyValue = KEY_VALUE.exec(line);
    if (!keyValue) {
      return null;
    }

    currentKey = keyValue[1];
    const value = keyValue[2].trim();

    switch (currentKey) {
      case "role": {
        const parsed = unquote(value);
        if (!parsed) {
          return null;
        }
        role = parsed;
        recognized += 1;
        break;
      }
      case "direct-invocation": {
        const parsed = parseBoolean(value);
        if (parsed === null) {
          return null;
        }
        directInvocation = parsed;
        recognized += 1;
        break;
      }
      case "support-limit": {
        const parsed = parseSupportLimit(value);
        if (!parsed) {
          return null;
        }
        supportLimit = parsed;
        recognized += 1;
        break;
      }
      case "max-depth": {
        const parsed = parseNumber(value);
        if (parsed === null) {
          return null;
        }
        maxDepth = parsed;
        recognized += 1;
        break;
      }
      case "supports": {
        const parsed = parseInlineList(value);
        if (parsed === null) {
          return null;
        }
        supports = parsed;
        recognized += 1;
        break;
      }
      default:
        break;
    }
  }

  if (recognized === 0) {
    return null;
  }

  return { role, directInvocation, supportLimit, maxDepth, supports };
}

export function isOrchestrator(composition: Composition | null): boolean {
  return composition?.role?.toLowerCase() === "orchestrator";
}
