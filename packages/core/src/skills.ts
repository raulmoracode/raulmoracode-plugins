import type { Composition, SupportLimit } from "./types.js";

const COMPOSITION_HEADING = /##\s+Composition\b/i;
const FENCED_YAML = /```ya?ml\s*\n([\s\S]*?)```/i;
const KEY_VALUE = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/;
const LIST_ITEM = /^-\s+(.+)$/;

function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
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
  const parsed = Number.parseInt(unquote(value), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseSupportLimit(value: string): SupportLimit | null {
  const normalized = unquote(value);
  const range = normalized.match(/^(\d+)\s*-\s*(\d+)$/);
  if (range) {
    return { min: Number.parseInt(range[1], 10), max: Number.parseInt(range[2], 10) };
  }
  const single = normalized.match(/^(\d+)$/);
  if (single) {
    return { min: 0, max: Number.parseInt(single[1], 10) };
  }
  return null;
}

function parseInlineList(value: string): string[] {
  const normalized = unquote(value);
  if (!normalized || normalized === "[]") {
    return [];
  }
  if (normalized.startsWith("[") && normalized.endsWith("]")) {
    return normalized
      .slice(1, -1)
      .split(",")
      .map((item) => unquote(item))
      .filter(Boolean);
  }
  return [normalized];
}

export function parseComposition(content: string | undefined | null): Composition | null {
  if (!content) {
    return null;
  }

  const heading = COMPOSITION_HEADING.exec(content);
  if (!heading) {
    return null;
  }

  const section = content.slice(heading.index + heading[0].length);
  const yaml = FENCED_YAML.exec(section);
  if (!yaml) {
    return null;
  }

  let role: string | null = null;
  let directInvocation: boolean | null = null;
  let supportLimit: SupportLimit | null = null;
  let maxDepth: number | null = null;
  let supports: string[] = [];
  let currentKey: string | null = null;

  for (const rawLine of yaml[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const listItem = LIST_ITEM.exec(line);
    if (listItem && currentKey === "supports") {
      supports.push(unquote(listItem[1]));
      continue;
    }

    const keyValue = KEY_VALUE.exec(line);
    if (!keyValue) {
      continue;
    }

    currentKey = keyValue[1];
    const value = keyValue[2].trim();

    switch (currentKey) {
      case "role":
        role = unquote(value) || null;
        break;
      case "direct-invocation":
        directInvocation = parseBoolean(value);
        break;
      case "support-limit":
        supportLimit = parseSupportLimit(value);
        break;
      case "max-depth":
        maxDepth = parseNumber(value);
        break;
      case "supports":
        supports = parseInlineList(value);
        break;
      default:
        break;
    }
  }

  return { role, directInvocation, supportLimit, maxDepth, supports };
}

export function isOrchestrator(composition: Composition | null): boolean {
  return composition?.role?.toLowerCase() === "orchestrator";
}
