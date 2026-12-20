import { describe, expect, it } from "vitest";
import {
  DEFAULT_ICON,
  DEFAULT_LINKS,
  formatError,
  isWithinProject,
  LABEL_BUSY,
  launchPlan,
  MAX_LINKS,
  normalizeLinks,
  openerForPlatform,
  parseLinkUrl,
  projectRootFrom,
  resolveLinks,
} from "../src/logic";

describe("defaults", () => {
  it("keeps the three original buttons", () => {
    expect(DEFAULT_LINKS).toEqual([
      {
        label: "Skills catalogue",
        icon: "\u{F05DA}",
        url: "https://raulmoracode.github.io/raulmoracode-skills/catalogue.html",
      },
      {
        label: "OpenCode console",
        icon: "\u{F120}",
        url: "https://opencode.ai/console",
      },
      {
        label: "GitHub profile",
        icon: "\u{F09B}",
        url: "https://github.com/raulmoracode",
      },
    ]);
  });

  it("resolves defaults when the option is absent", () => {
    expect(resolveLinks(undefined)).toEqual(DEFAULT_LINKS);
  });

  it("honors an explicit empty list", () => {
    expect(resolveLinks([])).toEqual([]);
  });

  it("renders the busy label", () => {
    expect(LABEL_BUSY).toBe("Opening…");
  });
});

describe("parseLinkUrl", () => {
  it("accepts absolute http and https URLs", () => {
    expect(parseLinkUrl("https://example.com")).toBe("https://example.com/");
    expect(parseLinkUrl("http://example.com/path?q=1")).toBe("http://example.com/path?q=1");
  });

  it("trims surrounding whitespace", () => {
    expect(parseLinkUrl("  https://example.com  ")).toBe("https://example.com/");
  });

  it("rejects other schemes and malformed values", () => {
    expect(parseLinkUrl("javascript:alert(1)")).toBeNull();
    expect(parseLinkUrl("file:///etc/passwd")).toBeNull();
    expect(parseLinkUrl("ftp://example.com/file")).toBeNull();
    expect(parseLinkUrl("not a url")).toBeNull();
    expect(parseLinkUrl("")).toBeNull();
    expect(parseLinkUrl(undefined)).toBeNull();
    expect(parseLinkUrl(42)).toBeNull();
  });

  it("rejects URLs with credentials", () => {
    expect(parseLinkUrl("https://user:token@example.com/private")).toBeNull();
  });
});

describe("normalizeLinks", () => {
  it("normalizes configured links and applies the default icon", () => {
    expect(normalizeLinks([{ label: "Docs", url: "https://example.com/docs" }])).toEqual([
      { label: "Docs", icon: DEFAULT_ICON, url: "https://example.com/docs" },
    ]);
  });

  it("keeps a configured icon", () => {
    expect(
      normalizeLinks([{ label: "Docs", icon: "\u{F02D}", url: "https://example.com" }]),
    ).toEqual([{ label: "Docs", icon: "\u{F02D}", url: "https://example.com/" }]);
  });

  it("drops invalid entries, credentials and duplicate URLs", () => {
    const links = normalizeLinks([
      null,
      "not an object",
      { label: "", url: "https://example.com" },
      { label: "No URL" },
      { label: "Bad scheme", url: "javascript:alert(1)" },
      { label: "With credentials", url: "https://user:token@example.com" },
      { label: "Docs", url: "https://example.com/docs" },
      { label: "Docs again", url: "https://example.com/docs" },
    ]);

    expect(links).toEqual([{ label: "Docs", icon: DEFAULT_ICON, url: "https://example.com/docs" }]);
  });

  it("caps the number of links", () => {
    const entries = Array.from({ length: MAX_LINKS + 3 }, (_, index) => ({
      label: `Link ${index}`,
      url: `https://example.com/${index}`,
    }));

    expect(normalizeLinks(entries)).toHaveLength(MAX_LINKS);
  });

  it("enforces label and icon length limits", () => {
    expect(normalizeLinks([{ label: "a".repeat(60), url: "https://example.com/label" }])).toEqual([
      { label: "a".repeat(60), icon: DEFAULT_ICON, url: "https://example.com/label" },
    ]);
    expect(normalizeLinks([{ label: "a".repeat(61), url: "https://example.com/label" }])).toEqual(
      [],
    );

    expect(
      normalizeLinks([{ label: "Icon", icon: "i".repeat(8), url: "https://example.com/icon" }]),
    ).toEqual([{ label: "Icon", icon: "i".repeat(8), url: "https://example.com/icon" }]);
    expect(
      normalizeLinks([{ label: "Icon", icon: "i".repeat(9), url: "https://example.com/icon" }]),
    ).toEqual([{ label: "Icon", icon: DEFAULT_ICON, url: "https://example.com/icon" }]);
  });

  it("trims values, ignores non-string labels and icons, and deduplicates normalized URLs", () => {
    expect(
      normalizeLinks([
        { label: "  Docs  ", icon: "  star  ", url: "  https://example.com/docs  " },
        { label: "Duplicate", url: "https://example.com/docs" },
        { label: 42, url: "https://example.com/number-label" },
        { label: "Bad icon", icon: 42, url: "https://example.com/bad-icon" },
      ]),
    ).toEqual([
      { label: "Docs", icon: "star", url: "https://example.com/docs" },
      { label: "Bad icon", icon: DEFAULT_ICON, url: "https://example.com/bad-icon" },
    ]);
  });

  it("returns an empty list for a non-array value", () => {
    expect(normalizeLinks("nope")).toEqual([]);
    expect(normalizeLinks(undefined)).toEqual([]);
  });
});

describe("openerForPlatform", () => {
  it("uses open on macOS and xdg-open on Linux", () => {
    expect(openerForPlatform("darwin")).toBe("open");
    expect(openerForPlatform("linux")).toBe("xdg-open");
  });

  it("returns null when the platform has no opener", () => {
    expect(openerForPlatform("win32")).toBeNull();
    expect(openerForPlatform("freebsd")).toBeNull();
  });
});

describe("launchPlan", () => {
  it("passes the URL as an argument, never through a shell", () => {
    const url = "https://example.com/";
    expect(launchPlan(url, "darwin")).toEqual({ command: "open", args: [url] });
    expect(launchPlan(url, "linux")).toEqual({ command: "xdg-open", args: [url] });
  });

  it("returns null when the platform has no opener", () => {
    expect(launchPlan("https://example.com/", "win32")).toBeNull();
  });
});

describe("formatError", () => {
  it("prefixes the error message", () => {
    expect(formatError(new Error("boom"))).toBe("Links: boom");
    expect(formatError("boom")).toBe("Links: boom");
  });

  it("falls back for empty or unknown errors", () => {
    expect(formatError(undefined)).toBe("Links: could not open the link");
    expect(formatError("   ")).toBe("Links: could not open the link");
    expect(formatError({})).toBe("Links: could not open the link");
  });
});

describe("isWithinProject", () => {
  it("accepts the project root and its descendants", () => {
    expect(isWithinProject("/repo", "/repo")).toBe(true);
    expect(isWithinProject("/repo/packages/app", "/repo")).toBe(true);
    expect(isWithinProject("/repo/", "/repo")).toBe(true);
    expect(isWithinProject("/repo/packages", "/repo/")).toBe(true);
  });

  it("rejects sibling and unrelated directories", () => {
    expect(isWithinProject("/repo-other", "/repo")).toBe(false);
    expect(isWithinProject("/other/repo", "/repo")).toBe(false);
    expect(isWithinProject("/", "/repo")).toBe(false);
  });

  it("normalizes Windows separators and rejects missing values", () => {
    expect(isWithinProject("C:\\repo\\app", "C:\\repo")).toBe(true);
    expect(isWithinProject(undefined, "/repo")).toBe(false);
    expect(isWithinProject("", "/repo")).toBe(false);
    expect(isWithinProject("/repo", "")).toBe(false);
  });

  it("rejects traversal outside the project and missing roots", () => {
    expect(isWithinProject("/repo/../other", "/repo")).toBe(false);
    expect(isWithinProject("/repo/packages/../../other", "/repo")).toBe(false);
    expect(isWithinProject("/repo/packages/../app", "/repo")).toBe(true);
    expect(isWithinProject("C:\\repo\\..\\other", "C:\\repo")).toBe(false);
    expect(isWithinProject("../repo", "/repo")).toBe(false);
    expect(isWithinProject(null, "/repo")).toBe(false);
    expect(isWithinProject("/repo/app", undefined)).toBe(false);
    expect(isWithinProject("/repo/app", null)).toBe(false);
  });
});

describe("projectRootFrom", () => {
  it("resolves the project root from a plugin module", () => {
    expect(projectRootFrom("file:///repo/plugins/links/dist/tui.tsx")).toBe("/repo");
    expect(projectRootFrom("file:///repo/plugins/links/src/index.tsx")).toBe("/repo");
  });

  it("returns null for node_modules and malformed URLs", () => {
    expect(
      projectRootFrom("file:///repo/node_modules/@raulmoracode/opencode-links/dist/tui.tsx"),
    ).toBeNull();
    expect(projectRootFrom("not a url")).toBeNull();
  });
});
