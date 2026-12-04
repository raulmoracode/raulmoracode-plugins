export function normalizeGlobPath(input: string): string {
  return input
    .replace(/\\/g, "/")
    .replace(/^\.\/+/, "")
    .replace(/^\/+/, "");
}

export function globToRegExp(pattern: string): RegExp {
  const normalized = normalizeGlobPath(pattern);
  let source = "^";

  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index];

    if (char === "*") {
      if (normalized[index + 1] === "*") {
        index += 1;
        if (normalized[index + 1] === "/") {
          index += 1;
          source += "(?:.*/)?";
        } else {
          source += ".*";
        }
      } else {
        source += "[^/]*";
      }
      continue;
    }

    if (char === "?") {
      source += "[^/]";
      continue;
    }

    if (char === "/") {
      source += "/";
      continue;
    }

    source += char.replace(/[|\\{}()[\]^$+?.]/g, "\\$&");
  }

  return new RegExp(`${source}$`);
}

export function matchGlob(filePath: string, pattern: string): boolean {
  return globToRegExp(pattern).test(normalizeGlobPath(filePath));
}

export function matchAnyGlob(filePath: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => matchGlob(filePath, pattern));
}
