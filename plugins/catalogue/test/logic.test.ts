import { describe, expect, it } from "vitest";
import {
  CATALOGUE_URL,
  formatError,
  ICON,
  isWithinProject,
  LABEL,
  LABEL_BUSY,
  launchPlan,
  openerForPlatform,
  projectRootFrom,
} from "../src/logic";

describe("catalogue", () => {
  it("points at the published catalogue page", () => {
    expect(CATALOGUE_URL).toBe("https://raulmoracode.github.io/raulmoracode-skills/catalogue.html");
  });

  it("renders the action labels", () => {
    expect(LABEL).toBe("Skills catalogue");
    expect(LABEL_BUSY).toBe("Opening catalogue…");
  });

  it("uses a single supplementary glyph for the icon", () => {
    expect(ICON).toBe("\u{F05DA}");
    expect([...ICON]).toHaveLength(1);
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
    expect(launchPlan(CATALOGUE_URL, "darwin")).toEqual({
      command: "open",
      args: [CATALOGUE_URL],
    });
    expect(launchPlan(CATALOGUE_URL, "linux")).toEqual({
      command: "xdg-open",
      args: [CATALOGUE_URL],
    });
  });

  it("returns null when the platform has no opener", () => {
    expect(launchPlan(CATALOGUE_URL, "win32")).toBeNull();
  });
});

describe("formatError", () => {
  it("prefixes the error message", () => {
    expect(formatError(new Error("boom"))).toBe("Catalogue: boom");
    expect(formatError("boom")).toBe("Catalogue: boom");
  });

  it("falls back for empty or unknown errors", () => {
    expect(formatError(undefined)).toBe("Catalogue: could not open the skills catalogue");
    expect(formatError("   ")).toBe("Catalogue: could not open the skills catalogue");
    expect(formatError({})).toBe("Catalogue: could not open the skills catalogue");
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
});

describe("projectRootFrom", () => {
  it("resolves the project root from a plugin module", () => {
    expect(projectRootFrom("file:///repo/plugins/catalogue/dist/tui.tsx")).toBe("/repo");
    expect(projectRootFrom("file:///repo/plugins/catalogue/src/index.tsx")).toBe("/repo");
  });

  it("returns null for node_modules and malformed URLs", () => {
    expect(
      projectRootFrom("file:///repo/node_modules/@raulmoracode/opencode-catalogue/dist/tui.tsx"),
    ).toBeNull();
    expect(projectRootFrom("not a url")).toBeNull();
  });
});
