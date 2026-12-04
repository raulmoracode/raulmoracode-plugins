import { beforeEach, describe, expect, it } from "vitest";
import {
  getLoadedSkills,
  hasLoadedSkill,
  hasSessionFlag,
  isApproved,
  markApproved,
  markPromptSkills,
  markSkillLoaded,
  resetSessionStore,
  setSessionFlag,
} from "../src/session-store.js";

describe("session store", () => {
  beforeEach(() => {
    resetSessionStore();
  });

  it("tracks loaded skills once and in order", () => {
    expect(markSkillLoaded("s1", "raulmoracode-mode")).toBe(true);
    expect(markSkillLoaded("s1", "code")).toBe(true);
    expect(markSkillLoaded("s1", "code")).toBe(false);
    expect(getLoadedSkills("s1")).toEqual(["raulmoracode-mode", "code"]);
    expect(hasLoadedSkill("s1", "code")).toBe(true);
    expect(hasLoadedSkill("s1", "git-workflow")).toBe(false);
  });

  it("tracks prompt skills from strings and objects", () => {
    const added = markPromptSkills("s1", ["raulmoracode-mode", { id: "code" }, { nope: true }]);
    expect(added).toEqual(["raulmoracode-mode", "code"]);
    expect(getLoadedSkills("s1")).toEqual(["raulmoracode-mode", "code"]);
  });

  it("keeps approval and flags per session", () => {
    expect(isApproved("s1")).toBe(false);
    markApproved("s1");
    expect(isApproved("s1")).toBe(true);
    expect(isApproved("s2")).toBe(false);

    setSessionFlag("s1", "git.reminded");
    expect(hasSessionFlag("s1", "git.reminded")).toBe(true);
    expect(hasSessionFlag("s2", "git.reminded")).toBe(false);
  });
});
