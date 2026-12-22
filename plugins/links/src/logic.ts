export { openExternalSafely } from "./desktop";

export const MAX_LINKS = 10;
export const MAX_DIAGNOSTICS_SHOWN = 3;
const MAX_LABEL_LENGTH = 60;
const DEFAULT_ICON = "arrow-up-right";

export interface LinkConfig {
  readonly label: string;
  readonly url: string;
  readonly icon?: string;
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
    icon: "book",
  },
  {
    label: "OpenCode console",
    url: "https://opencode.ai/console",
    icon: "opencode",
  },
  {
    label: "GitHub profile",
    url: "https://github.com/raulmoracode",
    icon: "person",
  },
];

/** Resolves the icon for a URL from the default links, or the generic external-link icon. */
export function linkIcon(url: string): string {
  return DEFAULT_LINKS.find((link) => link.url === url)?.icon ?? DEFAULT_ICON;
}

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

export interface LinkInspection {
  readonly links: LinkConfig[];
  readonly diagnostics: string[];
}

function inspectEntries(value: readonly unknown[]): LinkInspection {
  const links: LinkConfig[] = [];
  const diagnostics: string[] = [];
  const seen = new Set<string>();

  value.forEach((entry, index) => {
    const position = index + 1;
    if (!entry || typeof entry !== "object") {
      diagnostics.push(`links entry #${position} is invalid: expected an object.`);
      return;
    }

    const record = entry as { label?: unknown; url?: unknown };
    const label = readLabel(record.label);
    if (!label) {
      diagnostics.push(
        `links entry #${position} is invalid: label must be 1-${MAX_LABEL_LENGTH} characters.`,
      );
      return;
    }
    const url = parseLinkUrl(record.url);
    if (!url) {
      diagnostics.push(
        `links entry #${position} is invalid: url must be an absolute http(s) URL without credentials.`,
      );
      return;
    }
    if (seen.has(url)) {
      diagnostics.push(`links entry #${position} duplicates an earlier URL and was dropped.`);
      return;
    }
    if (links.length >= MAX_LINKS) {
      diagnostics.push(
        `links entry #${position} exceeds the limit of ${MAX_LINKS} links and was dropped.`,
      );
      return;
    }

    seen.add(url);
    links.push({ label, url });
  });

  return { links, diagnostics };
}

/** Resolves `options.links` and describes every discarded entry. */
export function inspectLinks(value: unknown): LinkInspection {
  if (!Array.isArray(value)) {
    return {
      links: [...DEFAULT_LINKS],
      diagnostics:
        value === undefined
          ? []
          : ["links option must be an array of link objects; using the default links."],
    };
  }
  return inspectEntries(value);
}

/** Summarizes option diagnostics for a toast: the first three plus a count of the rest. */
export function formatOptionDiagnostics(diagnostics: readonly string[]): string {
  if (diagnostics.length === 0) {
    return "";
  }
  const shown = diagnostics.slice(0, MAX_DIAGNOSTICS_SHOWN).join(" ");
  const extra =
    diagnostics.length > MAX_DIAGNOSTICS_SHOWN
      ? ` (+${diagnostics.length - MAX_DIAGNOSTICS_SHOWN} more)`
      : "";
  return `${shown}${extra}`;
}

export function formatError(_error?: unknown): string {
  return "Links: could not open the link. Check that a browser is available.";
}
