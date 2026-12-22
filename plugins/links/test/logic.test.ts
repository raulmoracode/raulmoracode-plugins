import { describe, expect, it } from "vitest";
import {
  DEFAULT_LINKS,
  formatError,
  formatOptionDiagnostics,
  inspectLinks,
  linkIcon,
  MAX_DIAGNOSTICS_SHOWN,
  MAX_LINKS,
  parseLinkUrl,
} from "../src/logic";

describe("defaults", () => {
  it("keeps the three original buttons with their icons", () => {
    expect(DEFAULT_LINKS).toEqual([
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
    ]);
  });

  it("resolves defaults when the option is absent", () => {
    expect(inspectLinks(undefined)).toEqual({ links: DEFAULT_LINKS, diagnostics: [] });
  });

  it("honors an explicit empty list", () => {
    expect(inspectLinks([])).toEqual({ links: [], diagnostics: [] });
  });

  it("derives default icons from the default links", () => {
    for (const link of DEFAULT_LINKS) {
      expect(linkIcon(link.url)).toBe(link.icon);
    }
    expect(linkIcon("https://example.com/other")).toBe("arrow-up-right");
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

describe("inspectLinks", () => {
  it("normalizes configured links", () => {
    expect(inspectLinks([{ label: "Docs", url: "https://example.com/docs" }])).toEqual({
      links: [{ label: "Docs", url: "https://example.com/docs" }],
      diagnostics: [],
    });
  });

  it("drops invalid entries, credentials and duplicate URLs", () => {
    const result = inspectLinks([
      null,
      "not an object",
      { label: "", url: "https://example.com" },
      { label: "No URL" },
      { label: "Bad scheme", url: "javascript:alert(1)" },
      { label: "With credentials", url: "https://user:token@example.com" },
      { label: "Docs", url: "https://example.com/docs" },
      { label: "Docs again", url: "https://example.com/docs" },
    ]);

    expect(result.links).toEqual([{ label: "Docs", url: "https://example.com/docs" }]);
    expect(result.diagnostics).toHaveLength(7);
  });

  it("caps the number of links", () => {
    const entries = Array.from({ length: MAX_LINKS + 3 }, (_, index) => ({
      label: `Link ${index}`,
      url: `https://example.com/${index}`,
    }));

    const result = inspectLinks(entries);
    expect(result.links).toHaveLength(MAX_LINKS);
    expect(result.diagnostics).toHaveLength(3);
  });

  it("enforces label length limits", () => {
    expect(
      inspectLinks([{ label: "a".repeat(60), url: "https://example.com/label" }]).links,
    ).toEqual([{ label: "a".repeat(60), url: "https://example.com/label" }]);
    expect(
      inspectLinks([{ label: "a".repeat(61), url: "https://example.com/label" }]).links,
    ).toEqual([]);
  });

  it("trims values, ignores non-string labels and deduplicates normalized URLs", () => {
    expect(
      inspectLinks([
        { label: "  Docs  ", url: "  https://example.com/docs  " },
        { label: "Duplicate", url: "https://example.com/docs" },
        { label: 42, url: "https://example.com/number-label" },
        { label: "Second", url: "https://example.com/second" },
      ]).links,
    ).toEqual([
      { label: "Docs", url: "https://example.com/docs" },
      { label: "Second", url: "https://example.com/second" },
    ]);
  });

  it("reports a non-array option while keeping the defaults", () => {
    const result = inspectLinks("nope");
    expect(result.links).toEqual(DEFAULT_LINKS);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]).toMatch(/must be an array/);
  });

  it("describes every discarded entry with its position", () => {
    const entries = Array.from({ length: MAX_LINKS + 1 }, (_, index) => ({
      label: `Link ${index}`,
      url: `https://example.com/${index}`,
    }));
    const result = inspectLinks([
      null,
      { label: "", url: "https://example.com/no-label" },
      { label: "Bad URL", url: "javascript:alert(1)" },
      { label: "Docs", url: "https://example.com/docs" },
      { label: "Docs again", url: "https://example.com/docs" },
      ...entries,
    ]);

    expect(result.links).toHaveLength(MAX_LINKS);
    expect(result.diagnostics).toEqual([
      "links entry #1 is invalid: expected an object.",
      "links entry #2 is invalid: label must be 1-60 characters.",
      "links entry #3 is invalid: url must be an absolute http(s) URL without credentials.",
      "links entry #5 duplicates an earlier URL and was dropped.",
      "links entry #15 exceeds the limit of 10 links and was dropped.",
      "links entry #16 exceeds the limit of 10 links and was dropped.",
    ]);
  });
});

describe("formatOptionDiagnostics", () => {
  it("returns an empty string without diagnostics", () => {
    expect(formatOptionDiagnostics([])).toBe("");
  });

  it("shows every diagnostic when there are at most the display limit", () => {
    expect(formatOptionDiagnostics(["one", "two"])).toBe("one two");
    expect(formatOptionDiagnostics(["one", "two", "three"])).toBe("one two three");
  });

  it("summarizes extra diagnostics beyond the display limit", () => {
    const diagnostics = Array.from(
      { length: MAX_DIAGNOSTICS_SHOWN + 2 },
      (_, index) => `issue ${index + 1}`,
    );
    expect(formatOptionDiagnostics(diagnostics)).toBe("issue 1 issue 2 issue 3 (+2 more)");
  });
});

describe("formatError", () => {
  it("maps errors to a generic actionable message without raw details", () => {
    const message = formatError(new Error("boom: /secret/path stderr"));
    expect(message).toBe("Links: could not open the link. Check that a browser is available.");
    expect(message).not.toContain("boom");
    expect(formatError("boom")).toBe(message);
    expect(formatError(undefined)).toBe(message);
    expect(formatError("   ")).toBe(message);
    expect(formatError({})).toBe(message);
  });
});
