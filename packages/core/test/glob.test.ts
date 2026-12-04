import { describe, expect, it } from "vitest";
import { matchAnyGlob, matchGlob } from "../src/glob.js";

describe("matchGlob", () => {
  it("matches a file at the root and nested", () => {
    expect(matchGlob("src/index.ts", "**/*.ts")).toBe(true);
    expect(matchGlob("index.ts", "**/*.ts")).toBe(true);
    expect(matchGlob("src/index.js", "**/*.ts")).toBe(false);
  });

  it("matches a directory subtree", () => {
    expect(matchGlob("web/src/app.tsx", "web/**")).toBe(true);
    expect(matchGlob("web/app.tsx", "web/**")).toBe(true);
    expect(matchGlob("api/server.ts", "web/**")).toBe(false);
  });

  it("matches a specific extension", () => {
    expect(matchGlob("board.kicad_pcb", "**/*.kicad_pcb")).toBe(true);
    expect(matchGlob("hardware/board.kicad_pcb", "**/*.kicad_pcb")).toBe(true);
    expect(matchGlob("hardware/board.kicad_sch", "**/*.kicad_pcb")).toBe(false);
  });

  it("normalizes windows separators and leading dots", () => {
    expect(matchGlob(".\\web\\src\\app.tsx", "web/**")).toBe(true);
  });

  it("matches any pattern", () => {
    expect(matchAnyGlob("docs/readme.md", ["web/**", "docs/**"])).toBe(true);
    expect(matchAnyGlob("src/index.ts", ["web/**", "docs/**"])).toBe(false);
  });
});
