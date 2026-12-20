import { describe, expect, it } from "vitest";
import {
  DEFAULT_LINKS,
  formatError,
  MAX_LINKS,
  normalizeLinks,
  parseLinkUrl,
  resolveLinks,
} from "../src/logic";

describe("defaults", () => {
  it("keeps the three original buttons", () => {
    expect(DEFAULT_LINKS).toEqual([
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
    ]);
  });

  it("resolves defaults when the option is absent", () => {
    expect(resolveLinks(undefined)).toEqual(DEFAULT_LINKS);
  });

  it("honors an explicit empty list", () => {
    expect(resolveLinks([])).toEqual([]);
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
  it("normalizes configured links", () => {
    expect(normalizeLinks([{ label: "Docs", url: "https://example.com/docs" }])).toEqual([
      { label: "Docs", url: "https://example.com/docs" },
    ]);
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

    expect(links).toEqual([{ label: "Docs", url: "https://example.com/docs" }]);
  });

  it("caps the number of links", () => {
    const entries = Array.from({ length: MAX_LINKS + 3 }, (_, index) => ({
      label: `Link ${index}`,
      url: `https://example.com/${index}`,
    }));

    expect(normalizeLinks(entries)).toHaveLength(MAX_LINKS);
  });

  it("enforces label length limits", () => {
    expect(normalizeLinks([{ label: "a".repeat(60), url: "https://example.com/label" }])).toEqual([
      { label: "a".repeat(60), url: "https://example.com/label" },
    ]);
    expect(normalizeLinks([{ label: "a".repeat(61), url: "https://example.com/label" }])).toEqual(
      [],
    );
  });

  it("trims values, ignores non-string labels and deduplicates normalized URLs", () => {
    expect(
      normalizeLinks([
        { label: "  Docs  ", url: "  https://example.com/docs  " },
        { label: "Duplicate", url: "https://example.com/docs" },
        { label: 42, url: "https://example.com/number-label" },
        { label: "Second", url: "https://example.com/second" },
      ]),
    ).toEqual([
      { label: "Docs", url: "https://example.com/docs" },
      { label: "Second", url: "https://example.com/second" },
    ]);
  });

  it("returns an empty list for a non-array value", () => {
    expect(normalizeLinks("nope")).toEqual([]);
    expect(normalizeLinks(undefined)).toEqual([]);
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
