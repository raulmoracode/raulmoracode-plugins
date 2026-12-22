import { describe, expect, it } from "vitest";
import { matchGlob } from "../src/glob";

describe("matchGlob", () => {
  it("matches a file at the root and nested", () => {
    expect(matchGlob("src/index.ts", "**/*.ts")).toBe(true);
    expect(matchGlob("index.ts", "**/*.ts")).toBe(true);
    expect(matchGlob("src/index", "**/*.ts")).toBe(false);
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

  it("matches a single non-separator character with ?", () => {
    expect(matchGlob("a.ts", "?.ts")).toBe(true);
    expect(matchGlob("ab.ts", "?.ts")).toBe(false);
    expect(matchGlob("src/a.ts", "?.ts")).toBe(false);
  });

  it("escapes regex metacharacters in patterns", () => {
    expect(matchGlob("src/a+b.ts", "src/a+b.ts")).toBe(true);
    expect(matchGlob("src/aab.ts", "src/a+b.ts")).toBe(false);
    expect(matchGlob("a.ts", "a.ts")).toBe(true);
    expect(matchGlob("axts", "a.ts")).toBe(false);
  });

  it("matches ** without a slash across directories", () => {
    expect(matchGlob("src/file.ts", "src/**.ts")).toBe(true);
    expect(matchGlob("src/deep/file.ts", "src/**.ts")).toBe(true);
    expect(matchGlob("lib/file.ts", "src/**.ts")).toBe(false);
  });

  it("normalizes windows separators and leading dots", () => {
    expect(matchGlob(".\\web\\src\\app.tsx", "web/**")).toBe(true);
    expect(matchGlob("web\\src\\app.tsx", "web\\**")).toBe(true);
  });
});
