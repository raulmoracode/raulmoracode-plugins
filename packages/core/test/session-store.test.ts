import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coreRuntime } from "../src/runtime";
import {
  clearSession,
  getLoadedSkills,
  getPendingSkills,
  hasLoadedSkill,
  hasSessionFlag,
  isApproved,
  markApproved,
  markPromptSkills,
  markSkillLoaded,
  releasePendingSkill,
  reserveSkill,
  resetSessionStore,
  setSessionFlag,
} from "../src/session-store";

describe("session store", () => {
  beforeEach(() => {
    resetSessionStore();
  });

  afterEach(() => {
    vi.useRealTimers();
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

  it("does not create session state on reads", () => {
    expect(isApproved("ghost")).toBe(false);
    expect(hasLoadedSkill("ghost", "code")).toBe(false);
    expect(hasSessionFlag("ghost", "git.reminded")).toBe(false);
    expect(getLoadedSkills("ghost")).toEqual([]);
    expect(coreRuntime().sessions.size).toBe(0);
  });

  it("reserves pending skills until released", () => {
    const releaseFirst = reserveSkill("s1", "git-pr");
    const releaseSecond = reserveSkill("s1", "git-pr");
    expect(getPendingSkills("s1")).toEqual(["git-pr"]);

    releaseFirst();
    releaseFirst();
    expect(getPendingSkills("s1")).toEqual(["git-pr"]);

    releaseSecond();
    expect(getPendingSkills("s1")).toEqual([]);

    reserveSkill("s1", "code");
    reserveSkill("s1", "git-workflow");
    releasePendingSkill("s1", "git-workflow");
    expect(getPendingSkills("s1")).toEqual(["code"]);
  });

  it("clears a session explicitly", () => {
    markSkillLoaded("s1", "code");
    markApproved("s1");
    clearSession("s1");
    expect(getLoadedSkills("s1")).toEqual([]);
    expect(isApproved("s1")).toBe(false);
  });

  it("expires idle session state after 24 hours without a write", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    markApproved("s1");
    expect(isApproved("s1")).toBe(true);

    vi.setSystemTime(new Date("2026-01-02T01:00:00Z"));
    expect(isApproved("s1")).toBe(false);

    markApproved("s1");
    expect(isApproved("s1")).toBe(true);
  });
});
