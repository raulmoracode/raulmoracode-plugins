export const MAX_LINKS = 10;
const MAX_LABEL_LENGTH = 60;

export interface LinkConfig {
  readonly label: string;
  readonly url: string;
}

/**
 * The buttons the plugin ships by default. They are the fallback when
 * `options.links` is absent, so an existing setup keeps working without a
 * config entry.
 */
export const DEFAULT_LINKS: readonly LinkConfig[] = [
  {
    label: "Skills catalogue",
    url: "https://raulmoracode.github.io/raulmoracode-skills/catalogue.html",
  },
  {
    label: "OpenCode console",
    url: "https://opencode.ai/console",
  },
  {
    label: "GitHub profile",
    url: "https://github.com/raulmoracode",
  },
];

function readLabel(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_LABEL_LENGTH ? trimmed : null;
}

/**
 * Accepts only an absolute http(s) URL. Credentials in the URL are rejected so
 * a configured button cannot leak them into the browser or the address bar.
 */
export function parseLinkUrl(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return null;
  }
  if (url.username || url.password) {
    return null;
  }

  return url.toString();
}

/** Normalizes `options.links`; invalid entries and duplicate URLs are dropped. */
export function normalizeLinks(value: unknown): LinkConfig[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const links: LinkConfig[] = [];
  const seen = new Set<string>();

  for (const entry of value) {
    if (!entry || typeof entry !== "object") {
      continue;
    }

    const record = entry as { label?: unknown; url?: unknown };
    const label = readLabel(record.label);
    const url = parseLinkUrl(record.url);
    if (!label || !url || seen.has(url)) {
      continue;
    }

    seen.add(url);
    links.push({ label, url });

    if (links.length >= MAX_LINKS) {
      break;
    }
  }

  return links;
}

/**
 * Resolves the buttons for this plugin instance. An absent `links` option keeps
 * the default three buttons; an explicit array, even an empty one, replaces
 * them.
 */
export function resolveLinks(value: unknown): LinkConfig[] {
  return Array.isArray(value) ? normalizeLinks(value) : [...DEFAULT_LINKS];
}

export function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = message.trim();

  return trimmed ? `Links: ${trimmed}` : "Links: could not open the link";
}
