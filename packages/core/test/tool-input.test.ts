import { describe, expect, it } from "vitest";
import { getFilePath, getSkillID, prefixTextFields, relativeToolPath } from "../src/tool-input.js";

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
});
