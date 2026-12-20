import { describe, expect, it } from "vitest";
import {
  getFilePath,
  getSkillID,
  mentionsSkill,
  prefixTextFields,
  relativeToolPath,
  relativeToolPaths,
} from "../src/tool-input";

describe("tool input", () => {
  it("reads common path fields", () => {
    expect(getFilePath({ path: "src/index.ts" })).toBe("src/index.ts");
    expect(getFilePath({ filePath: "/repo/src/index.ts" })).toBe("/repo/src/index.ts");
    expect(getFilePath({ file_path: "src/index.ts" })).toBe("src/index.ts");
    expect(getFilePath({ content: "x" })).toBeNull();
  });

  it("resolves relative paths against the project directory", () => {
    expect(relativeToolPath({ path: "src/index.ts" }, "/repo")).toBe("src/index.ts");
    expect(relativeToolPath({ path: "/repo/src/index.ts" }, "/repo")).toBe("src/index.ts");
  });

  it("reads skill ids", () => {
    expect(getSkillID({ id: "code" })).toBe("code");
    expect(getSkillID({ skill: "code" })).toBe("code");
    expect(getSkillID({})).toBeNull();
  });

  it("prefixes text fields once", () => {
    const input = { prompt: "fix it", task: "review" };
    expect(prefixTextFields(input, "@raulmoracode-mode", ["prompt", "task"])).toBe(true);
    expect(input).toEqual({
      prompt: "@raulmoracode-mode\n\nfix it",
      task: "@raulmoracode-mode\n\nreview",
    });
    expect(prefixTextFields(input, "@raulmoracode-mode", ["prompt", "task"])).toBe(false);
  });

  it("does not treat a longer skill mention as an existing mention", () => {
    expect(mentionsSkill("@raulmoracode-mode-extra", "raulmoracode-mode")).toBe(false);
    expect(mentionsSkill("@raulmoracode-mode fix", "raulmoracode-mode")).toBe(true);

    const input = { prompt: "@raulmoracode-mode-extra fix" };
    expect(prefixTextFields(input, "@raulmoracode-mode", ["prompt"])).toBe(true);
    expect(input.prompt).toBe("@raulmoracode-mode\n\n@raulmoracode-mode-extra fix");
  });

  it("extracts paths from apply_patch payloads", () => {
    const patch = {
      input: [
        "*** Begin Patch",
        "*** Update File: hardware/board.kicad_pcb",
        "@@",
        "-old",
        "+new",
        "*** Add File: web/app.ts",
        "+hello",
        "*** Move to: web/main.ts",
        "*** Delete File: old/removed.txt",
        "*** End Patch",
      ].join("\n"),
    };

    expect(relativeToolPaths(patch, "/repo")).toEqual([
      "hardware/board.kicad_pcb",
      "web/app.ts",
      "web/main.ts",
      "old/removed.txt",
    ]);
    expect(relativeToolPaths({ path: "src/index.ts" }, "/repo")).toEqual(["src/index.ts"]);
  });
});
